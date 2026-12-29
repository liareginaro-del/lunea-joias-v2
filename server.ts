import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { generatePixDataForOrder } from './server/pix';
import { closePool } from './server/db';
import {
  allocateNextSku,
  allocateVariationSku,
  getUploadedImage,
  hashPassword,
  initStore,
  isSafeUrl,
  loadStore,
  persistStore,
  previewNextSku,
  recordStockMovement,
  safeCompareStrings,
  sanitizeCustomer,
  saveUploadedImage,
  slugify,
  syncProductTotalStock,
  verifyPassword,
} from './server/store';
import {
  askFinancialAssistant,
  buildFinanceDashboard,
  buildProductPricingRows,
  reconcileAllOrders,
  round2,
  runPriceSimulation,
  syncOrderFinancialSnapshot,
} from './server/finance';
import type {
  Address,
  AdminOverviewStats,
  Banner,
  CashFlowCategory,
  CashFlowEntry,
  CategorySlug,
  CompetitorPriceRef,
  ComplexityLevel,
  Coupon,
  DeliveryMethod,
  DistributionBucket,
  FinancialExpense,
  FinancialExpenseCategory,
  FinishingTier,
  FulfillmentStatus,
  MaterialLabel,
  Order,
  OrderItem,
  PackagingCategory,
  PackagingMaterial,
  PaymentMethod,
  PaymentStatus,
  PixKeyType,
  Product,
  ProductCategory,
  ProductVariation,
  ProfitDistributionEntry,
  Review,
  ShippingOption,
  ShippingQuoteResult,
  StockMovementType,
} from './src/types';

// In-process async mutex to serialize SKU allocations, stock movements, and order checkouts
let storeLockChain: Promise<unknown> = Promise.resolve();
function withStoreLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const next = storeLockChain.then(fn, fn);
  storeLockChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function csvCell(val: unknown): string {
  const str = String(val ?? '');
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

dotenv.config();

interface SessionRecord {
  role: 'admin' | 'customer';
  userId?: string;
  email: string;
  expiresAt: number;
}

const sessions = new Map<string, SessionRecord>();
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

function createSession(role: 'admin' | 'customer', email: string, userId?: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    role,
    userId,
    email,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return token;
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 10 ? token : null;
}

function getSession(req: Request): SessionRecord | null {
  const token = getBearerToken(req);
  if (!token) return null;
  const record = sessions.get(token);
  if (!record) return null;
  if (record.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return record;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const session = getSession(req);
  if (!session || session.role !== 'admin') {
    res.status(401).json({ error: 'Acesso administrativo necessário.' });
    return;
  }
  next();
}

function requireCustomer(req: Request, res: Response, next: NextFunction): void {
  const session = getSession(req);
  if (!session || session.role !== 'customer' || !session.userId) {
    res.status(401).json({ error: 'Faça login na sua conta para continuar.' });
    return;
  }
  next();
}

function isNonEmptyString(v: unknown, maxLen = 500): v is string {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= maxLen;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && email.length <= 180;
}

function cleanDigits(input: unknown): string {
  return typeof input === 'string' ? input.replace(/\D/g, '') : '';
}

function isMelhorEnvioConfigured(): boolean {
  const token = (process.env.MELHOR_ENVIO_TOKEN || '').trim();
  const store = loadStore();
  const originCep = cleanDigits(process.env.STORE_ORIGIN_CEP || store.settings.shippingOriginCep);
  return token.length > 10 && originCep.length === 8;
}

async function calculateRealShipping(cep: string, items: Array<{ productId: string; quantity: number }>): Promise<ShippingQuoteResult> {
  const destCep = cleanDigits(cep);
  if (destCep.length !== 8) {
    return {
      configured: false,
      cep: destCep,
      options: [],
      message: 'Informe um CEP válido com 8 dígitos.',
    };
  }

  const token = (process.env.MELHOR_ENVIO_TOKEN || '').trim();
  const store = loadStore();
  const originCep = cleanDigits(process.env.STORE_ORIGIN_CEP || store.settings.shippingOriginCep);

  if (!token || originCep.length !== 8) {
    return {
      configured: false,
      cep: destCep,
      options: [],
      message:
        'Cálculo automático de frete indisponível no momento. A integração com Melhor Envio/Correios ainda não está configurada — você pode finalizar o pedido e combinar o valor e o prazo de envio diretamente com a loja.',
    };
  }

  const apiBase =
    process.env.MELHOR_ENVIO_SANDBOX === 'true'
      ? 'https://sandbox.melhorenvio.com.br'
      : 'https://melhorenvio.com.br';

  const meProducts = items.map((item) => {
    const product = store.products.find((p) => p.id === item.productId);
    const weightKg = Math.max(0.05, ((product?.weightGrams || 20) / 1000));
    const unitPrice = product ? (product.promoPrice ?? product.price) : 50;
    return {
      id: product?.id || item.productId,
      width: product?.dimensionsCm?.width || 11,
      height: product?.dimensionsCm?.height || 4,
      length: product?.dimensionsCm?.length || 16,
      weight: weightKg,
      insurance_value: unitPrice,
      quantity: Math.max(1, Math.min(50, Math.floor(item.quantity))),
    };
  });

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(`${apiBase}/api/v2/me/shipment/calculate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'LuneaJoiasEcommerce/1.0',
      },
      body: JSON.stringify({
        from: { postal_code: originCep },
        to: { postal_code: destCep },
        products: meProducts,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      return {
        configured: true,
        cep: destCep,
        options: [],
        message: 'Não foi possível consultar os valores de frete neste instante. Tente novamente ou finalize para combinar o envio.',
      };
    }

    const data = (await response.json()) as Array<{
      id: number;
      name: string;
      price?: string;
      delivery_time?: number;
      error?: string;
      company?: { name?: string };
    }>;

    const options: ShippingOption[] = (Array.isArray(data) ? data : [])
      .filter((entry) => !entry.error && entry.price && Number(entry.price) > 0 && typeof entry.delivery_time === 'number')
      .map((entry) => ({
        id: String(entry.id),
        carrier: entry.company?.name || 'Transportadora',
        service: entry.name || 'Envio padrão',
        price: Number(Number(entry.price).toFixed(2)),
        deliveryDays: Number(entry.delivery_time),
      }))
      .sort((a, b) => a.price - b.price);

    return {
      configured: true,
      cep: destCep,
      options,
      message: options.length > 0 ? '' : 'Nenhuma modalidade de envio disponível para este CEP no momento.',
    };
  } catch {
    return {
      configured: true,
      cep: destCep,
      options: [],
      message: 'A consulta à transportadora demorou além do esperado. Tente novamente em instantes.',
    };
  }
}

function getEffectiveUnitPrice(p: Product): number {
  if (typeof p.promoPrice === 'number' && p.promoPrice > 0 && p.promoPrice < p.price) {
    return p.promoPrice;
  }
  return p.price;
}

function validateCoupon(code: string, subtotal: number): { coupon: Coupon | null; discount: number; error?: string } {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return { coupon: null, discount: 0 };
  const store = loadStore();
  const coupon = store.coupons.find((c) => c.code.toUpperCase() === normalized);
  if (!coupon || !coupon.active) {
    return { coupon: null, discount: 0, error: 'Cupom inválido ou inativo.' };
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
    return { coupon: null, discount: 0, error: 'Este cupom já expirou.' };
  }
  if (subtotal < coupon.minSubtotal) {
    return {
      coupon: null,
      discount: 0,
      error: `Este cupom exige compra mínima de R$ ${coupon.minSubtotal.toFixed(2).replace('.', ',')}.`,
    };
  }
  const rawDiscount = coupon.type === 'percent' ? (subtotal * coupon.value) / 100 : coupon.value;
  const discount = Number(Math.min(subtotal, Math.max(0, rawDiscount)).toFixed(2));
  return { coupon, discount };
}

function getPublicSettings() {
  const store = loadStore();
  const s = store.settings;
  const hasPix = Boolean((process.env.PIX_KEY_OVERRIDE || '').trim() || s.pixKey.trim());
  return {
    brandName: s.brandName,
    announcementMessages: s.announcementMessages,
    heroTitle: s.heroTitle,
    heroSubtitle: s.heroSubtitle,
    heroCta: s.heroCta,
    aboutTitle: s.aboutTitle,
    aboutBody: s.aboutBody,
    specialBannerTitle: s.specialBannerTitle,
    specialBannerSubtitle: s.specialBannerSubtitle,
    specialBannerCta: s.specialBannerCta,
    whatsappNumber: s.whatsappNumber,
    instagramHandle: s.instagramHandle,
    contactEmail: s.contactEmail,
    creditCardEnabled: s.creditCardEnabled,
    creditCardInstructions: s.creditCardInstructions,
    gaMeasurementId: s.gaMeasurementId,
    pixConfigured: hasPix,
    shippingConfigured: isMelhorEnvioConfigured(),
    pickupEnabled: s.pickupEnabled,
    pickupAddress: s.pickupAddress,
    pickupHours: s.pickupHours,
    pickupInstructions: s.pickupInstructions,
    categoryImages: s.categoryImages || {},
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  // Ensure Express 4 catches rejected promises from all async route handlers cleanly
  for (const method of ['get', 'post', 'put', 'delete', 'patch'] as const) {
    const orig = app[method].bind(app);
    app[method] = ((routePath: unknown, ...handlers: unknown[]) => {
      if (handlers.length === 0) {
        return (orig as (...args: unknown[]) => unknown)(routePath);
      }
      const wrapped = handlers.map((h) => {
        if (typeof h !== 'function' || h.length >= 4) return h;
        return (req: Request, res: Response, next: NextFunction) => {
          try {
            const out = (h as (rq: Request, rs: Response, nx: NextFunction) => unknown)(req, res, next);
            if (out && typeof (out as Promise<unknown>).catch === 'function') {
              (out as Promise<unknown>).catch(next);
            }
          } catch (err) {
            next(err);
          }
        };
      });
      return (orig as (...args: unknown[]) => unknown)(routePath, ...wrapped);
    }) as (typeof app)[typeof method];
  }

  // Initialize PostgreSQL schema & load store automatically on startup
  await initStore();

  // Serve uploaded product photos safely from PostgreSQL (zero local data/ filesystem usage)
  app.get('/uploads/:filename', async (req, res, next) => {
    try {
      const filename = req.params.filename || '';
      const img = await getUploadedImage(filename);
      if (!img) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', img.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(img.content);
    } catch (err) {
      next(err);
    }
  });

  // ---------------- PUBLIC STOREFRONT ROUTES ----------------

  app.get('/api/bootstrap', (_req, res) => {
    const store = loadStore();
    res.json({
      settings: getPublicSettings(),
      products: store.products.filter((p) => p.status !== 'inactive'),
      banners: store.banners.filter((b) => b.active),
      reviews: store.reviews.filter((r) => r.approved).slice(0, 30),
    });
  });

  app.get('/api/products', (req, res) => {
    const store = loadStore();
    let list = store.products.filter((p) => p.status !== 'inactive');

    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const filter = typeof req.query.filter === 'string' ? req.query.filter : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'recent';
    const inStock = req.query.inStock === 'true';
    const minPrice = Number(req.query.minPrice);
    const maxPrice = Number(req.query.maxPrice);

    if (category && category !== 'all') {
      if (category === 'novidades') list = list.filter((p) => p.isNew);
      else if (category === 'ouro-18k') list = list.filter((p) => p.material === 'Prata 925 banhada a ouro 18k');
      else list = list.filter((p) => p.category === category);
    }

    if (filter === 'novidades') list = list.filter((p) => p.isNew);
    if (filter === 'mais-vendidos') list = list.filter((p) => p.isBestSeller);
    if (filter === 'favoritos') list = list.filter((p) => p.isFeatured);
    if (inStock) list = list.filter((p) => p.stock > 0);
    if (!Number.isNaN(minPrice) && minPrice > 0) list = list.filter((p) => getEffectiveUnitPrice(p) >= minPrice);
    if (!Number.isNaN(maxPrice) && maxPrice > 0) list = list.filter((p) => getEffectiveUnitPrice(p) <= maxPrice);

    if (search) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          (p.sku || '').toLowerCase().includes(search) ||
          p.shortDescription.toLowerCase().includes(search) ||
          p.material.toLowerCase().includes(search) ||
          p.category.toLowerCase().includes(search),
      );
    }

    if (sort === 'price_asc') list.sort((a, b) => getEffectiveUnitPrice(a) - getEffectiveUnitPrice(b));
    else if (sort === 'price_desc') list.sort((a, b) => getEffectiveUnitPrice(b) - getEffectiveUnitPrice(a));
    else if (sort === 'bestsellers') list.sort((a, b) => b.salesCount - a.salesCount);
    else list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({ products: list });
  });

  app.get('/api/products/:slug', (req, res) => {
    const store = loadStore();
    const lookup = req.params.slug;
    const product = store.products.find(
      (p) =>
        p.status !== 'inactive' &&
        (p.slug === lookup || p.id === lookup || (p.sku && p.sku.toUpperCase() === lookup.toUpperCase())),
    );
    if (!product) {
      res.status(404).json({ error: 'Produto não encontrado.' });
      return;
    }
    const related = store.products
      .filter(
        (p) =>
          p.status !== 'inactive' &&
          p.id !== product.id &&
          (p.category === product.category || p.material === product.material),
      )
      .slice(0, 3);
    const reviews = store.reviews.filter((r) => r.approved && r.productId === product.id);
    res.json({ product, related, reviews });
  });

  app.post('/api/reviews', async (req, res) => {
    const store = loadStore();
    const { productId, authorName, city, rating, comment } = req.body || {};
    if (!isNonEmptyString(authorName, 100) || !isNonEmptyString(comment, 1000)) {
      res.status(400).json({ error: 'Informe seu nome e comentário.' });
      return;
    }
    const parsedRating = Math.max(1, Math.min(5, Math.round(Number(rating) || 5)));
    const product = typeof productId === 'string' ? store.products.find((p) => p.id === productId) : undefined;
    const review: Review = {
      id: `rev-${crypto.randomBytes(6).toString('hex')}`,
      productId: product?.id || null,
      productName: product?.name || null,
      authorName: authorName.trim(),
      city: typeof city === 'string' ? city.trim().slice(0, 80) : undefined,
      rating: parsedRating,
      comment: comment.trim(),
      approved: false, // Moderation in admin panel
      verifiedPurchase: false,
      createdAt: new Date().toISOString(),
    };
    store.reviews.unshift(review);
    await persistStore(store);
    res.status(201).json({
      review,
      message: 'Obrigada pela sua avaliação! Ela será publicada após aprovação.',
    });
  });

  app.post('/api/newsletter', async (req, res) => {
    const store = loadStore();
    const { email, name, consent } = req.body || {};
    if (consent !== true) {
      res.status(400).json({ error: 'Confirme o consentimento para receber novidades (LGPD).' });
      return;
    }
    if (typeof email !== 'string' || !isValidEmail(email)) {
      res.status(400).json({ error: 'Informe um e-mail válido.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const exists = store.newsletter.find((n) => n.email === cleanEmail);
    if (!exists) {
      store.newsletter.unshift({
        id: `news-${crypto.randomBytes(6).toString('hex')}`,
        email: cleanEmail,
        name: typeof name === 'string' ? name.trim().slice(0, 100) : undefined,
        consentAt: new Date().toISOString(),
      });
      await persistStore(store);
    }
    res.status(201).json({ message: 'Cadastro realizado! Você receberá novidades e lançamentos da Lunéa Joias.' });
  });

  app.post('/api/coupons/validate', (req, res) => {
    const { code, subtotal } = req.body || {};
    if (typeof code !== 'string') {
      res.status(400).json({ error: 'Informe o código do cupom.' });
      return;
    }
    const numericSubtotal = Math.max(0, Number(subtotal) || 0);
    const result = validateCoupon(code, numericSubtotal);
    if (result.error) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      valid: true,
      code: result.coupon?.code,
      type: result.coupon?.type,
      value: result.coupon?.value,
      discount: result.discount,
    });
  });

  // Real ViaCEP address lookup (strictly allowlisted host, 8 digits only)
  app.get('/api/cep/:cep', async (req, res) => {
    const cep = cleanDigits(req.params.cep);
    if (cep.length !== 8) {
      res.status(400).json({ error: 'CEP inválido. Digite 8 números.' });
      return;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!response.ok) {
        res.status(502).json({ error: 'Não foi possível consultar o CEP no momento.' });
        return;
      }
      const data = (await response.json()) as {
        erro?: boolean;
        cep?: string;
        logradouro?: string;
        bairro?: string;
        localidade?: string;
        uf?: string;
      };
      if (data.erro) {
        res.status(404).json({ error: 'CEP não encontrado.' });
        return;
      }
      res.json({
        cep: data.cep || cep,
        street: data.logradouro || '',
        neighborhood: data.bairro || '',
        city: data.localidade || '',
        state: data.uf || '',
      });
    } catch {
      res.status(502).json({ error: 'Consulta de CEP temporariamente indisponível.' });
    }
  });

  app.post('/api/shipping/calculate', async (req, res) => {
    const { cep, items } = req.body || {};
    const safeItems = Array.isArray(items)
      ? items
          .filter((i) => i && typeof i.productId === 'string')
          .map((i) => ({ productId: i.productId, quantity: Math.max(1, Math.min(50, Math.floor(Number(i.quantity) || 1))) }))
      : [];
    const quote = await calculateRealShipping(String(cep || ''), safeItems);
    res.json(quote);
  });

  // ---------------- ORDERS & CHECKOUT ----------------

  app.post('/api/orders', async (req, res) => {
    const store = loadStore();
    const {
      items,
      customerName,
      customerEmail,
      customerPhone,
      customerCpf,
      address,
      couponCode,
      shippingOptionId,
      deliveryMethod,
      paymentMethod,
      lgpdAccepted,
      notes,
    } = req.body || {};

    if (lgpdAccepted !== true) {
      res.status(400).json({ error: 'Confirme a ciência da Política de Privacidade para concluir o pedido.' });
      return;
    }
    if (!isNonEmptyString(customerName, 120)) {
      res.status(400).json({ error: 'Informe seu nome completo.' });
      return;
    }
    if (typeof customerEmail !== 'string' || !isValidEmail(customerEmail)) {
      res.status(400).json({ error: 'Informe um e-mail válido.' });
      return;
    }
    const phoneDigits = cleanDigits(customerPhone);
    if (phoneDigits.length < 10 || phoneDigits.length > 13) {
      res.status(400).json({ error: 'Informe um telefone/WhatsApp válido com DDD.' });
      return;
    }

    const requestedDelivery: DeliveryMethod = deliveryMethod === 'pickup' ? 'pickup' : 'shipping';
    if (requestedDelivery === 'pickup' && !store.settings.pickupEnabled) {
      res.status(400).json({ error: 'A retirada no local não está disponível no momento.' });
      return;
    }

    if (paymentMethod === 'cash' && requestedDelivery !== 'pickup') {
      res.status(400).json({ error: 'Pagamento em dinheiro disponível somente para retirada no local.' });
      return;
    }

    let cepDigits = '';
    let sanitizedAddress = {
      cep: '',
      street: '',
      number: '',
      complement: '',
      neighborhood: '',
      city: '',
      state: '',
    };

    if (requestedDelivery === 'shipping') {
      if (!address || typeof address !== 'object') {
        res.status(400).json({ error: 'Preencha o endereço de entrega.' });
        return;
      }
      cepDigits = cleanDigits(address.cep);
      if (
        cepDigits.length !== 8 ||
        !isNonEmptyString(address.street, 200) ||
        !isNonEmptyString(address.number, 30) ||
        !isNonEmptyString(address.neighborhood, 120) ||
        !isNonEmptyString(address.city, 120) ||
        !isNonEmptyString(address.state, 4)
      ) {
        res.status(400).json({ error: 'Complete todos os campos obrigatórios do endereço.' });
        return;
      }
      sanitizedAddress = {
        cep: cepDigits,
        street: address.street.trim(),
        number: address.number.trim(),
        complement: typeof address.complement === 'string' ? address.complement.trim().slice(0, 120) : '',
        neighborhood: address.neighborhood.trim(),
        city: address.city.trim(),
        state: address.state.trim().toUpperCase().slice(0, 2),
      };
    } else if (address && typeof address === 'object') {
      sanitizedAddress = {
        cep: cleanDigits(address.cep).slice(0, 8),
        street: typeof address.street === 'string' ? address.street.trim().slice(0, 200) : '',
        number: typeof address.number === 'string' ? address.number.trim().slice(0, 30) : '',
        complement: typeof address.complement === 'string' ? address.complement.trim().slice(0, 120) : '',
        neighborhood: typeof address.neighborhood === 'string' ? address.neighborhood.trim().slice(0, 120) : '',
        city: typeof address.city === 'string' ? address.city.trim().slice(0, 120) : '',
        state: typeof address.state === 'string' ? address.state.trim().toUpperCase().slice(0, 2) : '',
      };
    }

    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      res.status(400).json({ error: 'Seu carrinho está vazio.' });
      return;
    }

    let validMethod: PaymentMethod = 'pix';
    if (requestedDelivery === 'pickup') {
      validMethod = paymentMethod === 'cash' ? 'cash' : 'pix';
    } else {
      validMethod =
        paymentMethod === 'credit_card_manual' && store.settings.creditCardEnabled ? 'credit_card_manual' : 'pix';
    }

    // Recompute prices and validate stock strictly server-side (supports SKU lookup + distinct variations)
    const orderItems: OrderItem[] = [];
    let subtotal = 0;

    for (const rawItem of items) {
      if (!rawItem || (typeof rawItem.productId !== 'string' && typeof rawItem.sku !== 'string')) {
        res.status(400).json({ error: 'Item inválido no carrinho.' });
        return;
      }
      const qty = Math.floor(Number(rawItem.quantity));
      if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
        res.status(400).json({ error: 'Quantidade inválida no carrinho.' });
        return;
      }
      const product = store.products.find(
        (p) =>
          (typeof rawItem.productId === 'string' && p.id === rawItem.productId) ||
          (typeof rawItem.sku === 'string' && p.sku && p.sku.toUpperCase() === rawItem.sku.trim().toUpperCase()),
      );
      if (!product || product.status === 'inactive') {
        res.status(400).json({ error: 'Um dos produtos não está mais disponível.' });
        return;
      }
      const activeVariations = Array.isArray(product.variations)
        ? product.variations.filter((v) => v.active !== false)
        : [];
      let chosenVariation: ProductVariation | null = null;
      if (rawItem.variationId && typeof rawItem.variationId === 'string') {
        chosenVariation = activeVariations.find((v) => v.id === rawItem.variationId) || null;
        if (!chosenVariation) {
          res.status(400).json({ error: `A variação selecionada de "${product.name}" não está mais disponível.` });
          return;
        }
        if (chosenVariation.stock < qty) {
          res.status(400).json({
            error: `Estoque insuficiente para "${product.name} — ${chosenVariation.label}". Disponível: ${chosenVariation.stock}.`,
          });
          return;
        }
      } else if (activeVariations.length > 0) {
        res.status(400).json({ error: `Selecione uma variação para "${product.name}".` });
        return;
      } else if (product.stock < qty) {
        res.status(400).json({
          error: `Estoque insuficiente para "${product.name}". Disponível: ${product.stock}.`,
        });
        return;
      }
      const unitPrice =
        chosenVariation && typeof chosenVariation.priceOverride === 'number' && chosenVariation.priceOverride > 0
          ? Number(chosenVariation.priceOverride.toFixed(2))
          : getEffectiveUnitPrice(product);
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      subtotal += lineTotal;
      orderItems.push({
        productId: product.id,
        sku: product.sku || '',
        variationId: chosenVariation?.id || null,
        variationSku: chosenVariation?.sku || null,
        variationLabel: chosenVariation?.label || null,
        name: product.name,
        slug: product.slug,
        image: product.images[0] || '',
        material: product.material,
        unitPrice,
        quantity: qty,
        lineTotal,
      });
    }

    subtotal = Number(subtotal.toFixed(2));

    let appliedCoupon: Coupon | null = null;
    let discount = 0;
    if (typeof couponCode === 'string' && couponCode.trim()) {
      const couponCheck = validateCoupon(couponCode, subtotal);
      if (couponCheck.error) {
        res.status(400).json({ error: couponCheck.error });
        return;
      }
      appliedCoupon = couponCheck.coupon;
      discount = couponCheck.discount;
    }

    // Re-verify shipping server-side if configured and requested; always zero for local pickup
    let shippingOption: ShippingOption | null = null;
    let shippingCost: number | null = requestedDelivery === 'pickup' ? 0 : null;
    if (requestedDelivery === 'shipping' && shippingOptionId && isMelhorEnvioConfigured()) {
      const quote = await calculateRealShipping(
        cepDigits,
        orderItems.map((i) => ({ productId: i.productId, quantity: i.quantity })),
      );
      const chosen = quote.options.find((opt) => opt.id === String(shippingOptionId));
      if (chosen) {
        shippingOption = chosen;
        shippingCost = chosen.price;
      }
    }

    // Re-verify stock atomically after async shipping quote before decrementing
    for (const item of orderItems) {
      const p = store.products.find((prod) => prod.id === item.productId);
      if (!p || p.status === 'inactive') {
        res.status(409).json({ error: `O produto "${item.name}" não está mais disponível.` });
        return;
      }
      if (item.variationId && Array.isArray(p.variations)) {
        const v = p.variations.find((vr) => vr.id === item.variationId && vr.active !== false);
        if (!v || v.stock < item.quantity) {
          res.status(409).json({
            error: `Estoque atualizado para "${item.name}${item.variationLabel ? ` — ${item.variationLabel}` : ''}". Disponível: ${v?.stock ?? 0}.`,
          });
          return;
        }
      } else if (p.stock < item.quantity) {
        res.status(409).json({
          error: `Estoque atualizado para "${item.name}". Disponível: ${p.stock}.`,
        });
        return;
      }
    }

    const total = Number(Math.max(0, subtotal - discount + (requestedDelivery === 'pickup' ? 0 : shippingCost ?? 0)).toFixed(2));
    const seq = store.orderSequence++;
    const code = `LUN-${seq}`;
    const txid = `LUNEA${seq}${crypto.randomBytes(2).toString('hex').toUpperCase()}`.slice(0, 25);
    const now = new Date().toISOString();
    const session = getSession(req);

    // Decrement exact base/variation stock, update sales count & record SKU-linked movement ledger
    for (const item of orderItems) {
      const p = store.products.find((prod) => prod.id === item.productId);
      if (!p) continue;
      if (item.variationId && Array.isArray(p.variations)) {
        const v = p.variations.find((vr) => vr.id === item.variationId);
        if (v) {
          const prevStock = v.stock;
          v.stock = Math.max(0, v.stock - item.quantity);
          syncProductTotalStock(p);
          p.salesCount += item.quantity;
          p.updatedAt = now;
          recordStockMovement(store, {
            product: p,
            variation: v,
            type: 'venda',
            quantityDelta: -item.quantity,
            previousStock: prevStock,
            newStock: v.stock,
            referenceOrderCode: code,
            unitCost: v.costOverride ?? store.productCosts[p.id]?.acquisitionCost ?? null,
            reason: `Saída automática por venda (pedido ${code})`,
            createdBy: 'sistema',
          });
          continue;
        }
      }
      const prevStock = p.stock;
      p.stock = Math.max(0, p.stock - item.quantity);
      p.salesCount += item.quantity;
      p.updatedAt = now;
      recordStockMovement(store, {
        product: p,
        type: 'venda',
        quantityDelta: -item.quantity,
        previousStock: prevStock,
        newStock: p.stock,
        referenceOrderCode: code,
        unitCost: store.productCosts[p.id]?.acquisitionCost ?? null,
        reason: `Saída automática por venda (pedido ${code})`,
        createdBy: 'sistema',
      });
    }
    if (appliedCoupon) {
      appliedCoupon.usageCount += 1;
    }

    const cpfDigits = cleanDigits(customerCpf);
    const order: Order = {
      id: `ord-${crypto.randomBytes(8).toString('hex')}`,
      code,
      txid,
      customerId: session?.role === 'customer' ? session.userId || null : null,
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim().toLowerCase(),
      customerPhone: phoneDigits,
      customerCpf: cpfDigits || undefined,
      address: sanitizedAddress,
      items: orderItems,
      subtotal,
      discount,
      couponCode: appliedCoupon?.code || null,
      shippingOption,
      shippingCost,
      total,
      deliveryMethod: requestedDelivery,
      pickupSnapshot:
        requestedDelivery === 'pickup'
          ? {
              address: store.settings.pickupAddress,
              hours: store.settings.pickupHours,
              instructions: store.settings.pickupInstructions,
            }
          : null,
      paymentMethod: validMethod,
      paymentStatus: 'awaiting_payment',
      fulfillmentStatus: 'pending',
      trackingCode: '',
      notes: typeof notes === 'string' ? notes.trim().slice(0, 500) : '',
      lgpdAcceptedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    store.orders.unshift(order);
    syncOrderFinancialSnapshot(store, order);
    await persistStore(store);

    const pix =
      order.paymentMethod === 'pix'
        ? await generatePixDataForOrder({
            settings: store.settings,
            amount: order.total,
            txid: order.txid,
            orderCode: order.code,
          })
        : null;

    res.status(201).json({ order, pix });
  });

  // ---------------- CUSTOMER AUTH & ACCOUNT ----------------

  app.post('/api/auth/register', async (req, res) => {
    const store = loadStore();
    const { name, email, password, phone, cpf } = req.body || {};
    if (!isNonEmptyString(name, 120)) {
      res.status(400).json({ error: 'Informe seu nome completo.' });
      return;
    }
    if (typeof email !== 'string' || !isValidEmail(email)) {
      res.status(400).json({ error: 'Informe um e-mail válido.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (store.customers.some((c) => c.email === cleanEmail)) {
      res.status(409).json({ error: 'Já existe uma conta cadastrada com este e-mail.' });
      return;
    }
    const customer = {
      id: `cus-${crypto.randomBytes(8).toString('hex')}`,
      name: name.trim(),
      email: cleanEmail,
      phone: cleanDigits(phone).slice(0, 13),
      cpf: cleanDigits(cpf).slice(0, 11) || undefined,
      addresses: [],
      favoriteIds: [],
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    store.customers.push(customer);
    await persistStore(store);
    const token = createSession('customer', customer.email, customer.id);
    res.status(201).json({ token, customer: sanitizeCustomer(customer) });
  });

  app.post('/api/auth/login', (req, res) => {
    const store = loadStore();
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Informe e-mail e senha.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const customer = store.customers.find((c) => c.email === cleanEmail);
    if (!customer || !verifyPassword(password, customer.passwordHash)) {
      res.status(401).json({ error: 'E-mail ou senha incorretos.' });
      return;
    }
    const token = createSession('customer', customer.email, customer.id);
    res.json({ token, customer: sanitizeCustomer(customer) });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const { email } = req.body || {};
    if (typeof email !== 'string' || !isValidEmail(email)) {
      res.status(400).json({ error: 'Informe um e-mail válido.' });
      return;
    }
    // Honest response without revealing account existence or faking email delivery
    res.json({
      message:
        'O envio automático de e-mail para recuperação de senha depende da configuração de um serviço SMTP gratuito (como Resend ou Brevo). Enquanto isso, solicite a redefinição diretamente pelo atendimento da loja.',
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = getBearerToken(req);
    if (token) sessions.delete(token);
    res.json({ ok: true });
  });

  app.get('/api/customer/me', requireCustomer, (req, res) => {
    const session = getSession(req)!;
    const store = loadStore();
    const customer = store.customers.find((c) => c.id === session.userId);
    if (!customer) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }
    const orders = store.orders.filter(
      (o) => o.customerId === customer.id || o.customerEmail === customer.email,
    );
    res.json({ customer: sanitizeCustomer(customer), orders });
  });

  app.put('/api/customer/me', requireCustomer, async (req, res) => {
    const session = getSession(req)!;
    const store = loadStore();
    const customer = store.customers.find((c) => c.id === session.userId);
    if (!customer) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }
    const { name, phone, cpf, favoriteIds } = req.body || {};
    if (isNonEmptyString(name, 120)) customer.name = name.trim();
    if (typeof phone === 'string') customer.phone = cleanDigits(phone).slice(0, 13);
    if (typeof cpf === 'string') customer.cpf = cleanDigits(cpf).slice(0, 11) || undefined;
    if (Array.isArray(favoriteIds)) {
      customer.favoriteIds = favoriteIds.filter((id): id is string => typeof id === 'string').slice(0, 100);
    }
    await persistStore(store);
    res.json({ customer: sanitizeCustomer(customer) });
  });

  app.post('/api/customer/addresses', requireCustomer, async (req, res) => {
    const session = getSession(req)!;
    const store = loadStore();
    const customer = store.customers.find((c) => c.id === session.userId);
    if (!customer) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }
    const { label, cep, street, number, complement, neighborhood, city, state, isDefault } = req.body || {};
    const cepDigits = cleanDigits(cep);
    if (
      cepDigits.length !== 8 ||
      !isNonEmptyString(street, 200) ||
      !isNonEmptyString(number, 30) ||
      !isNonEmptyString(neighborhood, 120) ||
      !isNonEmptyString(city, 120) ||
      !isNonEmptyString(state, 4)
    ) {
      res.status(400).json({ error: 'Preencha todos os campos obrigatórios do endereço.' });
      return;
    }
    const newAddr: Address = {
      id: `addr-${crypto.randomBytes(6).toString('hex')}`,
      label: isNonEmptyString(label, 60) ? label.trim() : 'Endereço principal',
      cep: cepDigits,
      street: street.trim(),
      number: number.trim(),
      complement: typeof complement === 'string' ? complement.trim().slice(0, 120) : '',
      neighborhood: neighborhood.trim(),
      city: city.trim(),
      state: state.trim().toUpperCase().slice(0, 2),
      isDefault: Boolean(isDefault) || customer.addresses.length === 0,
    };
    if (newAddr.isDefault) {
      customer.addresses = customer.addresses.map((a) => ({ ...a, isDefault: false }));
    }
    customer.addresses.unshift(newAddr);
    await persistStore(store);
    res.status(201).json({ customer: sanitizeCustomer(customer) });
  });

  app.delete('/api/customer/addresses/:id', requireCustomer, async (req, res) => {
    const session = getSession(req)!;
    const store = loadStore();
    const customer = store.customers.find((c) => c.id === session.userId);
    if (!customer) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }
    customer.addresses = customer.addresses.filter((a) => a.id !== req.params.id);
    await persistStore(store);
    res.json({ customer: sanitizeCustomer(customer) });
  });

  app.get('/api/customer/orders/:orderId/pix', requireCustomer, async (req, res) => {
    const session = getSession(req)!;
    const store = loadStore();
    const order = store.orders.find(
      (o) =>
        o.id === req.params.orderId &&
        (o.customerId === session.userId || o.customerEmail === session.email),
    );
    if (!order) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    const pix = await generatePixDataForOrder({
      settings: store.settings,
      amount: order.total,
      txid: order.txid,
      orderCode: order.code,
    });
    res.json({ pix });
  });

  // ---------------- ADMIN AUTH (ENV OVERRIDE OR ONE-TIME CLAIM) ----------------

  app.get('/api/admin/status', (req, res) => {
    const store = loadStore();
    const envOverride = Boolean((process.env.ADMIN_PASSCODE || '').trim());
    const needsSetup = !envOverride && !store.admin;
    const session = getSession(req);
    const authenticated = Boolean(session && session.role === 'admin');
    res.json({ needsSetup, envOverride, authenticated, email: authenticated ? session?.email : undefined });
  });

  app.post('/api/admin/setup', async (req, res) => {
    const store = loadStore();
    const envOverride = Boolean((process.env.ADMIN_PASSCODE || '').trim());
    if (envOverride || store.admin) {
      res.status(403).json({ error: 'A senha administrativa já foi configurada.' });
      return;
    }
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || !isValidEmail(email)) {
      res.status(400).json({ error: 'Informe um e-mail administrativo válido.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'A senha administrativa deve ter pelo menos 8 caracteres.' });
      return;
    }
    store.admin = {
      email: email.trim().toLowerCase(),
      passwordHash: hashPassword(password),
      claimedAt: new Date().toISOString(),
    };
    await persistStore(store);
    const token = createSession('admin', store.admin.email);
    res.status(201).json({ token, email: store.admin.email });
  });

  app.post('/api/admin/login', (req, res) => {
    const store = loadStore();
    const { password, email } = req.body || {};
    if (typeof password !== 'string' || !password) {
      res.status(400).json({ error: 'Informe a senha administrativa.' });
      return;
    }
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode) {
      if (!safeCompareStrings(password, envPasscode)) {
        res.status(401).json({ error: 'Senha administrativa incorreta.' });
        return;
      }
      const adminEmail = typeof email === 'string' && isValidEmail(email) ? email.trim().toLowerCase() : 'admin@luneajoias';
      const token = createSession('admin', adminEmail);
      res.json({ token, email: adminEmail });
      return;
    }

    if (!store.admin) {
      res.status(403).json({ error: 'Configure a senha inicial do administrador primeiro.' });
      return;
    }
    if (!verifyPassword(password, store.admin.passwordHash)) {
      res.status(401).json({ error: 'Senha administrativa incorreta.' });
      return;
    }
    const token = createSession('admin', store.admin.email);
    res.json({ token, email: store.admin.email });
  });

  // ---------------- PROTECTED ADMIN PANEL API ----------------

  app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
    const store = loadStore();
    const confirmedRevenue = Number(
      store.orders
        .filter((o) => o.paymentStatus === 'paid')
        .reduce((acc, o) => acc + o.total, 0)
        .toFixed(2),
    );
    const pendingRevenue = Number(
      store.orders
        .filter((o) => o.paymentStatus === 'awaiting_payment')
        .reduce((acc, o) => acc + o.total, 0)
        .toFixed(2),
    );
    const stats: AdminOverviewStats = {
      confirmedRevenue,
      pendingRevenue,
      totalOrders: store.orders.length,
      awaitingPaymentOrders: store.orders.filter((o) => o.paymentStatus === 'awaiting_payment').length,
      paidOrders: store.orders.filter((o) => o.paymentStatus === 'paid').length,
      pickupOrders: store.orders.filter((o) => o.deliveryMethod === 'pickup').length,
      lowStockProducts: store.products
        .filter((p) => p.status !== 'inactive' && p.stock <= (typeof p.minStock === 'number' ? p.minStock : 3))
        .sort((a, b) => a.stock - b.stock),
      topSellingProducts: [...store.products].sort((a, b) => b.salesCount - a.salesCount).slice(0, 5),
      totalCustomers: store.customers.length,
      totalNewsletter: store.newsletter.length,
      pendingReviews: store.reviews.filter((r) => !r.approved).length,
      integrations: {
        pixConfigured: Boolean((process.env.PIX_KEY_OVERRIDE || '').trim() || store.settings.pixKey.trim()),
        shippingConfigured: isMelhorEnvioConfigured(),
        pickupConfigured: Boolean(store.settings.pickupEnabled && store.settings.pickupAddress.trim() && store.settings.pickupHours.trim()),
        whatsappConfigured: cleanDigits(store.settings.whatsappNumber).length >= 10,
        analyticsConfigured: Boolean(store.settings.gaMeasurementId.trim()),
        adminEnvOverride: Boolean((process.env.ADMIN_PASSCODE || '').trim()),
      },
    };
    const { packagingSummary, rows: pricingRows } = buildProductPricingRows(store);
    res.json({
      stats,
      products: store.products,
      orders: store.orders,
      coupons: store.coupons,
      reviews: store.reviews,
      banners: store.banners,
      newsletter: store.newsletter,
      settings: store.settings,
      productCosts: store.productCosts,
      packagingSummary,
      pricingRows,
      stockMovements: store.stockMovements.slice(0, 150),
      skuSequences: store.skuSequences,
    });
  });

  // Safe image upload for admin (accepts data URL png/jpeg/webp up to 3MB, persists in PostgreSQL)
  app.post('/api/admin/upload', requireAdmin, async (req, res, next) => {
    try {
      const { dataUrl } = req.body || {};
      if (typeof dataUrl !== 'string') {
        res.status(400).json({ error: 'Arquivo de imagem inválido.' });
        return;
      }
      const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!match) {
        res.status(400).json({ error: 'Envie apenas imagens PNG, JPG ou WebP.' });
        return;
      }
      const rawExt = match[1];
      const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
      const mimeType = rawExt === 'png' ? 'image/png' : rawExt === 'webp' ? 'image/webp' : 'image/jpeg';
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 3 * 1024 * 1024) {
        res.status(400).json({ error: 'A imagem deve ter no máximo 3 MB.' });
        return;
      }
      const filename = `prod_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
      await saveUploadedImage(filename, mimeType, buffer);
      res.status(201).json({ url: `/uploads/${filename}` });
    } catch (err) {
      next(err);
    }
  });

  // Admin Products CRUD (standardized immutable SKU, variations, integrated cost config, movement ledger)
  const allowedCategories: ProductCategory[] = [
    'aneis',
    'colares',
    'gargantilhas',
    'pulseiras',
    'braceletes',
    'brincos',
    'conjuntos',
    'tornozeleiras',
  ];
  const allowedMaterials: MaterialLabel[] = ['Prata 925', 'Prata 925 banhada a ouro 18k'];

  function normalizeVariationsInput(
    rawVariations: unknown,
    store: ReturnType<typeof loadStore>,
    productSku: string,
    existingVariations: ProductVariation[],
  ): ProductVariation[] {
    if (!Array.isArray(rawVariations)) return existingVariations;
    const result: ProductVariation[] = [];
    const workingPool = [...existingVariations];
    for (const raw of rawVariations.slice(0, 60)) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const color = typeof item.color === 'string' ? item.color.trim().slice(0, 60) : '';
      const size = typeof item.size === 'string' ? item.size.trim().slice(0, 40) : '';
      const finish = typeof item.finish === 'string' ? item.finish.trim().slice(0, 60) : '';
      const fallbackLabel = [color, size, finish].filter(Boolean).join(' · ');
      const label =
        typeof item.label === 'string' && item.label.trim()
          ? item.label.trim().slice(0, 100)
          : fallbackLabel || 'Variação';
      const existing =
        typeof item.id === 'string' && item.id
          ? existingVariations.find((v) => v.id === item.id)
          : undefined;
      const sku = existing?.sku || allocateVariationSku(store, productSku, workingPool);
      const costRaw =
        item.costOverride === '' || item.costOverride === null || item.costOverride === undefined
          ? null
          : Number(item.costOverride);
      const priceRaw =
        item.priceOverride === '' || item.priceOverride === null || item.priceOverride === undefined
          ? null
          : Number(item.priceOverride);
      const minStockRaw =
        item.minStock === '' || item.minStock === null || item.minStock === undefined
          ? null
          : Math.max(0, Math.floor(Number(item.minStock) || 0));

      const normalized: ProductVariation = {
        id: existing?.id || `var-${crypto.randomBytes(5).toString('hex')}`,
        sku,
        label,
        color,
        size,
        finish,
        stock: Math.max(0, Math.floor(Number(item.stock) || 0)),
        minStock: minStockRaw,
        costOverride: costRaw !== null && Number.isFinite(costRaw) && costRaw >= 0 ? round2(costRaw) : null,
        priceOverride: priceRaw !== null && Number.isFinite(priceRaw) && priceRaw > 0 ? round2(priceRaw) : null,
        active: item.active !== undefined ? Boolean(item.active) : true,
      };
      workingPool.push(normalized);
      result.push(normalized);
    }
    return result;
  }

  function syncProductCostFromPayload(
    store: ReturnType<typeof loadStore>,
    product: Product,
    b: Record<string, unknown>,
  ): void {
    const hasCostFields =
      b.supplier !== undefined ||
      b.acquisitionCost !== undefined ||
      b.purchaseShippingProportional !== undefined ||
      b.purchaseDiscount !== undefined ||
      b.additionalCosts !== undefined ||
      b.desiredMarginPercent !== undefined;
    if (!hasCostFields) return;
    const existing = store.productCosts[product.id];
    const desiredMarginRaw =
      b.desiredMarginPercent !== undefined && b.desiredMarginPercent !== ''
        ? Number(b.desiredMarginPercent)
        : existing?.desiredMarginPercent ?? store.pricingSettings.defaultMarginPercent;
    const validMargin =
      Number.isFinite(desiredMarginRaw) && desiredMarginRaw >= 0 && desiredMarginRaw < 99
        ? round2(desiredMarginRaw)
        : existing?.desiredMarginPercent ?? store.pricingSettings.defaultMarginPercent;
    const validTiers: FinishingTier[] = ['simples', 'pedrarias', 'cravejadas'];
    const validComplexities: ComplexityLevel[] = ['basico', 'intermediario', 'elaborado', 'premium'];
    store.productCosts[product.id] = {
      productId: product.id,
      sku: product.sku || '',
      supplier:
        typeof b.supplier === 'string'
          ? b.supplier.trim().slice(0, 120)
          : existing?.supplier || product.supplier || '',
      acquisitionCost: round2(Math.max(0, Number(b.acquisitionCost ?? existing?.acquisitionCost ?? 0) || 0)),
      purchaseShippingProportional: round2(
        Math.max(0, Number(b.purchaseShippingProportional ?? existing?.purchaseShippingProportional ?? 0) || 0),
      ),
      purchaseDiscount: round2(Math.max(0, Number(b.purchaseDiscount ?? existing?.purchaseDiscount ?? 0) || 0)),
      additionalCosts: round2(Math.max(0, Number(b.additionalCosts ?? existing?.additionalCosts ?? 0) || 0)),
      useCustomPackagingCost:
        b.useCustomPackagingCost !== undefined
          ? Boolean(b.useCustomPackagingCost)
          : Boolean(existing?.useCustomPackagingCost),
      customPackagingCost: round2(
        Math.max(0, Number(b.customPackagingCost ?? existing?.customPackagingCost ?? 0) || 0),
      ),
      finishingTier: validTiers.includes(b.finishingTier as FinishingTier)
        ? (b.finishingTier as FinishingTier)
        : existing?.finishingTier || 'simples',
      complexityLevel: validComplexities.includes(b.complexityLevel as ComplexityLevel)
        ? (b.complexityLevel as ComplexityLevel)
        : existing?.complexityLevel || 'basico',
      useStoreDefaultMargin:
        b.useStoreDefaultMargin !== undefined
          ? Boolean(b.useStoreDefaultMargin)
          : existing?.useStoreDefaultMargin ?? b.desiredMarginPercent === undefined,
      desiredMarginPercent: validMargin,
      customPaymentFeePercent: existing?.customPaymentFeePercent ?? null,
      notes: existing?.notes || '',
      updatedAt: new Date().toISOString(),
    };
  }

  app.get('/api/admin/products/next-sku/:category', requireAdmin, (req, res) => {
    const store = loadStore();
    const rawCat = String(req.params.category || '').toLowerCase() as ProductCategory;
    const category = allowedCategories.includes(rawCat) ? rawCat : 'colares';
    res.json({ category, nextSku: previewNextSku(store, category) });
  });

  app.get('/api/admin/products/export-csv', requireAdmin, (_req, res) => {
    const store = loadStore();
    const { rows } = buildProductPricingRows(store);
    const header = [
      'SKU',
      'Nome',
      'Categoria',
      'Fornecedor',
      'Material',
      'Cor',
      'Tamanho',
      'Status',
      'Custo completo (R$)',
      'Preço de venda (R$)',
      'Margem (%)',
      'Estoque disponível',
      'Estoque mínimo',
      'Variações',
    ]
      .map(csvCell)
      .join(';');

    const lines = store.products.map((p) => {
      const pr = rows.find((r) => r.productId === p.id);
      const vars = Array.isArray(p.variations) && p.variations.length > 0
        ? p.variations.map((v) => `${v.sku}:${v.label}(${v.stock})`).join(' | ')
        : '';
      return [
        p.sku || '',
        p.name,
        p.category,
        pr?.supplier || p.supplier || '',
        p.material,
        p.color || '',
        p.size || '',
        p.status === 'inactive' ? 'Inativo' : 'Ativo',
        (pr?.costComplete ?? 0).toFixed(2).replace('.', ','),
        (pr?.effectivePrice ?? p.price).toFixed(2).replace('.', ','),
        (pr?.marginPercentActual ?? 0).toFixed(2).replace('.', ','),
        p.stock,
        typeof p.minStock === 'number' ? p.minStock : 3,
        vars,
      ]
        .map(csvCell)
        .join(';');
    });

    const csv = `\uFEFF${[header, ...lines].join('\r\n')}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lunea-produtos-sku.csv"');
    res.send(csv);
  });

  app.get('/api/admin/stock-movements', requireAdmin, (req, res) => {
    const store = loadStore();
    const productId = typeof req.query.productId === 'string' ? req.query.productId : '';
    const sku = typeof req.query.sku === 'string' ? req.query.sku.trim().toUpperCase() : '';
    const type = typeof req.query.type === 'string' ? req.query.type : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let list = [...store.stockMovements];
    if (productId) list = list.filter((m) => m.productId === productId);
    if (sku) {
      list = list.filter(
        (m) =>
          m.productSku.toUpperCase().includes(sku) ||
          (m.variationSku || '').toUpperCase().includes(sku),
      );
    }
    if (type) list = list.filter((m) => m.type === type);
    if (q) {
      list = list.filter(
        (m) =>
          m.productName.toLowerCase().includes(q) ||
          m.productSku.toLowerCase().includes(q) ||
          (m.variationSku || '').toLowerCase().includes(q) ||
          (m.reason || '').toLowerCase().includes(q) ||
          (m.referenceOrderCode || '').toLowerCase().includes(q),
      );
    }
    res.json({ movements: list.slice(0, 300) });
  });

  app.post('/api/admin/products', requireAdmin, async (req, res) => {
    await withStoreLock(async () => {
      const store = loadStore();
      const b = req.body || {};
      if (!isNonEmptyString(b.name, 140)) {
        res.status(400).json({ error: 'Informe o nome da peça.' });
        return;
      }
      const price = Number(b.price);
      if (!Number.isFinite(price) || price <= 0) {
        res.status(400).json({ error: 'Informe um preço válido maior que zero.' });
        return;
      }
      const promoRaw = b.promoPrice === '' || b.promoPrice === null || b.promoPrice === undefined ? null : Number(b.promoPrice);
      if (promoRaw !== null && (!Number.isFinite(promoRaw) || promoRaw <= 0 || promoRaw >= price)) {
        res.status(400).json({ error: 'O preço promocional deve ser maior que zero e menor que o preço original.' });
        return;
      }
      const category: ProductCategory = allowedCategories.includes(b.category) ? b.category : 'colares';
      const material = allowedMaterials.includes(b.material) ? b.material : 'Prata 925';
      const images = Array.isArray(b.images)
        ? b.images.filter((u: unknown): u is string => typeof u === 'string' && isSafeUrl(u)).slice(0, 8)
        : [];
      const baseSlug = slugify(b.name) || `peca-${Date.now()}`;
      const slug = store.products.some((p) => p.slug === baseSlug) ? `${baseSlug}-${crypto.randomBytes(2).toString('hex')}` : baseSlug;
      const now = new Date().toISOString();

      // Always allocate SKU strictly server-side; ignore any client-provided SKU to prevent collisions/overrides
      const sku = allocateNextSku(store, category);
      const variations = normalizeVariationsInput(b.variations, store, sku, []);
      const minStock =
        b.minStock !== undefined && b.minStock !== '' ? Math.max(0, Math.floor(Number(b.minStock) || 0)) : 3;
      const product: Product = {
        id: `prod-${crypto.randomBytes(6).toString('hex')}`,
        sku,
        slug,
        name: b.name.trim(),
        shortDescription: typeof b.shortDescription === 'string' ? b.shortDescription.trim().slice(0, 260) : '',
        description: typeof b.description === 'string' ? b.description.trim().slice(0, 2500) : '',
        category,
        material,
        color: typeof b.color === 'string' ? b.color.trim().slice(0, 60) : '',
        size: typeof b.size === 'string' ? b.size.trim().slice(0, 60) : '',
        supplier: typeof b.supplier === 'string' ? b.supplier.trim().slice(0, 120) : '',
        status: b.status === 'inactive' ? 'inactive' : 'active',
        price: Number(price.toFixed(2)),
        promoPrice: promoRaw !== null ? Number(promoRaw.toFixed(2)) : null,
        stock: Math.max(0, Math.floor(Number(b.stock) || 0)),
        minStock,
        variations,
        images,
        isNew: Boolean(b.isNew),
        isBestSeller: Boolean(b.isBestSeller),
        isFeatured: Boolean(b.isFeatured),
        salesCount: 0,
        careNotes: typeof b.careNotes === 'string' ? b.careNotes.trim().slice(0, 800) : '',
        weightGrams: b.weightGrams ? Math.max(0, Number(b.weightGrams)) : null,
        dimensionsCm: null,
        createdAt: now,
        updatedAt: now,
      };
      syncProductTotalStock(product);
      syncProductCostFromPayload(store, product, b);

      store.products.unshift(product);

      if (variations.length > 0) {
        for (const v of variations) {
          if (v.stock > 0) {
            recordStockMovement(store, {
              product,
              variation: v,
              type: 'entrada',
              quantityDelta: v.stock,
              previousStock: 0,
              newStock: v.stock,
              unitCost: v.costOverride ?? store.productCosts[product.id]?.acquisitionCost ?? null,
              reason: `Cadastro inicial da variação ${v.label}`,
              createdBy: 'admin',
            });
          }
        }
      } else if (product.stock > 0) {
        recordStockMovement(store, {
          product,
          type: 'entrada',
          quantityDelta: product.stock,
          previousStock: 0,
          newStock: product.stock,
          unitCost: store.productCosts[product.id]?.acquisitionCost ?? null,
          reason: 'Estoque inicial no cadastro do produto',
          createdBy: 'admin',
        });
      }

      await persistStore(store);
      res.status(201).json({ product });
    });
  });

  app.put('/api/admin/products/:id', requireAdmin, async (req, res) => {
    await withStoreLock(async () => {
      const store = loadStore();
      const product = store.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Produto não encontrado.' });
        return;
      }
      const b = req.body || {};
      // Preserve immutable SKU forever — even if name, price, or category changes!
      if (!product.sku) {
        product.sku = allocateNextSku(store, product.category);
      }
      if (isNonEmptyString(b.name, 140)) product.name = b.name.trim();
      if (typeof b.shortDescription === 'string') product.shortDescription = b.shortDescription.trim().slice(0, 260);
      if (typeof b.description === 'string') product.description = b.description.trim().slice(0, 2500);
      if (allowedCategories.includes(b.category)) product.category = b.category;
      if (allowedMaterials.includes(b.material)) product.material = b.material;
      if (typeof b.color === 'string') product.color = b.color.trim().slice(0, 60);
      if (typeof b.size === 'string') product.size = b.size.trim().slice(0, 60);
      if (typeof b.supplier === 'string') product.supplier = b.supplier.trim().slice(0, 120);
      if (b.status === 'active' || b.status === 'inactive') product.status = b.status;
      if (b.minStock !== undefined && b.minStock !== '') {
        product.minStock = Math.max(0, Math.floor(Number(b.minStock) || 0));
      }
      if (b.price !== undefined) {
        const price = Number(b.price);
        if (!Number.isFinite(price) || price <= 0) {
          res.status(400).json({ error: 'Preço inválido.' });
          return;
        }
        product.price = Number(price.toFixed(2));
      }
      if (b.promoPrice !== undefined) {
        const promoRaw = b.promoPrice === '' || b.promoPrice === null ? null : Number(b.promoPrice);
        if (promoRaw !== null && (!Number.isFinite(promoRaw) || promoRaw <= 0 || promoRaw >= product.price)) {
          res.status(400).json({ error: 'O preço promocional deve ser menor que o preço original.' });
          return;
        }
        product.promoPrice = promoRaw !== null ? Number(promoRaw.toFixed(2)) : null;
      }

      const prevBaseStock = product.stock;
      const prevVariations = Array.isArray(product.variations) ? [...product.variations] : [];

      if (b.variations !== undefined) {
        const nextVariations = normalizeVariationsInput(b.variations, store, product.sku, prevVariations);
        product.variations = nextVariations;
        for (const nv of nextVariations) {
          const ov = prevVariations.find((v) => v.id === nv.id);
          if (!ov && nv.stock > 0) {
            recordStockMovement(store, {
              product,
              variation: nv,
              type: 'entrada',
              quantityDelta: nv.stock,
              previousStock: 0,
              newStock: nv.stock,
              reason: `Nova variação adicionada: ${nv.label}`,
              createdBy: 'admin',
            });
          } else if (ov && ov.stock !== nv.stock) {
            recordStockMovement(store, {
              product,
              variation: nv,
              type: 'ajuste',
              quantityDelta: nv.stock - ov.stock,
              previousStock: ov.stock,
              newStock: nv.stock,
              reason: `Ajuste no cadastro da variação ${nv.label}`,
              createdBy: 'admin',
            });
          }
        }
        if (nextVariations.length > 0) {
          syncProductTotalStock(product);
        } else if (b.stock !== undefined) {
          const nextStock = Math.max(0, Math.floor(Number(b.stock) || 0));
          product.stock = nextStock;
          if (nextStock !== prevBaseStock) {
            recordStockMovement(store, {
              product,
              type: 'ajuste',
              quantityDelta: nextStock - prevBaseStock,
              previousStock: prevBaseStock,
              newStock: nextStock,
              reason: 'Ajuste manual no cadastro do produto',
              createdBy: 'admin',
            });
          }
        }
      } else if (b.stock !== undefined && prevVariations.length === 0) {
        const nextStock = Math.max(0, Math.floor(Number(b.stock) || 0));
        product.stock = nextStock;
        if (nextStock !== prevBaseStock) {
          recordStockMovement(store, {
            product,
            type: 'ajuste',
            quantityDelta: nextStock - prevBaseStock,
            previousStock: prevBaseStock,
            newStock: nextStock,
            reason: 'Ajuste manual no cadastro do produto',
            createdBy: 'admin',
          });
        }
      }

      if (Array.isArray(b.images)) {
        product.images = b.images.filter((u: unknown): u is string => typeof u === 'string' && isSafeUrl(u)).slice(0, 8);
      }
      if (b.isNew !== undefined) product.isNew = Boolean(b.isNew);
      if (b.isBestSeller !== undefined) product.isBestSeller = Boolean(b.isBestSeller);
      if (b.isFeatured !== undefined) product.isFeatured = Boolean(b.isFeatured);
      if (typeof b.careNotes === 'string') product.careNotes = b.careNotes.trim().slice(0, 800);
      if (b.weightGrams !== undefined) product.weightGrams = b.weightGrams ? Math.max(0, Number(b.weightGrams)) : null;
      product.updatedAt = new Date().toISOString();

      syncProductCostFromPayload(store, product, b);
      if (store.productCosts[product.id]) {
        store.productCosts[product.id].sku = product.sku;
      }

      await persistStore(store);
      res.json({ product });
    });
  });

  app.post('/api/admin/products/:id/toggle-status', requireAdmin, async (req, res) => {
    await withStoreLock(async () => {
      const store = loadStore();
      const product = store.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Produto não encontrado.' });
        return;
      }
      product.status = product.status === 'inactive' ? 'active' : 'inactive';
      product.updatedAt = new Date().toISOString();
      await persistStore(store);
      res.json({ product });
    });
  });

  app.post('/api/admin/products/:id/stock-movement', requireAdmin, async (req, res) => {
    await withStoreLock(async () => {
      const store = loadStore();
      const product = store.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Produto não encontrado.' });
        return;
      }
      const { type, quantity, variationId, reason, unitCost } = req.body || {};
      const allowedTypes: StockMovementType[] = ['entrada', 'reposicao', 'ajuste', 'devolucao'];
      if (!allowedTypes.includes(type)) {
        res.status(400).json({ error: 'Tipo de movimentação inválido.' });
        return;
      }
      const parsedQty = Math.trunc(Number(quantity));
      if (!Number.isFinite(parsedQty) || parsedQty === 0) {
        res.status(400).json({ error: 'Informe uma quantidade diferente de zero.' });
        return;
      }
      if (type !== 'ajuste' && parsedQty < 0) {
        res.status(400).json({ error: 'Informe uma quantidade positiva para entrada, reposição ou devolução.' });
        return;
      }
      const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 300) : 'Movimentação manual';
      const costVal =
        unitCost !== undefined && unitCost !== '' && unitCost !== null && Number.isFinite(Number(unitCost)) && Number(unitCost) >= 0
          ? round2(Number(unitCost))
          : null;

      if (variationId && typeof variationId === 'string') {
        const variation = product.variations?.find((v) => v.id === variationId);
        if (!variation) {
          res.status(404).json({ error: 'Variação não encontrada.' });
          return;
        }
        const prev = variation.stock;
        const next = type === 'ajuste' ? Math.max(0, prev + parsedQty) : prev + Math.abs(parsedQty);
        variation.stock = next;
        syncProductTotalStock(product);
        product.updatedAt = new Date().toISOString();
        const movement = recordStockMovement(store, {
          product,
          variation,
          type,
          quantityDelta: next - prev,
          previousStock: prev,
          newStock: next,
          unitCost: costVal,
          reason: cleanReason,
          createdBy: 'admin',
        });
        await persistStore(store);
        res.status(201).json({ product, movement });
        return;
      }

      if (Array.isArray(product.variations) && product.variations.length > 0) {
        res.status(400).json({ error: 'Este produto possui variações. Selecione a variação desejada para movimentar o estoque.' });
        return;
      }

      const prev = product.stock;
      const next = type === 'ajuste' ? Math.max(0, prev + parsedQty) : prev + Math.abs(parsedQty);
      product.stock = next;
      product.updatedAt = new Date().toISOString();
      const movement = recordStockMovement(store, {
        product,
        type,
        quantityDelta: next - prev,
        previousStock: prev,
        newStock: next,
        unitCost: costVal,
        reason: cleanReason,
        createdBy: 'admin',
      });
      await persistStore(store);
      res.status(201).json({ product, movement });
    });
  });

  app.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
    await withStoreLock(async () => {
      const store = loadStore();
      const product = store.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Produto não encontrado.' });
        return;
      }
      // Always reserve SKU permanently so deleted/inactivated codes are NEVER reused
      if (product.sku && !store.reservedSkus.includes(product.sku.toUpperCase())) {
        store.reservedSkus.push(product.sku.toUpperCase());
      }
      const hasHistory =
        store.orders.some((o) => o.items.some((i) => i.productId === product.id)) ||
        store.stockMovements.some((m) => m.productId === product.id) ||
        store.orderFinancials.some((s) => s.items.some((i) => i.productId === product.id));

      if (hasHistory) {
        product.status = 'inactive';
        product.updatedAt = new Date().toISOString();
        await persistStore(store);
        res.json({
          ok: true,
          inactivated: true,
          message: `O produto ${product.sku || product.name} possui histórico e foi inativado para preservar seus registros.`,
        });
        return;
      }

      store.products = store.products.filter((p) => p.id !== req.params.id);
      await persistStore(store);
      res.json({ ok: true, inactivated: false });
    });
  });

  // Admin Orders Update
  const validPaymentStatuses: PaymentStatus[] = ['awaiting_payment', 'partial', 'paid', 'cancelled', 'refunded'];
  const validFulfillmentStatuses: FulfillmentStatus[] = [
    'pending',
    'preparing',
    'ready_for_pickup',
    'picked_up',
    'shipped',
    'delivered',
    'cancelled',
  ];

  app.put('/api/admin/orders/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    const { paymentStatus, fulfillmentStatus, trackingCode, notes } = req.body || {};
    const wasCancelled = order.paymentStatus === 'cancelled' || order.fulfillmentStatus === 'cancelled';

    if (validPaymentStatuses.includes(paymentStatus)) {
      order.paymentStatus = paymentStatus;
      if (paymentStatus === 'paid' && order.fulfillmentStatus === 'pending') {
        order.fulfillmentStatus = 'preparing';
      }
    }
    if (validFulfillmentStatuses.includes(fulfillmentStatus)) {
      order.fulfillmentStatus = fulfillmentStatus;
    }
    const nowCancelled = order.paymentStatus === 'cancelled' || order.fulfillmentStatus === 'cancelled';
    if (!wasCancelled && nowCancelled) {
      for (const item of order.items) {
        const p = store.products.find((prod) => prod.id === item.productId);
        if (!p) continue;
        if (item.variationId && Array.isArray(p.variations)) {
          const v = p.variations.find((vr) => vr.id === item.variationId);
          if (v) {
            const prevStock = v.stock;
            v.stock += item.quantity;
            syncProductTotalStock(p);
            p.salesCount = Math.max(0, p.salesCount - item.quantity);
            recordStockMovement(store, {
              product: p,
              variation: v,
              type: 'cancelamento',
              quantityDelta: item.quantity,
              previousStock: prevStock,
              newStock: v.stock,
              referenceOrderId: order.id,
              referenceOrderCode: order.code,
              reason: `Estorno de estoque por cancelamento (pedido ${order.code})`,
              createdBy: 'admin',
            });
            continue;
          }
        }
        const prevStock = p.stock;
        p.stock += item.quantity;
        p.salesCount = Math.max(0, p.salesCount - item.quantity);
        recordStockMovement(store, {
          product: p,
          type: 'cancelamento',
          quantityDelta: item.quantity,
          previousStock: prevStock,
          newStock: p.stock,
          referenceOrderId: order.id,
          referenceOrderCode: order.code,
          reason: `Estorno de estoque por cancelamento (pedido ${order.code})`,
          createdBy: 'admin',
        });
      }
    }

    if (typeof trackingCode === 'string') order.trackingCode = trackingCode.trim().slice(0, 80);
    if (typeof notes === 'string') order.notes = notes.trim().slice(0, 600);
    order.updatedAt = new Date().toISOString();
    syncOrderFinancialSnapshot(store, order);
    await persistStore(store);
    res.json({ order });
  });

  // Admin Coupons CRUD
  app.post('/api/admin/coupons', requireAdmin, async (req, res) => {
    const store = loadStore();
    const { code, type, value, minSubtotal, expiresAt } = req.body || {};
    if (!isNonEmptyString(code, 30)) {
      res.status(400).json({ error: 'Informe o código do cupom.' });
      return;
    }
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanCode || store.coupons.some((c) => c.code.toUpperCase() === cleanCode)) {
      res.status(400).json({ error: 'Código inválido ou já cadastrado.' });
      return;
    }
    const numVal = Number(value);
    if (!Number.isFinite(numVal) || numVal <= 0 || (type === 'percent' && numVal > 90)) {
      res.status(400).json({ error: 'Valor de desconto inválido.' });
      return;
    }
    const coupon: Coupon = {
      id: `cupom-${crypto.randomBytes(6).toString('hex')}`,
      code: cleanCode,
      type: type === 'fixed' ? 'fixed' : 'percent',
      value: Number(numVal.toFixed(2)),
      minSubtotal: Math.max(0, Number(minSubtotal) || 0),
      active: true,
      expiresAt: typeof expiresAt === 'string' && expiresAt.trim() ? expiresAt.trim() : null,
      usageCount: 0,
      createdAt: new Date().toISOString(),
    };
    store.coupons.unshift(coupon);
    await persistStore(store);
    res.status(201).json({ coupon });
  });

  app.put('/api/admin/coupons/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    const coupon = store.coupons.find((c) => c.id === req.params.id);
    if (!coupon) {
      res.status(404).json({ error: 'Cupom não encontrado.' });
      return;
    }
    if (req.body && req.body.active !== undefined) {
      coupon.active = Boolean(req.body.active);
    }
    await persistStore(store);
    res.json({ coupon });
  });

  app.delete('/api/admin/coupons/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    store.coupons = store.coupons.filter((c) => c.id !== req.params.id);
    await persistStore(store);
    res.json({ ok: true });
  });

  // Admin Banners CRUD
  app.post('/api/admin/banners', requireAdmin, async (req, res) => {
    const store = loadStore();
    const { title, subtitle, ctaLabel, targetPath, image, active } = req.body || {};
    if (!isNonEmptyString(title, 120)) {
      res.status(400).json({ error: 'Informe o título do banner.' });
      return;
    }
    const banner: Banner = {
      id: `banner-${crypto.randomBytes(6).toString('hex')}`,
      title: title.trim(),
      subtitle: typeof subtitle === 'string' ? subtitle.trim().slice(0, 260) : '',
      ctaLabel: typeof ctaLabel === 'string' && ctaLabel.trim() ? ctaLabel.trim().slice(0, 40) : 'Ver coleção',
      targetPath: typeof targetPath === 'string' && targetPath.startsWith('/') ? targetPath.trim() : '/catalogo',
      image: typeof image === 'string' && isSafeUrl(image) ? image.trim() : undefined,
      active: active !== false,
      createdAt: new Date().toISOString(),
    };
    store.banners.unshift(banner);
    await persistStore(store);
    res.status(201).json({ banner });
  });

  app.put('/api/admin/banners/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    const banner = store.banners.find((b) => b.id === req.params.id);
    if (!banner) {
      res.status(404).json({ error: 'Banner não encontrado.' });
      return;
    }
    if (req.body && req.body.active !== undefined) banner.active = Boolean(req.body.active);
    await persistStore(store);
    res.json({ banner });
  });

  app.delete('/api/admin/banners/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    store.banners = store.banners.filter((b) => b.id !== req.params.id);
    await persistStore(store);
    res.json({ ok: true });
  });

  // Admin Reviews Moderation
  app.put('/api/admin/reviews/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    const review = store.reviews.find((r) => r.id === req.params.id);
    if (!review) {
      res.status(404).json({ error: 'Avaliação não encontrada.' });
      return;
    }
    if (req.body && req.body.approved !== undefined) review.approved = Boolean(req.body.approved);
    await persistStore(store);
    res.json({ review });
  });

  app.delete('/api/admin/reviews/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    store.reviews = store.reviews.filter((r) => r.id !== req.params.id);
    await persistStore(store);
    res.json({ ok: true });
  });

  // Admin Settings Update
  const validPixTypes: PixKeyType[] = ['cpf', 'cnpj', 'email', 'phone', 'random'];
  const validCategoryImageSlugs: CategorySlug[] = [
    'aneis',
    'colares',
    'gargantilhas',
    'pulseiras',
    'braceletes',
    'brincos',
    'conjuntos',
    'tornozeleiras',
    'novidades',
    'ouro-18k',
  ];

  app.put('/api/admin/settings', requireAdmin, async (req, res) => {
    const store = loadStore();
    const b = req.body || {};
    const s = store.settings;

    if (Array.isArray(b.announcementMessages)) {
      s.announcementMessages = b.announcementMessages
        .filter((m: unknown): m is string => typeof m === 'string' && m.trim().length > 0)
        .map((m: string) => m.trim().slice(0, 120))
        .slice(0, 5);
    }
    if (isNonEmptyString(b.heroTitle, 140)) s.heroTitle = b.heroTitle.trim();
    if (typeof b.heroSubtitle === 'string') s.heroSubtitle = b.heroSubtitle.trim().slice(0, 260);
    if (isNonEmptyString(b.heroCta, 60)) s.heroCta = b.heroCta.trim();
    if (isNonEmptyString(b.aboutTitle, 140)) s.aboutTitle = b.aboutTitle.trim();
    if (typeof b.aboutBody === 'string') s.aboutBody = b.aboutBody.trim().slice(0, 1500);
    if (isNonEmptyString(b.specialBannerTitle, 140)) s.specialBannerTitle = b.specialBannerTitle.trim();
    if (typeof b.specialBannerSubtitle === 'string') s.specialBannerSubtitle = b.specialBannerSubtitle.trim().slice(0, 300);
    if (isNonEmptyString(b.specialBannerCta, 60)) s.specialBannerCta = b.specialBannerCta.trim();
    if (typeof b.whatsappNumber === 'string') s.whatsappNumber = cleanDigits(b.whatsappNumber).slice(0, 15);
    if (typeof b.instagramHandle === 'string') s.instagramHandle = b.instagramHandle.trim().replace(/^@/, '').slice(0, 60);
    if (typeof b.contactEmail === 'string') s.contactEmail = b.contactEmail.trim().slice(0, 180);
    if (typeof b.pixKey === 'string') s.pixKey = b.pixKey.trim().slice(0, 140);
    if (validPixTypes.includes(b.pixKeyType)) s.pixKeyType = b.pixKeyType;
    if (typeof b.pixMerchantName === 'string') s.pixMerchantName = b.pixMerchantName.trim().slice(0, 60);
    if (typeof b.pixMerchantCity === 'string') s.pixMerchantCity = b.pixMerchantCity.trim().slice(0, 40);
    if (b.creditCardEnabled !== undefined) s.creditCardEnabled = Boolean(b.creditCardEnabled);
    if (typeof b.creditCardInstructions === 'string') s.creditCardInstructions = b.creditCardInstructions.trim().slice(0, 600);
    if (typeof b.shippingOriginCep === 'string') s.shippingOriginCep = cleanDigits(b.shippingOriginCep).slice(0, 8);
    if (typeof b.gaMeasurementId === 'string') s.gaMeasurementId = b.gaMeasurementId.trim().replace(/[^A-Za-z0-9-]/g, '').slice(0, 30);
    if (b.pickupEnabled !== undefined) s.pickupEnabled = Boolean(b.pickupEnabled);
    if (typeof b.pickupAddress === 'string') s.pickupAddress = b.pickupAddress.trim().slice(0, 400);
    if (typeof b.pickupHours === 'string') s.pickupHours = b.pickupHours.trim().slice(0, 300);
    if (typeof b.pickupInstructions === 'string') s.pickupInstructions = b.pickupInstructions.trim().slice(0, 600);

    if (b.categoryImages && typeof b.categoryImages === 'object' && !Array.isArray(b.categoryImages)) {
      const nextCategoryImages: Record<string, string> = {};
      for (const slug of validCategoryImageSlugs) {
        const raw = (b.categoryImages as Record<string, unknown>)[slug];
        if (typeof raw !== 'string') continue;
        const trimmed = raw.trim().slice(0, 500);
        if (!trimmed) continue;
        if (!isSafeUrl(trimmed)) {
          res.status(400).json({ error: `Link de imagem inválido para a categoria "${slug}". Use um endereço http/https ou envie uma foto.` });
          return;
        }
        nextCategoryImages[slug] = trimmed;
      }
      s.categoryImages = nextCategoryImages;
    }

    await persistStore(store);
    res.json({ settings: store.settings, publicSettings: getPublicSettings() });
  });

  // ---------------- PRECIFICAÇÃO & EMBALAGENS (ADMIN) ----------------

  const validPackagingCategories: PackagingCategory[] = [
    'sacolinha',
    'caixinha_envio',
    'saquinho_organza',
    'tag',
    'cartao_visita',
    'brinde',
    'outros',
  ];

  const validFinishingTiers: FinishingTier[] = ['simples', 'pedrarias', 'cravejadas'];
  const validComplexityLevels: ComplexityLevel[] = ['basico', 'intermediario', 'elaborado', 'premium'];

  function isSafeExternalHttpUrl(url: string): boolean {
    const trimmed = url.trim();
    if (!trimmed) return true;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  app.get('/api/admin/pricing/overview', requireAdmin, (_req, res) => {
    const store = loadStore();
    const { packagingSummary, rows } = buildProductPricingRows(store);
    res.json({
      pricingSettings: store.pricingSettings,
      packagingMaterials: store.packagingMaterials,
      packagingSummary,
      competitorPrices: store.competitorPrices || [],
      productRows: rows,
      priceHistory: store.priceHistory.slice(0, 100),
    });
  });

  app.put('/api/admin/pricing/settings', requireAdmin, async (req, res) => {
    const store = loadStore();
    const b = req.body || {};
    const ps = store.pricingSettings;

    if (b.defaultMarginPercent !== undefined) {
      const m = Number(b.defaultMarginPercent);
      if (!Number.isFinite(m) || m < 0 || m >= 99) {
        res.status(400).json({ error: 'A margem padrão deve estar entre 0% e 98,9%.' });
        return;
      }
      ps.defaultMarginPercent = round2(m);
    }
    if (b.defaultPixFeePercent !== undefined) {
      const v = Number(b.defaultPixFeePercent);
      if (Number.isFinite(v) && v >= 0 && v < 50) ps.defaultPixFeePercent = round2(v);
    }
    if (b.defaultCardFeePercent !== undefined) {
      const v = Number(b.defaultCardFeePercent);
      if (Number.isFinite(v) && v >= 0 && v < 50) ps.defaultCardFeePercent = round2(v);
    }
    if (b.defaultCashFeePercent !== undefined) {
      const v = Number(b.defaultCashFeePercent);
      if (Number.isFinite(v) && v >= 0 && v < 50) ps.defaultCashFeePercent = round2(v);
    }
    if (b.defaultOtherTaxPercent !== undefined) {
      const v = Number(b.defaultOtherTaxPercent);
      if (Number.isFinite(v) && v >= 0 && v < 50) ps.defaultOtherTaxPercent = round2(v);
    }

    if (b.finishingTiers && typeof b.finishingTiers === 'object') {
      for (const tier of validFinishingTiers) {
        const raw = b.finishingTiers[tier];
        if (!raw || typeof raw !== 'object') continue;
        const refM = Number(raw.referenceMarginPercent);
        const minM = Number(raw.minMarginPercent);
        if (!Number.isFinite(refM) || refM < 0 || refM > 95) {
          res.status(400).json({ error: `Margem de referência inválida para a categoria "${tier}" (0% a 95%).` });
          return;
        }
        if (!Number.isFinite(minM) || minM < 0 || minM > refM) {
          res.status(400).json({ error: `Margem mínima inválida para a categoria "${tier}" (deve estar entre 0% e a margem de referência).` });
          return;
        }
        ps.finishingTiers[tier] = {
          ...ps.finishingTiers[tier],
          referenceMarginPercent: round2(refM),
          minMarginPercent: round2(minM),
        };
      }
    }

    if (b.complexityLevels && typeof b.complexityLevels === 'object') {
      for (const lvl of validComplexityLevels) {
        const raw = b.complexityLevels[lvl];
        if (!raw || typeof raw !== 'object') continue;
        const adj = Number(raw.marginAdjustmentPercent);
        if (!Number.isFinite(adj) || adj < 0 || adj > 30) {
          res.status(400).json({ error: `Ajuste de complexidade inválido para "${lvl}" (deve estar entre 0% e 30%).` });
          return;
        }
        ps.complexityLevels[lvl] = {
          ...ps.complexityLevels[lvl],
          marginAdjustmentPercent: round2(adj),
        };
      }
    }

    if (b.packaging && typeof b.packaging === 'object') {
      const pkg = b.packaging;
      if (pkg.pickupMixPercent !== undefined || pkg.shippingMixPercent !== undefined) {
        const pm = Number(pkg.pickupMixPercent ?? ps.packaging.pickupMixPercent);
        const sm = Number(pkg.shippingMixPercent ?? ps.packaging.shippingMixPercent);
        if (!Number.isFinite(pm) || !Number.isFinite(sm) || pm < 0 || sm < 0 || Math.abs(pm + sm - 100) > 0.01) {
          res.status(400).json({ error: 'A soma das proporções de retirada e envio deve totalizar 100%.' });
          return;
        }
        ps.packaging.pickupMixPercent = round2(pm);
        ps.packaging.shippingMixPercent = round2(sm);
      }
      if (pkg.avgItemsPerOrder !== undefined) {
        const v = Number(pkg.avgItemsPerOrder);
        if (Number.isFinite(v) && v >= 1 && v <= 50) ps.packaging.avgItemsPerOrder = round2(v);
      }
      if (pkg.pickupCardsPerOrder !== undefined) {
        ps.packaging.pickupCardsPerOrder = Math.max(0, Math.min(20, Math.floor(Number(pkg.pickupCardsPerOrder) || 0)));
      }
      if (pkg.shippingCardsPerOrder !== undefined) {
        ps.packaging.shippingCardsPerOrder = Math.max(0, Math.min(20, Math.floor(Number(pkg.shippingCardsPerOrder) || 0)));
      }
      if (pkg.shippingGiftsPerOrder !== undefined) {
        ps.packaging.shippingGiftsPerOrder = Math.max(0, Math.min(20, Math.floor(Number(pkg.shippingGiftsPerOrder) || 0)));
      }
      const idFields = [
        'pickupBagMaterialId',
        'shippingBoxMaterialId',
        'organzaMaterialId',
        'tagMaterialId',
        'cardMaterialId',
        'giftMaterialId',
      ] as const;
      for (const f of idFields) {
        if (typeof pkg[f] === 'string') ps.packaging[f] = pkg[f].trim().slice(0, 80);
      }
    }

    await persistStore(store);
    const { packagingSummary, rows } = buildProductPricingRows(store);
    res.json({ pricingSettings: ps, packagingSummary, productRows: rows });
  });

  app.put('/api/admin/pricing/products/:productId', requireAdmin, async (req, res) => {
    const store = loadStore();
    const product = store.products.find((p) => p.id === req.params.productId);
    if (!product) {
      res.status(404).json({ error: 'Produto não encontrado.' });
      return;
    }
    const b = req.body || {};
    const existing = store.productCosts[product.id];
    const desiredMargin =
      b.desiredMarginPercent !== undefined ? Number(b.desiredMarginPercent) : existing?.desiredMarginPercent ?? store.pricingSettings.defaultMarginPercent;
    if (!Number.isFinite(desiredMargin) || desiredMargin < 0 || desiredMargin > 95) {
      res.status(400).json({ error: 'Margem desejada inválida (deve estar entre 0% e 95%).' });
      return;
    }

    const customFeeRaw =
      b.customPaymentFeePercent === '' || b.customPaymentFeePercent === null || b.customPaymentFeePercent === undefined
        ? null
        : Number(b.customPaymentFeePercent);
    if (customFeeRaw !== null && (!Number.isFinite(customFeeRaw) || customFeeRaw < 0 || customFeeRaw >= 60)) {
      res.status(400).json({ error: 'Taxa de pagamento personalizada inválida.' });
      return;
    }

    const finishingTier: FinishingTier = validFinishingTiers.includes(b.finishingTier)
      ? b.finishingTier
      : existing?.finishingTier || 'simples';
    const complexityLevel: ComplexityLevel = validComplexityLevels.includes(b.complexityLevel)
      ? b.complexityLevel
      : existing?.complexityLevel || 'basico';
    const useCustomPackagingCost =
      b.useCustomPackagingCost !== undefined
        ? Boolean(b.useCustomPackagingCost)
        : Boolean(existing?.useCustomPackagingCost);
    const customPackagingCost = round2(
      Math.max(0, Number(b.customPackagingCost ?? existing?.customPackagingCost ?? 0) || 0),
    );

    const supplierValue = typeof b.supplier === 'string' ? b.supplier.trim().slice(0, 120) : existing?.supplier || product.supplier || '';
    product.supplier = supplierValue;
    store.productCosts[product.id] = {
      productId: product.id,
      // SKU is strictly immutable and owned by the product record
      sku: product.sku || existing?.sku || '',
      supplier: supplierValue,
      acquisitionCost: round2(Math.max(0, Number(b.acquisitionCost ?? existing?.acquisitionCost ?? 0))),
      purchaseShippingProportional: round2(
        Math.max(0, Number(b.purchaseShippingProportional ?? existing?.purchaseShippingProportional ?? 0)),
      ),
      purchaseDiscount: round2(Math.max(0, Number(b.purchaseDiscount ?? existing?.purchaseDiscount ?? 0))),
      additionalCosts: round2(Math.max(0, Number(b.additionalCosts ?? existing?.additionalCosts ?? 0))),
      useCustomPackagingCost,
      customPackagingCost,
      finishingTier,
      complexityLevel,
      useStoreDefaultMargin: b.useStoreDefaultMargin !== undefined ? Boolean(b.useStoreDefaultMargin) : existing?.useStoreDefaultMargin ?? true,
      desiredMarginPercent: round2(desiredMargin),
      customPaymentFeePercent: customFeeRaw !== null ? round2(customFeeRaw) : null,
      notes: typeof b.notes === 'string' ? b.notes.trim().slice(0, 500) : existing?.notes || '',
      updatedAt: new Date().toISOString(),
    };

    await persistStore(store);
    const { packagingSummary, rows } = buildProductPricingRows(store);
    res.json({ cost: store.productCosts[product.id], packagingSummary, productRows: rows });
  });

  app.post('/api/admin/pricing/products/:productId/apply-price', requireAdmin, async (req, res) => {
    const store = loadStore();
    const product = store.products.find((p) => p.id === req.params.productId);
    if (!product) {
      res.status(404).json({ error: 'Produto não encontrado.' });
      return;
    }
    const { newPrice, reason } = req.body || {};
    const parsedPrice = Number(newPrice);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      res.status(400).json({ error: 'Informe um novo preço de venda válido maior que zero.' });
      return;
    }
    const { rows } = buildProductPricingRows(store);
    const row = rows.find((r) => r.productId === product.id);
    const previousPrice = product.price;
    const roundedNew = round2(parsedPrice);
    product.price = roundedNew;
    if (product.promoPrice && product.promoPrice >= roundedNew) {
      product.promoPrice = null;
    }
    product.updatedAt = new Date().toISOString();

    const marginAfter =
      roundedNew > 0 && row
        ? round2(((roundedNew - row.costComplete - (roundedNew * row.totalFeePercent) / 100) / roundedNew) * 100)
        : 0;

    store.priceHistory.unshift({
      id: `ph-${crypto.randomBytes(6).toString('hex')}`,
      productId: product.id,
      sku: product.sku || '',
      productName: product.name,
      previousPrice,
      newPrice: roundedNew,
      costComplete: row?.costComplete ?? 0,
      recommendedPrice: row?.commercialSuggestedPrice ?? row?.recommendedPrice ?? roundedNew,
      marginPercent: marginAfter,
      reason: typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 160) : 'Aplicação confirmada pela Precificação',
      changedAt: new Date().toISOString(),
    });
    await persistStore(store);
    res.json({ product, priceHistory: store.priceHistory.slice(0, 100) });
  });

  app.post('/api/admin/pricing/simulate', requireAdmin, (req, res) => {
    const result = runPriceSimulation(req.body || {});
    res.json({ result });
  });

  // Regional Competitor Price Benchmarking CRUD (zero invented data; strictly http/https sourceUrl)
  app.get('/api/admin/pricing/competitors', requireAdmin, (_req, res) => {
    const store = loadStore();
    res.json({ competitorPrices: store.competitorPrices || [] });
  });

  app.post('/api/admin/pricing/competitors', requireAdmin, async (req, res) => {
    const store = loadStore();
    const b = req.body || {};
    if (!isNonEmptyString(b.storeName, 120)) {
      res.status(400).json({ error: 'Informe o nome da loja concorrente.' });
      return;
    }
    if (!isNonEmptyString(b.productName, 160)) {
      res.status(400).json({ error: 'Informe o nome da peça pesquisada.' });
      return;
    }
    const price = round2(Number(b.price));
    if (!Number.isFinite(price) || price <= 0) {
      res.status(400).json({ error: 'Informe um preço válido maior que zero.' });
      return;
    }
    const sourceUrl = typeof b.sourceUrl === 'string' ? b.sourceUrl.trim().slice(0, 500) : '';
    if (!isSafeExternalHttpUrl(sourceUrl)) {
      res.status(400).json({ error: 'A URL da fonte deve iniciar com https:// ou http://.' });
      return;
    }
    const category: ProductCategory = allowedCategories.includes(b.category) ? b.category : 'colares';
    const material: MaterialLabel = allowedMaterials.includes(b.material) ? b.material : 'Prata 925';
    const finishingTier: FinishingTier = validFinishingTiers.includes(b.finishingTier)
      ? b.finishingTier
      : 'simples';
    const complexityLevel: ComplexityLevel = validComplexityLevels.includes(b.complexityLevel)
      ? b.complexityLevel
      : 'basico';
    const now = new Date().toISOString();
    const researchedAt =
      typeof b.researchedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.researchedAt.trim())
        ? b.researchedAt.trim()
        : now.slice(0, 10);

    const entry: CompetitorPriceRef = {
      id: `cmp-${crypto.randomBytes(6).toString('hex')}`,
      storeName: b.storeName.trim(),
      city: typeof b.city === 'string' ? b.city.trim().slice(0, 100) : '',
      productName: b.productName.trim(),
      category,
      material,
      finishingTier,
      complexityLevel,
      hasStones: Boolean(b.hasStones) || finishingTier === 'pedrarias' || finishingTier === 'cravejadas',
      isPave: Boolean(b.isPave) || finishingTier === 'cravejadas',
      price,
      sourceUrl,
      notes: typeof b.notes === 'string' ? b.notes.trim().slice(0, 400) : '',
      researchedAt,
      createdAt: now,
      updatedAt: now,
    };

    if (!Array.isArray(store.competitorPrices)) store.competitorPrices = [];
    store.competitorPrices.unshift(entry);
    await persistStore(store);
    res.status(201).json({ competitor: entry });
  });

  app.put('/api/admin/pricing/competitors/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    if (!Array.isArray(store.competitorPrices)) store.competitorPrices = [];
    const entry = store.competitorPrices.find((c) => c.id === req.params.id);
    if (!entry) {
      res.status(404).json({ error: 'Referência de preço não encontrada.' });
      return;
    }
    const b = req.body || {};
    if (isNonEmptyString(b.storeName, 120)) entry.storeName = b.storeName.trim();
    if (typeof b.city === 'string') entry.city = b.city.trim().slice(0, 100);
    if (isNonEmptyString(b.productName, 160)) entry.productName = b.productName.trim();
    if (allowedCategories.includes(b.category)) entry.category = b.category;
    if (allowedMaterials.includes(b.material)) entry.material = b.material;
    if (validFinishingTiers.includes(b.finishingTier)) entry.finishingTier = b.finishingTier;
    if (validComplexityLevels.includes(b.complexityLevel)) entry.complexityLevel = b.complexityLevel;
    if (b.hasStones !== undefined) entry.hasStones = Boolean(b.hasStones);
    if (b.isPave !== undefined) entry.isPave = Boolean(b.isPave);
    if (b.price !== undefined) {
      const price = round2(Number(b.price));
      if (!Number.isFinite(price) || price <= 0) {
        res.status(400).json({ error: 'Informe um preço válido maior que zero.' });
        return;
      }
      entry.price = price;
    }
    if (b.sourceUrl !== undefined) {
      const sourceUrl = typeof b.sourceUrl === 'string' ? b.sourceUrl.trim().slice(0, 500) : '';
      if (!isSafeExternalHttpUrl(sourceUrl)) {
        res.status(400).json({ error: 'A URL da fonte deve iniciar com https:// ou http://.' });
        return;
      }
      entry.sourceUrl = sourceUrl;
    }
    if (typeof b.notes === 'string') entry.notes = b.notes.trim().slice(0, 400);
    if (typeof b.researchedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.researchedAt.trim())) {
      entry.researchedAt = b.researchedAt.trim();
    }
    entry.updatedAt = new Date().toISOString();
    await persistStore(store);
    res.json({ competitor: entry });
  });

  app.delete('/api/admin/pricing/competitors/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    if (!Array.isArray(store.competitorPrices)) store.competitorPrices = [];
    const before = store.competitorPrices.length;
    store.competitorPrices = store.competitorPrices.filter((c) => c.id !== req.params.id);
    if (store.competitorPrices.length === before) {
      res.status(404).json({ error: 'Referência de preço não encontrada.' });
      return;
    }
    await persistStore(store);
    res.json({ ok: true });
  });

  // Packaging Materials CRUD & Restock
  app.post('/api/admin/packaging', requireAdmin, async (req, res) => {
    const store = loadStore();
    const b = req.body || {};
    if (!isNonEmptyString(b.name, 120)) {
      res.status(400).json({ error: 'Informe o nome do material de embalagem.' });
      return;
    }
    const category: PackagingCategory = validPackagingCategories.includes(b.category) ? b.category : 'outros';
    const totalValue = round2(Math.max(0, Number(b.lastPurchaseTotal) || 0));
    const qty = Math.max(0, Number(b.lastPurchaseQty) || 0);
    if (qty <= 0) {
      res.status(400).json({ error: 'Informe a quantidade adquirida maior que zero.' });
      return;
    }
    const unitCost = round2(totalValue / qty);
    const now = new Date().toISOString();
    const purchaseDate = typeof b.lastPurchaseDate === 'string' && b.lastPurchaseDate.trim() ? b.lastPurchaseDate.trim() : now.slice(0, 10);

    const material: PackagingMaterial = {
      id: `pkg-${crypto.randomBytes(6).toString('hex')}`,
      name: b.name.trim(),
      category,
      supplier: typeof b.supplier === 'string' ? b.supplier.trim().slice(0, 120) : '',
      lastPurchaseTotal: totalValue,
      lastPurchaseQty: qty,
      unitCost,
      lastPurchaseDate: purchaseDate,
      stockQty: b.stockQty !== undefined ? Math.max(0, Number(b.stockQty) || 0) : qty,
      minStock: Math.max(0, Number(b.minStock) || 0),
      history: [
        {
          id: `rst-${crypto.randomBytes(5).toString('hex')}`,
          date: purchaseDate,
          supplier: typeof b.supplier === 'string' ? b.supplier.trim().slice(0, 120) : '',
          totalValue,
          quantity: qty,
          unitCost,
          notes: 'Cadastro inicial',
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    store.packagingMaterials.unshift(material);
    await persistStore(store);
    res.status(201).json({ material });
  });

  app.put('/api/admin/packaging/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    const mat = store.packagingMaterials.find((m) => m.id === req.params.id);
    if (!mat) {
      res.status(404).json({ error: 'Material não encontrado.' });
      return;
    }
    const b = req.body || {};
    if (isNonEmptyString(b.name, 120)) mat.name = b.name.trim();
    if (validPackagingCategories.includes(b.category)) mat.category = b.category;
    if (typeof b.supplier === 'string') mat.supplier = b.supplier.trim().slice(0, 120);
    if (b.stockQty !== undefined) mat.stockQty = Math.max(0, Number(b.stockQty) || 0);
    if (b.minStock !== undefined) mat.minStock = Math.max(0, Number(b.minStock) || 0);
    mat.updatedAt = new Date().toISOString();
    await persistStore(store);
    res.json({ material: mat });
  });

  app.post('/api/admin/packaging/:id/restock', requireAdmin, async (req, res) => {
    const store = loadStore();
    const mat = store.packagingMaterials.find((m) => m.id === req.params.id);
    if (!mat) {
      res.status(404).json({ error: 'Material não encontrado.' });
      return;
    }
    const { totalValue, quantity, supplier, date, notes } = req.body || {};
    const val = round2(Math.max(0, Number(totalValue) || 0));
    const qty = Math.max(0, Number(quantity) || 0);
    if (qty <= 0) {
      res.status(400).json({ error: 'A quantidade reposta deve ser maior que zero.' });
      return;
    }
    const newUnitCost = round2(val / qty);
    const restockDate = typeof date === 'string' && date.trim() ? date.trim() : new Date().toISOString().slice(0, 10);
    const sup = typeof supplier === 'string' && supplier.trim() ? supplier.trim().slice(0, 120) : mat.supplier;

    mat.history.unshift({
      id: `rst-${crypto.randomBytes(5).toString('hex')}`,
      date: restockDate,
      supplier: sup,
      totalValue: val,
      quantity: qty,
      unitCost: newUnitCost,
      notes: typeof notes === 'string' ? notes.trim().slice(0, 240) : '',
    });
    mat.lastPurchaseTotal = val;
    mat.lastPurchaseQty = qty;
    mat.unitCost = newUnitCost;
    mat.lastPurchaseDate = restockDate;
    mat.supplier = sup;
    mat.stockQty = round2(mat.stockQty + qty);
    mat.updatedAt = new Date().toISOString();

    await persistStore(store);
    res.json({ material: mat });
  });

  app.delete('/api/admin/packaging/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    store.packagingMaterials = store.packagingMaterials.filter((m) => m.id !== req.params.id);
    const pkg = store.pricingSettings.packaging;
    const idFields = [
      'pickupBagMaterialId',
      'shippingBoxMaterialId',
      'organzaMaterialId',
      'tagMaterialId',
      'cardMaterialId',
      'giftMaterialId',
    ] as const;
    for (const f of idFields) {
      if (pkg[f] === req.params.id) pkg[f] = '';
    }
    await persistStore(store);
    res.json({ ok: true });
  });

  // ---------------- FINANCEIRO & IA (ADMIN) ----------------

  const validExpenseCategories: FinancialExpenseCategory[] = [
    'marketing',
    'publicidade',
    'reposicao_materiais',
    'frete',
    'servicos',
    'compras_extraordinarias',
    'outras',
  ];
  const validDistributionBuckets: DistributionBucket[] = ['restock', 'reserve', 'investment', 'personal'];
  const validCashFlowCategories: CashFlowCategory[] = [
    'venda_recebida',
    'estorno',
    'despesa',
    'investimento',
    'reposicao_estoque',
    'retirada_pessoal',
    'aporte',
    'outros',
  ];

  app.get('/api/admin/finance/dashboard', requireAdmin, async (req, res) => {
    const store = loadStore();
    if (reconcileAllOrders(store)) {
      await persistStore(store);
    }
    const dashboard = buildFinanceDashboard(store, {
      period: typeof req.query.period === 'string' ? req.query.period : 'all',
      startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
      endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
      productId: typeof req.query.productId === 'string' ? req.query.productId : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      paymentMethod: typeof req.query.paymentMethod === 'string' ? req.query.paymentMethod : undefined,
      paymentStatus: typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus : undefined,
    });
    res.json({
      ...dashboard,
      products: store.products.map((p) => ({ id: p.id, name: p.name, category: p.category })),
    });
  });

  app.put('/api/admin/finance/orders/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    const { paymentStatus, amountPaid, amountRefunded, shippingSubsidized, additionalOrderExpenses } = req.body || {};
    if (validPaymentStatuses.includes(paymentStatus)) {
      order.paymentStatus = paymentStatus;
      order.updatedAt = new Date().toISOString();
    }
    const snapshot = syncOrderFinancialSnapshot(store, order, {
      amountPaid: amountPaid !== undefined ? Number(amountPaid) : undefined,
      amountRefunded: amountRefunded !== undefined ? Number(amountRefunded) : undefined,
      shippingSubsidized: shippingSubsidized !== undefined ? Number(shippingSubsidized) : undefined,
      additionalOrderExpenses: additionalOrderExpenses !== undefined ? Number(additionalOrderExpenses) : undefined,
    });
    await persistStore(store);
    res.json({ order, snapshot });
  });

  app.post('/api/admin/finance/expenses', requireAdmin, async (req, res) => {
    const store = loadStore();
    const { date, category, description, value, notes } = req.body || {};
    if (!isNonEmptyString(description, 200)) {
      res.status(400).json({ error: 'Informe a descrição da despesa.' });
      return;
    }
    const amount = round2(Number(value));
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Informe um valor válido maior que zero.' });
      return;
    }
    const expense: FinancialExpense = {
      id: `exp-${crypto.randomBytes(6).toString('hex')}`,
      date: typeof date === 'string' && date.trim() ? date.trim().slice(0, 10) : new Date().toISOString().slice(0, 10),
      category: validExpenseCategories.includes(category) ? category : 'outras',
      description: description.trim(),
      value: amount,
      notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
      createdAt: new Date().toISOString(),
    };
    store.expenses.unshift(expense);
    await persistStore(store);
    res.status(201).json({ expense });
  });

  app.delete('/api/admin/finance/expenses/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    store.expenses = store.expenses.filter((e) => e.id !== req.params.id);
    await persistStore(store);
    res.json({ ok: true });
  });

  app.put('/api/admin/finance/config', requireAdmin, async (req, res) => {
    const store = loadStore();
    const b = req.body || {};
    if (b.initialCashBalance !== undefined) {
      const bal = Number(b.initialCashBalance);
      if (Number.isFinite(bal)) store.financeConfig.initialCashBalance = round2(bal);
    }
    if (b.distribution && typeof b.distribution === 'object') {
      const d = b.distribution;
      const r = Number(d.restockPercent);
      const resv = Number(d.reservePercent);
      const inv = Number(d.investmentPercent);
      const pers = Number(d.personalWithdrawalPercent);
      if ([r, resv, inv, pers].some((v) => !Number.isFinite(v) || v < 0)) {
        res.status(400).json({ error: 'Os percentuais devem ser números válidos e não negativos.' });
        return;
      }
      if (Math.abs(r + resv + inv + pers - 100) > 0.01) {
        res.status(400).json({ error: 'A soma dos percentuais de distribuição de lucro deve totalizar exatamente 100%.' });
        return;
      }
      store.financeConfig.distribution = {
        restockPercent: round2(r),
        reservePercent: round2(resv),
        investmentPercent: round2(inv),
        personalWithdrawalPercent: round2(pers),
      };
    }
    await persistStore(store);
    res.json({ financeConfig: store.financeConfig });
  });

  app.post('/api/admin/finance/distributions', requireAdmin, async (req, res) => {
    const store = loadStore();
    const b = req.body || {};

    // Mode 1: allocate current positive net profit automatically by configured percentages
    if (b.autoAllocatePeriod) {
      reconcileAllOrders(store);
      const dash = buildFinanceDashboard(store, { period: String(b.autoAllocatePeriod) });
      if (dash.kpis.netProfit <= 0) {
        res.status(400).json({ error: 'Não há lucro líquido positivo neste período para distribuir.' });
        return;
      }
      const p = dash.kpis.projectedDistribution;
      const dateStr = new Date().toISOString().slice(0, 10);
      const periodLabel = typeof b.periodLabel === 'string' && b.periodLabel.trim() ? b.periodLabel.trim().slice(0, 60) : String(b.autoAllocatePeriod);
      const createdAt = new Date().toISOString();
      const buckets: Array<{ bucket: DistributionBucket; amount: number; label: string }> = [
        { bucket: 'restock', amount: p.restock, label: 'Reposição de estoque' },
        { bucket: 'reserve', amount: p.reserve, label: 'Reserva financeira' },
        { bucket: 'investment', amount: p.investment, label: 'Investimentos na loja' },
        { bucket: 'personal', amount: p.personal, label: 'Retirada pessoal' },
      ];
      for (const item of buckets) {
        if (item.amount > 0) {
          store.profitDistributions.unshift({
            id: `dst-${crypto.randomBytes(6).toString('hex')}`,
            date: dateStr,
            type: 'allocation',
            bucket: item.bucket,
            amount: item.amount,
            description: `Distribuição automática (${item.label}) — ${periodLabel}`,
            relatedPeriod: periodLabel,
            createdAt,
          });
        }
      }
      await persistStore(store);
      res.status(201).json({ ok: true, distributedTotal: p.baseProfit });
      return;
    }

    // Mode 2: manual allocation or usage from a specific bucket
    const { type, bucket, amount, description, date } = b;
    if (!validDistributionBuckets.includes(bucket)) {
      res.status(400).json({ error: 'Categoria de reserva inválida.' });
      return;
    }
    const parsedAmount = round2(Number(amount));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      res.status(400).json({ error: 'Informe um valor maior que zero.' });
      return;
    }
    if (!isNonEmptyString(description, 200)) {
      res.status(400).json({ error: 'Informe a descrição da movimentação.' });
      return;
    }
    const entry: ProfitDistributionEntry = {
      id: `dst-${crypto.randomBytes(6).toString('hex')}`,
      date: typeof date === 'string' && date.trim() ? date.trim().slice(0, 10) : new Date().toISOString().slice(0, 10),
      type: type === 'allocation' ? 'allocation' : 'usage',
      bucket,
      amount: parsedAmount,
      description: description.trim(),
      createdAt: new Date().toISOString(),
    };
    store.profitDistributions.unshift(entry);
    await persistStore(store);
    res.status(201).json({ entry });
  });

  app.delete('/api/admin/finance/distributions/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    store.profitDistributions = store.profitDistributions.filter((d) => d.id !== req.params.id);
    await persistStore(store);
    res.json({ ok: true });
  });

  app.post('/api/admin/finance/cashflow', requireAdmin, async (req, res) => {
    const store = loadStore();
    const { date, kind, category, description, amount, notes } = req.body || {};
    if (!isNonEmptyString(description, 200)) {
      res.status(400).json({ error: 'Informe a descrição da movimentação.' });
      return;
    }
    const val = round2(Number(amount));
    if (!Number.isFinite(val) || val <= 0) {
      res.status(400).json({ error: 'Informe um valor válido maior que zero.' });
      return;
    }
    const entry: CashFlowEntry = {
      id: `cf-man-${crypto.randomBytes(6).toString('hex')}`,
      date: typeof date === 'string' && date.trim() ? date.trim().slice(0, 10) : new Date().toISOString().slice(0, 10),
      kind: kind === 'inflow' ? 'inflow' : 'outflow',
      category: validCashFlowCategories.includes(category) ? category : 'outros',
      description: description.trim(),
      amount: val,
      sourceType: 'manual',
      notes: typeof notes === 'string' ? notes.trim().slice(0, 300) : '',
      createdAt: new Date().toISOString(),
    };
    store.manualCashFlow.unshift(entry);
    await persistStore(store);
    res.status(201).json({ entry });
  });

  app.delete('/api/admin/finance/cashflow/:id', requireAdmin, async (req, res) => {
    const store = loadStore();
    store.manualCashFlow = store.manualCashFlow.filter((c) => c.id !== req.params.id);
    await persistStore(store);
    res.json({ ok: true });
  });

  app.post('/api/admin/finance/ai-assistant', requireAdmin, async (req, res) => {
    const { question } = req.body || {};
    if (!isNonEmptyString(question, 1000)) {
      res.status(400).json({ error: 'Digite uma pergunta para o assistente financeiro.' });
      return;
    }
    try {
      const store = loadStore();
      const answer = await askFinancialAssistant(store, question.trim());
      res.json({ answer });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Não foi possível consultar o assistente agora.';
      res.status(502).json({ error: message });
    }
  });

  // Fallback for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Rota não encontrada.' });
  });

  // Global error handler (prevents leaking DB internals or stack traces)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Lunéa Joias] Erro interno:', err instanceof Error ? err.message : err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Não foi possível concluir a operação no banco de dados.' });
    }
  });

  // ---------------- VITE / STATIC SERVING ----------------

  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Lunéa Joias server listening on http://localhost:${port}`);
  });

  const shutdown = () => {
    server.close(() => {
      closePool().finally(() => process.exit(0));
    });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

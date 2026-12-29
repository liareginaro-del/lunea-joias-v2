import crypto from 'node:crypto';
import {
  getUploadedImageFromDb,
  initDatabaseSchema,
  isDatabaseConfigured,
  loadStoreFromPostgres,
  saveStoreToPostgres,
  saveUploadedImageToDb,
} from './db';
import type {
  Banner,
  CashFlowEntry,
  CompetitorPriceRef,
  ComplexityLevel,
  ComplexityRule,
  Coupon,
  CustomerProfile,
  FinanceConfig,
  FinancialExpense,
  FinishingTier,
  FinishingTierRule,
  NewsletterSubscriber,
  Order,
  OrderFinancialSnapshot,
  PackagingMaterial,
  PriceHistoryEntry,
  PricingSettings,
  Product,
  ProductCategory,
  ProductCostConfig,
  ProductVariation,
  Review,
  StockMovement,
  StockMovementType,
  StoreSettings,
  ProfitDistributionEntry,
} from '../src/types';

export interface StoredCustomer extends CustomerProfile {
  passwordHash: string;
}

export interface StoredAdmin {
  email: string;
  passwordHash: string;
  claimedAt: string;
}

export const CATEGORY_SKU_PREFIXES: Record<ProductCategory, string> = {
  aneis: 'ANE',
  colares: 'COL',
  gargantilhas: 'GAR',
  pulseiras: 'PUL',
  braceletes: 'BRA',
  brincos: 'BRI',
  conjuntos: 'CJT',
  tornozeleiras: 'TOR',
};

export function createEmptySkuSequences(): Record<ProductCategory, number> {
  return {
    aneis: 0,
    colares: 0,
    gargantilhas: 0,
    pulseiras: 0,
    braceletes: 0,
    brincos: 0,
    conjuntos: 0,
    tornozeleiras: 0,
  };
}

export function createDefaultFinishingTiers(): Record<FinishingTier, FinishingTierRule> {
  return {
    simples: {
      label: 'Peças simples',
      description: 'Peças lisas, minimalistas, sem pedrarias ou cravejamento.',
      referenceMarginPercent: 55,
      minMarginPercent: 40,
    },
    pedrarias: {
      label: 'Peças com pedrarias',
      description: 'Peças com pedras coloridas, pérolas ou aplicações decorativas.',
      referenceMarginPercent: 60,
      minMarginPercent: 45,
    },
    cravejadas: {
      label: 'Peças cravejadas',
      description: 'Peças com zircônias cravejadas, múltiplas pedras e acabamento elaborado.',
      referenceMarginPercent: 65,
      minMarginPercent: 50,
    },
  };
}

export function createDefaultComplexityLevels(): Record<ComplexityLevel, ComplexityRule> {
  return {
    basico: { label: 'Básico', marginAdjustmentPercent: 0 },
    intermediario: { label: 'Intermediário', marginAdjustmentPercent: 1.5 },
    elaborado: { label: 'Elaborado', marginAdjustmentPercent: 3 },
    premium: { label: 'Premium', marginAdjustmentPercent: 5 },
  };
}

export function formatSku(category: ProductCategory, sequenceNumber: number): string {
  const prefix = CATEGORY_SKU_PREFIXES[category] || 'COL';
  return `LJ-${prefix}-${String(sequenceNumber).padStart(3, '0')}`;
}

function parseSkuNumber(sku: string | undefined, expectedPrefix: string): number {
  if (!sku) return 0;
  const match = new RegExp(`^LJ-${expectedPrefix}-(\\d+)$`).exec(sku.trim().toUpperCase());
  return match ? Number(match[1]) || 0 : 0;
}

function getAllKnownSkus(store: StoreData): Set<string> {
  const known = new Set<string>();
  for (const s of store.reservedSkus || []) {
    if (s) known.add(s.toUpperCase());
  }
  for (const p of store.products || []) {
    if (p.sku) known.add(p.sku.toUpperCase());
    if (Array.isArray(p.variations)) {
      for (const v of p.variations) {
        if (v.sku) known.add(v.sku.toUpperCase());
      }
    }
  }
  for (const m of store.stockMovements || []) {
    if (m.productSku) known.add(m.productSku.toUpperCase());
    if (m.variationSku) known.add(m.variationSku.toUpperCase());
  }
  return known;
}

function computeSafeNextNumber(store: StoreData, category: ProductCategory): number {
  const prefix = CATEGORY_SKU_PREFIXES[category] || 'COL';
  let maxSeq = Number(store.skuSequences?.[category]) || 0;
  const known = getAllKnownSkus(store);
  for (const s of known) {
    const num = parseSkuNumber(s, prefix);
    if (num > maxSeq) maxSeq = num;
  }
  let candidate = maxSeq + 1;
  while (known.has(formatSku(category, candidate).toUpperCase())) {
    candidate += 1;
  }
  return candidate;
}

export function previewNextSku(store: StoreData, category: ProductCategory): string {
  return formatSku(category, computeSafeNextNumber(store, category));
}

export function allocateNextSku(store: StoreData, category: ProductCategory): string {
  if (!store.skuSequences) store.skuSequences = createEmptySkuSequences();
  if (!Array.isArray(store.reservedSkus)) store.reservedSkus = [];
  const nextNum = computeSafeNextNumber(store, category);
  const sku = formatSku(category, nextNum);
  store.skuSequences[category] = nextNum;
  if (!store.reservedSkus.includes(sku)) {
    store.reservedSkus.push(sku);
  }
  return sku;
}

export function allocateVariationSku(store: StoreData, productSku: string, existingVariations: ProductVariation[]): string {
  if (!Array.isArray(store.reservedSkus)) store.reservedSkus = [];
  const known = getAllKnownSkus(store);
  const prefix = `${productSku.toUpperCase()}-V`;
  let maxIdx = 0;
  for (const v of existingVariations) {
    if (v.sku && v.sku.toUpperCase().startsWith(prefix)) {
      const n = Number(v.sku.toUpperCase().slice(prefix.length));
      if (Number.isFinite(n) && n > maxIdx) maxIdx = n;
    }
  }
  for (const s of known) {
    if (s.startsWith(prefix)) {
      const n = Number(s.slice(prefix.length));
      if (Number.isFinite(n) && n > maxIdx) maxIdx = n;
    }
  }
  let idx = maxIdx + 1;
  let candidate = `${productSku}-V${String(idx).padStart(2, '0')}`;
  while (known.has(candidate.toUpperCase())) {
    idx += 1;
    candidate = `${productSku}-V${String(idx).padStart(2, '0')}`;
  }
  if (!store.reservedSkus.includes(candidate)) {
    store.reservedSkus.push(candidate);
  }
  return candidate;
}

export function syncProductTotalStock(product: Product): void {
  if (Array.isArray(product.variations) && product.variations.length > 0) {
    product.stock = product.variations
      .filter((v) => v.active !== false)
      .reduce((acc, v) => acc + Math.max(0, Math.floor(Number(v.stock) || 0)), 0);
  }
}

export function recordStockMovement(
  store: StoreData,
  params: {
    product: Product;
    variation?: ProductVariation | null;
    type: StockMovementType;
    quantityDelta: number;
    previousStock: number;
    newStock: number;
    referenceOrderId?: string | null;
    referenceOrderCode?: string | null;
    unitCost?: number | null;
    reason: string;
    createdBy: string;
  },
): StockMovement {
  if (!Array.isArray(store.stockMovements)) store.stockMovements = [];
  const movement: StockMovement = {
    id: `mov-${crypto.randomBytes(6).toString('hex')}`,
    productId: params.product.id,
    productSku: params.product.sku || '',
    productName: params.product.name,
    variationId: params.variation?.id || null,
    variationSku: params.variation?.sku || null,
    variationLabel: params.variation?.label || null,
    type: params.type,
    quantityDelta: Math.trunc(params.quantityDelta),
    previousStock: Math.max(0, Math.trunc(params.previousStock)),
    newStock: Math.max(0, Math.trunc(params.newStock)),
    referenceOrderId: params.referenceOrderId || null,
    referenceOrderCode: params.referenceOrderCode || null,
    unitCost:
      params.unitCost !== undefined && params.unitCost !== null && Number.isFinite(params.unitCost)
        ? Number(params.unitCost.toFixed(2))
        : null,
    reason: params.reason.trim().slice(0, 300),
    createdAt: new Date().toISOString(),
    createdBy: params.createdBy,
  };
  store.stockMovements.unshift(movement);
  return movement;
}

export function ensureProductSkus(store: StoreData): boolean {
  let changed = false;
  if (!store.skuSequences) {
    store.skuSequences = createEmptySkuSequences();
    changed = true;
  }
  if (!Array.isArray(store.reservedSkus)) {
    store.reservedSkus = [];
    changed = true;
  }
  if (!Array.isArray(store.stockMovements)) {
    store.stockMovements = [];
    changed = true;
  }

  // First pass: register existing SKUs so sequences never collide with them
  for (const p of store.products) {
    if (p.sku) {
      const upper = p.sku.toUpperCase();
      if (!store.reservedSkus.includes(upper)) {
        store.reservedSkus.push(upper);
        changed = true;
      }
      const prefix = CATEGORY_SKU_PREFIXES[p.category];
      if (prefix) {
        const num = parseSkuNumber(upper, prefix);
        if (num > (store.skuSequences[p.category] || 0)) {
          store.skuSequences[p.category] = num;
          changed = true;
        }
      }
    }
    if (!p.status) {
      p.status = 'active';
      changed = true;
    }
    if (typeof p.minStock !== 'number' || Number.isNaN(p.minStock)) {
      p.minStock = 3;
      changed = true;
    }
    if (!Array.isArray(p.variations)) {
      p.variations = [];
      changed = true;
    }
  }

  // Second pass: allocate sequential SKUs chronologically (oldest first) for legacy products without SKU
  const missing = [...store.products]
    .filter((p) => !p.sku)
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  for (const p of missing) {
    p.sku = allocateNextSku(store, p.category);
    if (store.productCosts[p.id] && !store.productCosts[p.id].sku) {
      store.productCosts[p.id].sku = p.sku;
    }
    changed = true;
  }

  // Ensure every product variation has an immutable SKU
  for (const p of store.products) {
    if (p.sku && Array.isArray(p.variations) && p.variations.length > 0) {
      for (const v of p.variations) {
        if (!v.sku) {
          v.sku = allocateVariationSku(store, p.sku, p.variations);
          changed = true;
        } else if (!store.reservedSkus.includes(v.sku.toUpperCase())) {
          store.reservedSkus.push(v.sku.toUpperCase());
          changed = true;
        }
      }
    }
    if (p.sku && store.productCosts[p.id] && store.productCosts[p.id].sku !== p.sku) {
      store.productCosts[p.id].sku = p.sku;
      changed = true;
    }
  }

  return changed;
}

export interface StoreData {
  products: Product[];
  orders: Order[];
  customers: StoredCustomer[];
  coupons: Coupon[];
  reviews: Review[];
  banners: Banner[];
  newsletter: NewsletterSubscriber[];
  settings: StoreSettings;
  admin: StoredAdmin | null;
  orderSequence: number;
  skuSequences: Record<ProductCategory, number>;
  reservedSkus: string[];
  stockMovements: StockMovement[];
  packagingMaterials: PackagingMaterial[];
  competitorPrices: CompetitorPriceRef[];
  productCosts: Record<string, ProductCostConfig>;
  priceHistory: PriceHistoryEntry[];
  pricingSettings: PricingSettings;
  orderFinancials: OrderFinancialSnapshot[];
  expenses: FinancialExpense[];
  profitDistributions: ProfitDistributionEntry[];
  manualCashFlow: CashFlowEntry[];
  financeConfig: FinanceConfig;
}

const memoryUploads = new Map<string, { mimeType: string; content: Buffer }>();

export const STUDIO_IMAGES = {
  hero: '/src/assets/images/hero_lunea_silver_1797618055035.jpg',
  rings: '/src/assets/images/cat_rings_silver_1797618055195.jpg',
  necklaces: '/src/assets/images/cat_necklaces_moon_1797618054420.jpg',
  earrings: '/src/assets/images/cat_earrings_pearl_1797618054955.jpg',
  gold: '/src/assets/images/cat_gold_vermeil_1797618055565.jpg',
  sets: '/src/assets/images/cat_sets_editorial_1797618055080.jpg',
} as const;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function safeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function createInitialData(): StoreData {
  const now = new Date().toISOString();

  const products: Product[] = [
    {
      id: 'prod-colar-lua-estrela',
      slug: 'colar-lua-crescente-e-estrela',
      name: 'Colar Lua Crescente & Estrela',
      shortDescription: 'Pingente delicado em forma de lua crescente acompanhado por uma pequena estrela.',
      description:
        'Confeccionado em prata 925 com acabamento polido, o Colar Lua Crescente & Estrela traduz a assinatura da Lunéa Joias em um desenho leve e atemporal. Ideal para usar sozinho ou em composições com outras correntes finas.',
      category: 'colares',
      material: 'Prata 925',
      price: 169.9,
      promoPrice: 149.9,
      stock: 12,
      images: [STUDIO_IMAGES.necklaces, STUDIO_IMAGES.hero],
      isNew: true,
      isBestSeller: true,
      isFeatured: true,
      salesCount: 42,
      careNotes: 'Evite contato direto com perfumes, cremes e água do mar ou piscina. Guarde em local seco e limpe suavemente com flanela seca.',
      weightGrams: 3.2,
      dimensionsCm: { length: 12, width: 12, height: 3 },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-anel-solitario-lyra',
      slug: 'anel-solitario-lyra-prata-925',
      name: 'Anel Solitário Lyra',
      shortDescription: 'Anel solitário de aro fino com brilho discreto e elegante.',
      description:
        'O Anel Solitário Lyra combina proporção delicada e acabamento em prata 925 para iluminar o dia a dia ou acompanhar ocasiões especiais. Uma peça versátil que harmoniza com aparadores e alianças.',
      category: 'aneis',
      material: 'Prata 925',
      price: 129.9,
      promoPrice: null,
      stock: 8,
      images: [STUDIO_IMAGES.rings, STUDIO_IMAGES.hero],
      isNew: false,
      isBestSeller: true,
      isFeatured: true,
      salesCount: 36,
      careNotes: 'Retire ao realizar tarefas manuais com produtos abrasivos. Limpe com flanela própria para prata.',
      weightGrams: 2.1,
      dimensionsCm: { length: 10, width: 10, height: 3 },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-brinco-gota-serena',
      slug: 'brinco-gota-serena-prata-925',
      name: 'Brinco Gota Serena',
      shortDescription: 'Gota polida leve com caimento suave e confortável.',
      description:
        'Desenhado para oferecer luminosidade próxima ao rosto sem pesar, o Brinco Gota Serena é elaborado em prata 925 com polimento espelhado. Perfeito para transitar do casual ao sofisticado.',
      category: 'brincos',
      material: 'Prata 925',
      price: 119.9,
      promoPrice: null,
      stock: 15,
      images: [STUDIO_IMAGES.earrings, STUDIO_IMAGES.sets],
      isNew: true,
      isBestSeller: false,
      isFeatured: true,
      salesCount: 24,
      careNotes: 'Guarde separado de outras peças para evitar riscos no acabamento polido.',
      weightGrams: 2.8,
      dimensionsCm: { length: 10, width: 10, height: 3 },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-pulseira-laminada-auro',
      slug: 'pulseira-laminada-prata-banhada-ouro-18k',
      name: 'Pulseira Laminada Lumière',
      shortDescription: 'Malha laminada maleável em prata 925 banhada a ouro 18k.',
      description:
        'Sofisticação sutil no pulso. A Pulseira Laminada Lumière é produzida em prata 925 com banho de ouro 18k em tonalidade suave e elegante, acompanhando perfeitamente o movimento natural.',
      category: 'pulseiras',
      material: 'Prata 925 banhada a ouro 18k',
      price: 189.9,
      promoPrice: 169.9,
      stock: 3,
      images: [STUDIO_IMAGES.gold, STUDIO_IMAGES.hero],
      isNew: true,
      isBestSeller: true,
      isFeatured: true,
      salesCount: 31,
      careNotes: 'Evite umidade e perfumes para preservar o banho de ouro 18k por muito mais tempo. Guarde estendida para não marcar a malha.',
      weightGrams: 4.0,
      dimensionsCm: { length: 14, width: 10, height: 3 },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-conjunto-aurora-prata',
      slug: 'conjunto-aurora-colar-e-brincos-prata-925',
      name: 'Conjunto Aurora',
      shortDescription: 'Colar e par de brincos coordenados em embalagem presenteável.',
      description:
        'O Conjunto Aurora reúne colar delicado e brincos combinando em prata 925. Acompanha embalagem especial da Lunéa Joias pronta para presentear ou guardar suas peças com carinho.',
      category: 'conjuntos',
      material: 'Prata 925',
      price: 259.9,
      promoPrice: 229.9,
      stock: 5,
      images: [STUDIO_IMAGES.sets, STUDIO_IMAGES.necklaces],
      isNew: false,
      isBestSeller: true,
      isFeatured: true,
      salesCount: 28,
      careNotes: 'Conserve na caixa ou saquinho individual após o uso, longe de umidade excessiva.',
      weightGrams: 6.5,
      dimensionsCm: { length: 16, width: 14, height: 4 },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-argola-minimal-celeste',
      slug: 'argola-minimal-celeste-prata-925',
      name: 'Argola Minimal Celeste',
      shortDescription: 'Argola clássica de fecho articulado para o uso diário.',
      description:
        'Essencial no porta-joias, a Argola Minimal Celeste em prata 925 traz linhas limpas, fecho confortável e brilho duradouro. Ideal para o primeiro ou segundo furo.',
      category: 'brincos',
      material: 'Prata 925',
      price: 89.9,
      promoPrice: null,
      stock: 18,
      images: [STUDIO_IMAGES.earrings, STUDIO_IMAGES.rings],
      isNew: false,
      isBestSeller: true,
      isFeatured: true,
      salesCount: 51,
      careNotes: 'Higienize delicadamente com água morna e sabão neutro, secando completamente após a limpeza.',
      weightGrams: 1.9,
      dimensionsCm: { length: 10, width: 10, height: 3 },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-anel-trancado-brisa',
      slug: 'anel-trancado-brisa-prata-925',
      name: 'Anel Trançado Brisa',
      shortDescription: 'Textura torcida delicada que reflete luz a cada movimento.',
      description:
        'Um toque orgânico para compor o seu mix de anéis. O Anel Trançado Brisa é feito em prata 925 com acabamento polido e conforto anatômico.',
      category: 'aneis',
      material: 'Prata 925',
      price: 94.9,
      promoPrice: null,
      stock: 2,
      images: [STUDIO_IMAGES.rings, STUDIO_IMAGES.hero],
      isNew: true,
      isBestSeller: false,
      isFeatured: false,
      salesCount: 15,
      careNotes: 'Guarde em local seco para reduzir a oxidação natural da prata 925.',
      weightGrams: 1.7,
      dimensionsCm: { length: 10, width: 10, height: 3 },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-colar-elos-ouro-18k',
      slug: 'colar-elos-delicados-ouro-18k',
      name: 'Colar Elos Delicados',
      shortDescription: 'Corrente fina e luminosa em prata 925 banhada a ouro 18k.',
      description:
        'Clássico contemporâneo em prata 925 banhada a ouro 18k. Com regulagem prática e brilho suave, é perfeito para criar camadas elegantes com outros colares.',
      category: 'colares',
      material: 'Prata 925 banhada a ouro 18k',
      price: 179.9,
      promoPrice: null,
      stock: 9,
      images: [STUDIO_IMAGES.gold, STUDIO_IMAGES.sets],
      isNew: true,
      isBestSeller: false,
      isFeatured: true,
      salesCount: 19,
      careNotes: 'Aplique perfume e cosméticos antes de vestir a peça. Limpe suavemente com flanela seca.',
      weightGrams: 3.4,
      dimensionsCm: { length: 12, width: 12, height: 3 },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-pulseira-elos-prata',
      slug: 'pulseira-elos-fino-prata-925',
      name: 'Pulseira Elos Sutil',
      shortDescription: 'Pulseira de corrente fina com fecho seguro e delicado.',
      description:
        'Discreta, leve e atemporal, a Pulseira Elos Sutil em prata 925 é ideal para uso contínuo ou para combinar com relógios e braceletes.',
      category: 'pulseiras',
      material: 'Prata 925',
      price: 109.9,
      promoPrice: 95.9,
      stock: 11,
      images: [STUDIO_IMAGES.hero, STUDIO_IMAGES.necklaces],
      isNew: false,
      isBestSeller: false,
      isFeatured: false,
      salesCount: 22,
      careNotes: 'Evite contato com produtos químicos de limpeza e guarde em saquinho individual.',
      weightGrams: 2.3,
      dimensionsCm: { length: 12, width: 10, height: 3 },
      createdAt: now,
      updatedAt: now,
    },
  ];

  const coupons: Coupon[] = [
    {
      id: 'cupom-bemvinda10',
      code: 'BEMVINDA10',
      type: 'percent',
      value: 10,
      minSubtotal: 100,
      active: true,
      expiresAt: null,
      usageCount: 0,
      createdAt: now,
    },
  ];

  const reviews: Review[] = [
    {
      id: 'rev-1',
      productId: 'prod-colar-lua-estrela',
      productName: 'Colar Lua Crescente & Estrela',
      authorName: 'Camila Ferreira',
      city: 'Belo Horizonte, MG',
      rating: 5,
      comment: 'A delicadeza do colar pessoalmente é ainda mais bonita. Chegou em uma embalagem super cuidadosa e virou meu favorito do dia a dia.',
      approved: true,
      verifiedPurchase: true,
      createdAt: now,
    },
    {
      id: 'rev-2',
      productId: 'prod-conjunto-aurora-prata',
      productName: 'Conjunto Aurora',
      authorName: 'Mariana Souza',
      city: 'Curitiba, PR',
      rating: 5,
      comment: 'Comprei para presentear minha irmã e o atendimento foi extremamente atencioso. Tudo veio impecável, do embrulho ao brilho das peças.',
      approved: true,
      verifiedPurchase: true,
      createdAt: now,
    },
    {
      id: 'rev-3',
      productId: 'prod-pulseira-laminada-auro',
      productName: 'Pulseira Laminada Lumière',
      authorName: 'Beatriz Oliveira',
      city: 'São Paulo, SP',
      rating: 5,
      comment: 'O tom do banho de ouro 18k é muito suave e elegante, nada exagerado. Combina perfeitamente com minhas peças em prata 925.',
      approved: true,
      verifiedPurchase: true,
      createdAt: now,
    },
  ];

  const banners: Banner[] = [
    {
      id: 'banner-1',
      title: 'Coleção Essência Lunar',
      subtitle: 'Peças em prata 925 e prata 925 banhada a ouro 18k pensadas para iluminar momentos especiais.',
      ctaLabel: 'Explorar novidades',
      targetPath: '/catalogo?filtro=novidades',
      image: STUDIO_IMAGES.sets,
      active: true,
      createdAt: now,
    },
  ];

  const settings: StoreSettings = {
    brandName: 'Lunéa Joias',
    announcementMessages: [
      'Conheça nossa coleção de prata 925',
      'Embalagem especial em todos os pedidos',
      'Compre com segurança',
    ],
    heroTitle: 'Sua essência merece brilhar.',
    heroSubtitle: 'Descubra joias que revelam sua beleza em cada detalhe.',
    heroCta: 'Conheça nossa coleção',
    aboutTitle: 'Muito além de uma joia.',
    aboutBody:
      'Acreditamos que cada pessoa carrega uma essência única. Nossa missão é encontrar joias que valorizem sua beleza, expressem sua personalidade e acompanhem momentos especiais. Cada detalhe importa, e queremos fazer parte da sua história.',
    specialBannerTitle: 'Delicadeza em prata 925 e ouro 18k.',
    specialBannerSubtitle: 'Conheça nossas composições prontas para usar no dia a dia ou presentear alguém especial.',
    specialBannerCta: 'Ver toda a coleção',
    whatsappNumber: '',
    instagramHandle: 'luneajoias',
    contactEmail: '',
    pixKey: '',
    pixKeyType: 'random',
    pixMerchantName: 'Lunéa Joias',
    pixMerchantCity: '',
    creditCardEnabled: false,
    creditCardInstructions:
      'Caso habilitado, as taxas da operadora são repassadas de forma transparente ao comprador antes da confirmação do link de pagamento.',
    shippingOriginCep: process.env.STORE_ORIGIN_CEP || '',
    gaMeasurementId: '',
    pickupEnabled: true,
    pickupAddress: '',
    pickupHours: '',
    pickupInstructions: '',
    categoryImages: {},
  };

  return {
    products,
    orders: [],
    customers: [],
    coupons,
    reviews,
    banners,
    newsletter: [],
    settings,
    admin: null,
    orderSequence: 1001,
    skuSequences: createEmptySkuSequences(),
    reservedSkus: [],
    stockMovements: [],
    packagingMaterials: [],
    competitorPrices: [],
    productCosts: {},
    priceHistory: [],
    pricingSettings: {
      defaultMarginPercent: 55,
      defaultPixFeePercent: 0,
      defaultCardFeePercent: 0,
      defaultCashFeePercent: 0,
      defaultOtherTaxPercent: 0,
      finishingTiers: createDefaultFinishingTiers(),
      complexityLevels: createDefaultComplexityLevels(),
      packaging: {
        pickupMixPercent: 60,
        shippingMixPercent: 40,
        avgItemsPerOrder: 1.5,
        pickupCardsPerOrder: 1,
        shippingCardsPerOrder: 1,
        shippingGiftsPerOrder: 1,
        pickupBagMaterialId: '',
        shippingBoxMaterialId: '',
        organzaMaterialId: '',
        tagMaterialId: '',
        cardMaterialId: '',
        giftMaterialId: '',
      },
    },
    orderFinancials: [],
    expenses: [],
    profitDistributions: [],
    manualCashFlow: [],
    financeConfig: {
      initialCashBalance: 0,
      distribution: {
        restockPercent: 50,
        reservePercent: 25,
        investmentPercent: 15,
        personalWithdrawalPercent: 10,
      },
    },
  };
}

let cachedStore: StoreData | null = null;
let storeInitialized = false;

export async function initStore(): Promise<StoreData> {
  if (storeInitialized && cachedStore) return cachedStore;
  const fallback = createInitialData();

  if (!isDatabaseConfigured()) {
    console.warn(
      '[Lunéa Joias] DATABASE_URL não configurada. Os dados funcionarão apenas em memória até que DATABASE_URL seja definida no ambiente (nenhum arquivo local em data/ será usado).',
    );
    cachedStore = fallback;
    ensureProductSkus(cachedStore);
    storeInitialized = true;
    return cachedStore;
  }

  await initDatabaseSchema();
  const { store, isBrandNew } = await loadStoreFromPostgres(fallback);
  cachedStore = store;
  const migrated = ensureProductSkus(cachedStore);

  if (isBrandNew || migrated) {
    await saveStoreToPostgres(cachedStore);
  }

  storeInitialized = true;
  console.log('[Lunéa Joias] Banco de dados PostgreSQL inicializado e conectado.');
  return cachedStore;
}

export function loadStore(): StoreData {
  if (!cachedStore) {
    cachedStore = createInitialData();
    ensureProductSkus(cachedStore);
  }
  return cachedStore;
}

export async function persistStore(data: StoreData): Promise<void> {
  cachedStore = data;
  if (!isDatabaseConfigured()) {
    return;
  }
  await saveStoreToPostgres(data);
}

export async function saveUploadedImage(
  filename: string,
  mimeType: string,
  content: Buffer,
): Promise<void> {
  if (!isDatabaseConfigured()) {
    memoryUploads.set(filename, { mimeType, content });
    return;
  }
  await saveUploadedImageToDb(filename, mimeType, content);
}

export async function getUploadedImage(
  filename: string,
): Promise<{ mimeType: string; content: Buffer } | null> {
  if (!isDatabaseConfigured()) {
    return memoryUploads.get(filename) ?? null;
  }
  return getUploadedImageFromDb(filename);
}

export function sanitizeCustomer(c: StoredCustomer): CustomerProfile {
  return {
    id: c.id,
    name: c.name,
    email: c.email,
    phone: c.phone,
    cpf: c.cpf,
    addresses: c.addresses,
    favoriteIds: c.favoriteIds,
    createdAt: c.createdAt,
  };
}

export function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

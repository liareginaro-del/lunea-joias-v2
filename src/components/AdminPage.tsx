import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Calculator,
  Check,
  Edit3,
  LayoutDashboard,
  Lock,
  LogOut,
  MessageSquare,
  Package,
  Plus,
  RotateCcw,
  Settings,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import type {
  AdminOverviewStats,
  Banner,
  CategorySlug,
  Coupon,
  FulfillmentStatus,
  MaterialLabel,
  NewsletterSubscriber,
  Order,
  PackagingCostSummary,
  PaymentStatus,
  PixKeyType,
  Product,
  ProductCostConfig,
  ProductPricingRow,
  Review,
  StockMovement,
  StoreSettings,
} from '../types';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  ORDER_DELIVERY_LABELS,
  ORDER_FULFILLMENT_LABELS,
  ORDER_PAYMENT_LABELS,
  ORDER_PAYMENT_METHOD_LABELS,
  STUDIO_IMAGE_PATHS,
  apiRequest,
  formatBRL,
  formatCep,
} from '../lib/storefront';
import { MoonStarMark, SafeImage } from './BrandMark';
import { FinanceModule } from './admin/FinanceModule';
import { PricingModule } from './admin/PricingModule';
import { ProductsManager } from './admin/ProductsManager';

interface AdminPageProps {
  adminToken: string | null;
  onAdminAuth: (token: string | null) => void;
  onStoreChanged: () => void;
}

type AdminTab =
  | 'visao'
  | 'produtos'
  | 'pedidos'
  | 'financeiro'
  | 'precificacao'
  | 'cupons'
  | 'conteudo'
  | 'avaliacoes'
  | 'config';

interface DashboardData {
  stats: AdminOverviewStats;
  products: Product[];
  orders: Order[];
  coupons: Coupon[];
  reviews: Review[];
  banners: Banner[];
  newsletter: NewsletterSubscriber[];
  settings: StoreSettings;
  productCosts?: Record<string, ProductCostConfig>;
  packagingSummary?: PackagingCostSummary;
  pricingRows?: ProductPricingRow[];
  stockMovements?: StockMovement[];
}

const EMPTY_PRODUCT = {
  id: '',
  name: '',
  shortDescription: '',
  description: '',
  category: 'colares' as Exclude<CategorySlug, 'novidades' | 'ouro-18k'>,
  material: 'Prata 925' as MaterialLabel,
  price: '',
  promoPrice: '',
  stock: '5',
  weightGrams: '3',
  careNotes: '',
  images: [STUDIO_IMAGE_PATHS.necklaces] as string[],
  isNew: true,
  isBestSeller: false,
  isFeatured: true,
};

export function AdminPage({ adminToken, onAdminAuth, onStoreChanged }: AdminPageProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envOverride, setEnvOverride] = useState(false);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<AdminTab>('visao');
  const [data, setData] = useState<DashboardData | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Product editor
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [showProductForm, setShowProductForm] = useState(false);

  // Coupon form
  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<'percent' | 'fixed'>('percent');
  const [couponValue, setCouponValue] = useState('10');
  const [couponMin, setCouponMin] = useState('0');
  const [couponExpiry, setCouponExpiry] = useState('');

  // Banner form
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerSubtitle, setBannerSubtitle] = useState('');
  const [bannerCta, setBannerCta] = useState('Explorar coleção');
  const [bannerPath, setBannerPath] = useState('/catalogo');

  // Settings draft
  const [settingsDraft, setSettingsDraft] = useState<StoreSettings | null>(null);
  const [uploadingCategory, setUploadingCategory] = useState<string | null>(null);

  // Order tracking draft map & delivery filter
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});
  const [orderDeliveryFilter, setOrderDeliveryFilter] = useState<'all' | 'pickup' | 'shipping'>('all');

  const flash = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4500);
  };

  useEffect(() => {
    apiRequest<{ needsSetup: boolean; envOverride: boolean; authenticated: boolean }>(
      '/api/admin/status',
      {},
      adminToken,
    )
      .then((res) => {
        setNeedsSetup(res.needsSetup);
        setEnvOverride(res.envOverride);
        if (adminToken && !res.authenticated) {
          onAdminAuth(null);
        }
      })
      .catch(() => {})
      .finally(() => setStatusLoading(false));
  }, [adminToken, onAdminAuth]);

  const loadDashboard = useCallback(async () => {
    if (!adminToken) return;
    try {
      const res = await apiRequest<DashboardData>('/api/admin/dashboard', {}, adminToken);
      setData(res);
      setSettingsDraft({
        ...res.settings,
        categoryImages: { ...(res.settings.categoryImages || {}) },
      });
      const map: Record<string, string> = {};
      for (const o of res.orders) map[o.id] = o.trackingCode || '';
      setTrackingDrafts(map);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Sessão expirada.');
      onAdminAuth(null);
    }
  }, [adminToken, onAdminAuth]);

  useEffect(() => {
    if (adminToken) {
      loadDashboard();
    }
  }, [adminToken, loadDashboard]);

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ token: string }>('/api/admin/setup', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      setNeedsSetup(false);
      onAdminAuth(res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erro ao configurar administrador.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ token: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      onAdminAuth(res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Credenciais inválidas.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      await apiRequest('/api/auth/logout', { method: 'POST' }, adminToken).catch(() => {});
    }
    onAdminAuth(null);
    setData(null);
  };

  const handleUploadImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !adminToken) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiRequest<{ url: string }>(
          '/api/admin/upload',
          {
            method: 'POST',
            body: JSON.stringify({ dataUrl: String(reader.result) }),
          },
          adminToken,
        );
        setProductForm((prev) => ({ ...prev, images: [...prev.images, res.url].slice(0, 8) }));
        flash('ok', 'Imagem enviada com sucesso.');
      } catch (err) {
        flash('err', err instanceof Error ? err.message : 'Falha ao enviar imagem.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUploadCategoryImage = (slug: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !adminToken) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      flash('err', 'Envie apenas imagens PNG, JPG ou WebP.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      flash('err', 'A imagem deve ter no máximo 3 MB.');
      return;
    }
    setUploadingCategory(slug);
    const reader = new FileReader();
    reader.onerror = () => {
      setUploadingCategory(null);
      flash('err', 'Não foi possível ler o arquivo selecionado.');
    };
    reader.onload = async () => {
      try {
        const res = await apiRequest<{ url: string }>(
          '/api/admin/upload',
          {
            method: 'POST',
            body: JSON.stringify({ dataUrl: String(reader.result) }),
          },
          adminToken,
        );
        setSettingsDraft((prev) =>
          prev
            ? {
                ...prev,
                categoryImages: {
                  ...(prev.categoryImages || {}),
                  [slug]: res.url,
                },
              }
            : prev,
        );
        flash('ok', 'Imagem enviada! Clique em "Salvar imagens das categorias" para aplicar na loja.');
      } catch (err) {
        flash('err', err instanceof Error ? err.message : 'Falha ao enviar imagem.');
      } finally {
        setUploadingCategory(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    try {
      const payload = {
        name: productForm.name,
        shortDescription: productForm.shortDescription,
        description: productForm.description,
        category: productForm.category,
        material: productForm.material,
        price: Number(productForm.price),
        promoPrice: productForm.promoPrice ? Number(productForm.promoPrice) : null,
        stock: Number(productForm.stock) || 0,
        weightGrams: productForm.weightGrams ? Number(productForm.weightGrams) : null,
        careNotes: productForm.careNotes,
        images: productForm.images,
        isNew: productForm.isNew,
        isBestSeller: productForm.isBestSeller,
        isFeatured: productForm.isFeatured,
      };
      if (productForm.id) {
        await apiRequest(`/api/admin/products/${productForm.id}`, { method: 'PUT', body: JSON.stringify(payload) }, adminToken);
        flash('ok', 'Produto atualizado.');
      } else {
        await apiRequest('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) }, adminToken);
        flash('ok', 'Novo produto cadastrado.');
      }
      setShowProductForm(false);
      setProductForm(EMPTY_PRODUCT);
      await loadDashboard();
      onStoreChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao salvar produto.');
    }
  };

  const handleEditProduct = (p: Product) => {
    setProductForm({
      id: p.id,
      name: p.name,
      shortDescription: p.shortDescription,
      description: p.description,
      category: p.category,
      material: p.material,
      price: String(p.price),
      promoPrice: p.promoPrice ? String(p.promoPrice) : '',
      stock: String(p.stock),
      weightGrams: p.weightGrams ? String(p.weightGrams) : '',
      careNotes: p.careNotes || '',
      images: p.images.length > 0 ? p.images : [STUDIO_IMAGE_PATHS.necklaces],
      isNew: p.isNew,
      isBestSeller: p.isBestSeller,
      isFeatured: p.isFeatured,
    });
    setShowProductForm(true);
  };

  const handleDeleteProduct = async (id: string) => {
    if (!adminToken) return;
    try {
      await apiRequest(`/api/admin/products/${id}`, { method: 'DELETE' }, adminToken);
      flash('ok', 'Produto excluído.');
      await loadDashboard();
      onStoreChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao excluir.');
    }
  };

  const handleUpdateOrder = async (
    orderId: string,
    patch: { paymentStatus?: PaymentStatus; fulfillmentStatus?: FulfillmentStatus; trackingCode?: string },
  ) => {
    if (!adminToken) return;
    try {
      await apiRequest(`/api/admin/orders/${orderId}`, { method: 'PUT', body: JSON.stringify(patch) }, adminToken);
      flash('ok', 'Pedido atualizado.');
      await loadDashboard();
      onStoreChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao atualizar pedido.');
    }
  };

  const handleCreateCoupon = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    try {
      await apiRequest(
        '/api/admin/coupons',
        {
          method: 'POST',
          body: JSON.stringify({
            code: couponCode,
            type: couponType,
            value: Number(couponValue),
            minSubtotal: Number(couponMin) || 0,
            expiresAt: couponExpiry || null,
          }),
        },
        adminToken,
      );
      setCouponCode('');
      setCouponValue('10');
      setCouponMin('0');
      setCouponExpiry('');
      flash('ok', 'Cupom criado.');
      await loadDashboard();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao criar cupom.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken || !settingsDraft) return;
    try {
      await apiRequest(
        '/api/admin/settings',
        { method: 'PUT', body: JSON.stringify(settingsDraft) },
        adminToken,
      );
      flash('ok', 'Configurações salvas e aplicadas na loja.');
      await loadDashboard();
      onStoreChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    }
  };

  if (statusLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center text-sm text-[#68645D]">
        Verificando acesso administrativo...
      </div>
    );
  }

  if (!adminToken) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="border border-[#E5DFD5] bg-white p-8 space-y-6">
          <div className="text-center space-y-2">
            <Lock className="h-6 w-6 text-[#2A7E82] mx-auto" strokeWidth={1.6} />
            <h1 className="font-serif text-3xl font-medium text-[#242321]">
              {needsSetup ? 'Configurar painel admin' : 'Painel administrativo'}
            </h1>
            <p className="text-xs text-[#68645D] leading-relaxed">
              {needsSetup
                ? 'Primeiro acesso detectado. Defina o e-mail e a senha de administrador da Lunéa Joias para proteger sua loja.'
                : envOverride
                  ? 'Acesso protegido por variável de ambiente ADMIN_PASSCODE no servidor.'
                  : 'Entre com sua senha administrativa para gerenciar produtos, pedidos e configurações.'}
            </p>
          </div>

          <form onSubmit={needsSetup ? handleSetup : handleLogin} className="space-y-4">
            {needsSetup && (
              <div>
                <label className="block text-xs font-medium text-[#4F4B45] mb-1">
                  E-mail administrativo
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="seuemail@exemplo.com"
                  className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#4F4B45] mb-1">
                {needsSetup ? 'Crie uma senha forte (mínimo 8 caracteres)' : 'Senha administrativa'}
              </label>
              <input
                type="password"
                required
                minLength={needsSetup ? 8 : 1}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
              />
            </div>

            {authError && <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5">{authError}</p>}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full bg-[#2A7E82] py-3 text-sm font-medium text-white hover:bg-[#21666A] disabled:opacity-50"
            >
              {authLoading
                ? 'Validando...'
                : needsSetup
                  ? 'Definir senha e entrar'
                  : 'Acessar painel'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5DFD5] pb-5 mb-6">
        <div>
          <p className="text-xs font-medium tracking-[0.12em] text-[#A68B5B] mb-1">
            Administração · Lunéa Joias
          </p>
          <h1 className="font-serif text-4xl font-medium text-[#242321]">Painel da loja</h1>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 border border-[#E5DFD5] bg-white px-4 py-2 text-xs font-medium text-[#68645D] hover:text-[#242321]"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sair do admin
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-6">
        {[
          { id: 'visao', label: 'Visão geral', icon: LayoutDashboard },
          { id: 'produtos', label: `Produtos (${data?.products.length || 0})`, icon: ShoppingBag },
          { id: 'pedidos', label: `Pedidos (${data?.orders.length || 0})`, icon: Package },
          { id: 'financeiro', label: 'Financeiro', icon: TrendingUp },
          { id: 'precificacao', label: 'Precificação', icon: Calculator },
          { id: 'cupons', label: 'Cupons', icon: Tag },
          { id: 'conteudo', label: 'Conteúdo & banners', icon: Sparkles },
          { id: 'avaliacoes', label: 'Avaliações', icon: MessageSquare },
          { id: 'config', label: 'Configurações & custo zero', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as AdminTab)}
              className={`inline-flex items-center gap-1.5 border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'border-[#2A7E82] bg-[#2A7E82] text-white'
                  : 'border-[#E5DFD5] bg-white text-[#242321] hover:border-[#2A7E82]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`mb-5 border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-[#2A7E82]/30 bg-[#EAF3F3] text-[#21666A]'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {!data ? (
        <p className="text-sm text-[#68645D] py-12">Carregando dados da loja...</p>
      ) : (
        <>
          {/* ---------------- VISÃO GERAL ---------------- */}
          {tab === 'visao' && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="border border-[#E5DFD5] bg-white p-5">
                  <p className="text-xs text-[#68645D]">Faturamento confirmado</p>
                  <p className="mt-1 font-serif text-3xl font-medium text-[#242321] tabular-nums">
                    {formatBRL(data.stats.confirmedRevenue)}
                  </p>
                  <p className="mt-1 text-[11px] text-[#21666A] tabular-nums">
                    {data.stats.paidOrders} pedidos pagos
                  </p>
                </div>
                <div className="border border-[#E5DFD5] bg-white p-5">
                  <p className="text-xs text-[#68645D]">Aguardando pagamento</p>
                  <p className="mt-1 font-serif text-3xl font-medium text-[#242321] tabular-nums">
                    {formatBRL(data.stats.pendingRevenue)}
                  </p>
                  <p className="mt-1 text-[11px] text-[#A68B5B] tabular-nums">
                    {data.stats.awaitingPaymentOrders} pedidos pendentes
                  </p>
                </div>
                <div className="border border-[#E5DFD5] bg-white p-5">
                  <p className="text-xs text-[#68645D]">Total de pedidos</p>
                  <p className="mt-1 font-serif text-3xl font-medium text-[#242321] tabular-nums">
                    {data.stats.totalOrders}
                  </p>
                  <p className="mt-1 text-[11px] text-[#68645D] tabular-nums">
                    {data.stats.pickupOrders} para retirada · {data.stats.totalCustomers} clientes
                  </p>
                </div>
                <div className="border border-[#E5DFD5] bg-white p-5">
                  <p className="text-xs text-[#68645D]">Newsletter (LGPD)</p>
                  <p className="mt-1 font-serif text-3xl font-medium text-[#242321] tabular-nums">
                    {data.stats.totalNewsletter}
                  </p>
                  <p className="mt-1 text-[11px] text-[#68645D] tabular-nums">
                    {data.stats.pendingReviews} avaliações aguardando aprovação
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="border border-[#E5DFD5] bg-white p-6 space-y-4">
                  <h2 className="font-serif text-2xl font-medium text-[#242321]">
                    Configurações da loja
                  </h2>
                  <ul className="space-y-2.5 text-xs">
                    {[
                      { label: 'Chave PIX (QR Code automático)', ok: data.stats.integrations.pixConfigured },
                      { label: 'Retirada no local (endereço e horários)', ok: data.stats.integrations.pickupConfigured },
                      { label: 'Cálculo de frete (Melhor Envio)', ok: data.stats.integrations.shippingConfigured },
                      { label: 'Atendimento WhatsApp', ok: data.stats.integrations.whatsappConfigured },
                      { label: 'Google Analytics', ok: data.stats.integrations.analyticsConfigured },
                    ].map((row) => (
                      <li key={row.label} className="flex items-center justify-between border-b border-[#E5DFD5]/60 pb-2">
                        <span className="text-[#4F4B45]">{row.label}</span>
                        <span className={row.ok ? 'font-medium text-[#21666A]' : 'text-[#A68B5B]'}>
                          {row.ok ? 'Configurado' : 'Pendente'}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => setTab('config')}
                    className="text-xs font-medium text-[#2A7E82] underline underline-offset-2"
                  >
                    Abrir configurações e guia de custo zero
                  </button>
                </div>

                <div className="border border-[#E5DFD5] bg-white p-6 space-y-4">
                  <h2 className="font-serif text-2xl font-medium text-[#242321]">
                    Mais vendidos & estoque baixo
                  </h2>
                  <ul className="divide-y divide-[#E5DFD5] text-xs">
                    {data.stats.topSellingProducts.map((p) => (
                      <li key={p.id} className="flex items-center justify-between py-2">
                        <span className="font-medium text-[#242321]">{p.name}</span>
                        <span className="text-[#68645D] tabular-nums">
                          {p.salesCount} vendas · estoque: {p.stock}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {data.stats.lowStockProducts.length > 0 && (
                    <p className="text-[11px] text-[#A68B5B]">
                      Atenção: {data.stats.lowStockProducts.length} peça(s) com 3 ou menos unidades em estoque.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ---------------- PRODUTOS ---------------- */}
          {tab === 'produtos' && adminToken && (
            <ProductsManager
              adminToken={adminToken}
              products={data.products}
              productCosts={data.productCosts || {}}
              packagingSummary={data.packagingSummary || null}
              pricingRows={data.pricingRows || []}
              stockMovements={data.stockMovements || []}
              onRefresh={loadDashboard}
              onStoreChanged={onStoreChanged}
              flash={flash}
            />
          )}

          {/* ---------------- PEDIDOS ---------------- */}
          {tab === 'pedidos' && (() => {
            const pickupCount = data.orders.filter((o) => (o.deliveryMethod || 'shipping') === 'pickup').length;
            const shippingCount = data.orders.length - pickupCount;
            const filteredOrders = data.orders.filter((o) => {
              const isPickup = (o.deliveryMethod || 'shipping') === 'pickup';
              if (orderDeliveryFilter === 'pickup') return isPickup;
              if (orderDeliveryFilter === 'shipping') return !isPickup;
              return true;
            });

            return (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'all', label: `Todos (${data.orders.length})` },
                    { id: 'pickup', label: `Retirada no local (${pickupCount})` },
                    { id: 'shipping', label: `Correios / transportadora (${shippingCount})` },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOrderDeliveryFilter(opt.id as 'all' | 'pickup' | 'shipping')}
                      className={`border px-3 py-1.5 text-xs font-medium transition-colors ${
                        orderDeliveryFilter === opt.id
                          ? 'border-[#2A7E82] bg-[#EAF3F3] text-[#21666A]'
                          : 'border-[#E5DFD5] bg-white text-[#68645D] hover:text-[#242321]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {filteredOrders.length === 0 ? (
                  <div className="border border-[#E5DFD5] bg-white p-10 text-center text-sm text-[#68645D]">
                    {data.orders.length === 0
                      ? 'Nenhum pedido recebido ainda. Assim que uma compra for finalizada no site, ela aparecerá aqui.'
                      : 'Nenhum pedido encontrado para esta modalidade de entrega.'}
                  </div>
                ) : (
                  filteredOrders.map((order) => {
                    const isPickup = (order.deliveryMethod || 'shipping') === 'pickup';
                    return (
                      <div key={order.id} className="border border-[#E5DFD5] bg-white p-6 space-y-4 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5DFD5] pb-3">
                          <div>
                            <p className="font-serif text-2xl font-medium text-[#242321] tabular-nums">{order.code}</p>
                            <p className="text-[#68645D]">
                              {new Date(order.createdAt).toLocaleString('pt-BR')} · txid: {order.txid}
                            </p>
                            <p className={`mt-1 font-medium ${isPickup ? 'text-[#21666A]' : 'text-[#4F4B45]'}`}>
                              Modalidade: {ORDER_DELIVERY_LABELS[isPickup ? 'pickup' : 'shipping']}
                            </p>
                          </div>
                          <div className="text-right tabular-nums">
                            <p className="text-lg font-medium text-[#242321]">{formatBRL(order.total)}</p>
                            <p className="text-[#68645D]">
                              {ORDER_PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod} · {ORDER_PAYMENT_LABELS[order.paymentStatus]}
                            </p>
                            <p className="text-[#4F4B45] mt-0.5">
                              Status: {ORDER_FULFILLMENT_LABELS[order.fulfillmentStatus] || order.fulfillmentStatus}
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <p className="font-medium text-[#242321] mb-1">Comprador</p>
                            <p>{order.customerName}</p>
                            <p className="text-[#68645D]">{order.customerEmail} · {order.customerPhone}</p>
                            {order.customerCpf && <p className="text-[#68645D]">CPF: {order.customerCpf}</p>}
                            {isPickup ? (
                              <div className="mt-2 bg-[#FAF8F4] border border-[#E5DFD5] p-2.5 text-[#4F4B45] space-y-0.5">
                                <p className="font-medium text-[#242321]">Retirada no local · Frete R$ 0,00</p>
                                <p>
                                  Endereço: {order.pickupSnapshot?.address || 'Não cadastrado no momento do pedido'}
                                </p>
                                <p>
                                  Horários: {order.pickupSnapshot?.hours || 'A combinar com o cliente'}
                                </p>
                              </div>
                            ) : (
                              <p className="mt-1 text-[#68645D]">
                                {order.address.street}, {order.address.number} {order.address.complement} · {order.address.neighborhood} — {order.address.city}/{order.address.state} · CEP {formatCep(order.address.cep)}
                              </p>
                            )}
                          </div>
                          <div>
                            <p className="font-medium text-[#242321] mb-1">Itens</p>
                            <ul className="space-y-1 text-[#4F4B45]">
                              {order.items.map((item) => (
                                <li key={`${item.productId}::${item.variationId || ''}`}>
                                  {item.quantity}x {item.name}
                                  {item.variationLabel ? ` — ${item.variationLabel}` : ''}
                                  {(item.variationSku || item.sku) && (
                                    <span className="ml-1.5 font-mono text-[10px] text-[#21666A]">
                                      [{item.variationSku || item.sku}]
                                    </span>
                                  )}{' '}
                                  ({formatBRL(item.lineTotal)})
                                </li>
                              ))}
                            </ul>
                            {order.notes && <p className="mt-2 italic text-[#68645D]">Obs: {order.notes}</p>}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 border-t border-[#E5DFD5] pt-4">
                          {order.paymentStatus === 'awaiting_payment' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateOrder(order.id, { paymentStatus: 'paid', fulfillmentStatus: order.fulfillmentStatus === 'pending' ? 'preparing' : order.fulfillmentStatus })}
                              className="inline-flex items-center gap-1.5 bg-[#2A7E82] px-4 py-2 text-xs font-medium text-white hover:bg-[#21666A]"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {order.paymentMethod === 'cash' ? 'Confirmar dinheiro recebido' : 'Confirmar pagamento'}
                            </button>
                          )}

                          {isPickup && order.fulfillmentStatus !== 'ready_for_pickup' && order.fulfillmentStatus !== 'picked_up' && order.fulfillmentStatus !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateOrder(order.id, { fulfillmentStatus: 'ready_for_pickup' })}
                              className="border border-[#2A7E82] bg-[#EAF3F3] px-3 py-2 text-xs font-medium text-[#21666A] hover:bg-[#2A7E82] hover:text-white transition-colors"
                            >
                              Marcar aguardando retirada
                            </button>
                          )}

                          {isPickup && order.fulfillmentStatus === 'ready_for_pickup' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateOrder(order.id, { fulfillmentStatus: 'picked_up' })}
                              className="border border-[#2A7E82] bg-[#EAF3F3] px-3 py-2 text-xs font-medium text-[#21666A] hover:bg-[#2A7E82] hover:text-white transition-colors"
                            >
                              Marcar pedido retirado
                            </button>
                          )}

                          <select
                            value={order.fulfillmentStatus}
                            onChange={(e) => handleUpdateOrder(order.id, { fulfillmentStatus: e.target.value as FulfillmentStatus })}
                            className="border border-[#E5DFD5] bg-white px-3 py-2 text-xs"
                          >
                            {Object.entries(ORDER_FULFILLMENT_LABELS).map(([k, v]) => (
                              <option key={k} value={k}>{v}</option>
                            ))}
                          </select>

                          {!isPickup && (
                            <div className="flex items-center gap-2">
                              <input
                                value={trackingDrafts[order.id] ?? ''}
                                onChange={(e) => setTrackingDrafts({ ...trackingDrafts, [order.id]: e.target.value })}
                                placeholder="Código de rastreamento"
                                className="border border-[#E5DFD5] px-3 py-2 text-xs font-mono"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateOrder(order.id, {
                                    trackingCode: trackingDrafts[order.id] || '',
                                    fulfillmentStatus: trackingDrafts[order.id] ? 'shipped' : order.fulfillmentStatus,
                                  })
                                }
                                className="border border-[#E5DFD5] bg-[#F3EFE8] px-3 py-2 text-xs font-medium hover:border-[#2A7E82]"
                              >
                                Salvar rastreio
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })()}

          {/* ---------------- CUPONS ---------------- */}
          {tab === 'cupons' && (
            <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6">
              <form onSubmit={handleCreateCoupon} className="border border-[#E5DFD5] bg-white p-6 space-y-3 self-start">
                <h2 className="font-serif text-2xl font-medium text-[#242321]">Criar cupom</h2>
                <input required placeholder="Código (ex: LUA15)" value={couponCode} onChange={(e) => setCouponCode(e.target.value.toUpperCase())} className="w-full border border-[#E5DFD5] px-3 py-2 text-xs uppercase" />
                <select value={couponType} onChange={(e) => setCouponType(e.target.value as 'percent' | 'fixed')} className="w-full border border-[#E5DFD5] bg-white px-3 py-2 text-xs">
                  <option value="percent">Percentual (%)</option>
                  <option value="fixed">Valor fixo (R$)</option>
                </select>
                <input required type="number" step="0.01" min="0.01" placeholder="Valor do desconto" value={couponValue} onChange={(e) => setCouponValue(e.target.value)} className="w-full border border-[#E5DFD5] px-3 py-2 text-xs tabular-nums" />
                <input type="number" step="0.01" min="0" placeholder="Pedido mínimo (R$)" value={couponMin} onChange={(e) => setCouponMin(e.target.value)} className="w-full border border-[#E5DFD5] px-3 py-2 text-xs tabular-nums" />
                <input type="date" value={couponExpiry} onChange={(e) => setCouponExpiry(e.target.value)} className="w-full border border-[#E5DFD5] px-3 py-2 text-xs" />
                <button type="submit" className="w-full bg-[#2A7E82] py-2.5 text-xs font-medium text-white hover:bg-[#21666A]">
                  Cadastrar cupom
                </button>
              </form>

              <div className="border border-[#E5DFD5] bg-white divide-y divide-[#E5DFD5] self-start">
                {data.coupons.map((c) => (
                  <div key={c.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="font-mono font-medium text-sm text-[#242321]">{c.code}</p>
                      <p className="text-[#68645D]">
                        {c.type === 'percent' ? `${c.value}% off` : `${formatBRL(c.value)} off`} · mín. {formatBRL(c.minSubtotal)} · {c.usageCount} usos
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/coupons/${c.id}`, { method: 'PUT', body: JSON.stringify({ active: !c.active }) }, adminToken);
                          await loadDashboard();
                        }}
                        className={`px-2.5 py-1 border text-[11px] ${c.active ? 'border-[#2A7E82] text-[#21666A]' : 'border-[#E5DFD5] text-[#68645D]'}`}
                      >
                        {c.active ? 'Ativo' : 'Pausado'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/coupons/${c.id}`, { method: 'DELETE' }, adminToken);
                          await loadDashboard();
                        }}
                        aria-label="Excluir cupom"
                        className="text-[#68645D] hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ---------------- CONTEÚDO & BANNERS ---------------- */}
          {tab === 'conteudo' && settingsDraft && (
            <div className="space-y-8">
              <form onSubmit={handleSaveSettings} className="border border-[#E5DFD5] bg-white p-6 space-y-4">
                <h2 className="font-serif text-2xl font-medium text-[#242321]">Textos da página inicial</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Frase principal (Hero)</label>
                    <input value={settingsDraft.heroTitle} onChange={(e) => setSettingsDraft({ ...settingsDraft, heroTitle: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Subtítulo do Hero</label>
                    <input value={settingsDraft.heroSubtitle} onChange={(e) => setSettingsDraft({ ...settingsDraft, heroSubtitle: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Botão do Hero</label>
                    <input value={settingsDraft.heroCta} onChange={(e) => setSettingsDraft({ ...settingsDraft, heroCta: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Título institucional</label>
                    <input value={settingsDraft.aboutTitle} onChange={(e) => setSettingsDraft({ ...settingsDraft, aboutTitle: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Texto institucional</label>
                    <textarea rows={3} value={settingsDraft.aboutBody} onChange={(e) => setSettingsDraft({ ...settingsDraft, aboutBody: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Mensagens da barra superior (uma por linha)</label>
                    <textarea
                      rows={3}
                      value={settingsDraft.announcementMessages.join('\n')}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          announcementMessages: e.target.value.split('\n').map((l) => l.trim()).filter(Boolean),
                        })
                      }
                      className="w-full border border-[#E5DFD5] px-3 py-2 text-xs"
                    />
                  </div>
                </div>
                <button type="submit" className="bg-[#2A7E82] px-6 py-2.5 text-xs font-medium text-white hover:bg-[#21666A]">
                  Salvar textos
                </button>
              </form>

              <form onSubmit={handleSaveSettings} className="border border-[#E5DFD5] bg-white p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                  <div>
                    <h2 className="font-serif text-2xl font-medium text-[#242321]">
                      Imagens das categorias na página inicial
                    </h2>
                    <p className="text-xs text-[#68645D] mt-1">
                      Envie uma foto do seu dispositivo (PNG, JPG ou WebP até 3 MB) ou cole o link de uma imagem para cada coleção.
                    </p>
                  </div>
                  <button
                    type="submit"
                    className="bg-[#2A7E82] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#21666A] shrink-0 self-start sm:self-auto"
                  >
                    Salvar imagens das categorias
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {CATEGORIES.map((cat) => {
                    const customUrl = settingsDraft.categoryImages?.[cat.slug] || '';
                    const previewUrl = customUrl || cat.image;
                    const isUploading = uploadingCategory === cat.slug;
                    return (
                      <div
                        key={cat.slug}
                        className="border border-[#E5DFD5] bg-[#FAF8F4] p-3.5 flex gap-3.5 items-start"
                      >
                        <div className="w-24 aspect-[4/3] shrink-0 overflow-hidden border border-[#E5DFD5] bg-[#F3EFE8] flex items-center justify-center">
                          {previewUrl ? (
                            <SafeImage
                              src={previewUrl}
                              alt={cat.name}
                              fallbackTitle={cat.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex flex-col items-center justify-center gap-1 p-2 text-center bg-gradient-to-br from-[#F3EFE8] via-[#FAF8F4] to-[#EAF3F3] h-full w-full">
                              <MoonStarMark className="h-4 w-4 text-[#2A7E82]" />
                              <span className="text-[10px] text-[#68645D]">Padrão</span>
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-sm font-medium text-[#242321] truncate">{cat.name}</h3>
                              <p className="text-[11px] text-[#68645D] truncate">{cat.subtitle}</p>
                            </div>
                            <span
                              className={`text-[10px] font-medium shrink-0 ${
                                customUrl ? 'text-[#21666A]' : 'text-[#68645D]'
                              }`}
                            >
                              {customUrl ? 'Personalizada' : 'Padrão'}
                            </span>
                          </div>

                          <input
                            type="text"
                            value={customUrl}
                            placeholder="Cole um link https://... ou envie uma foto"
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setSettingsDraft((prev) => {
                                if (!prev) return prev;
                                const nextMap = { ...(prev.categoryImages || {}) };
                                if (nextVal) {
                                  nextMap[cat.slug] = nextVal;
                                } else {
                                  delete nextMap[cat.slug];
                                }
                                return { ...prev, categoryImages: nextMap };
                              });
                            }}
                            className="w-full border border-[#E5DFD5] bg-white px-2.5 py-1.5 text-[11px] text-[#242321] focus:border-[#2A7E82] focus:outline-none"
                          />

                          <div className="flex flex-wrap items-center gap-2">
                            <label
                              className={`inline-flex items-center gap-1.5 border border-[#2A7E82] px-2.5 py-1 text-[11px] font-medium text-[#2A7E82] bg-white hover:bg-[#EAF3F3] transition-colors ${
                                isUploading ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                              }`}
                            >
                              <Upload className="h-3 w-3" strokeWidth={1.7} />
                              {isUploading ? 'Enviando...' : 'Enviar foto'}
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="hidden"
                                disabled={isUploading}
                                onChange={(e) => handleUploadCategoryImage(cat.slug, e)}
                              />
                            </label>

                            {customUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSettingsDraft((prev) => {
                                    if (!prev) return prev;
                                    const nextMap = { ...(prev.categoryImages || {}) };
                                    delete nextMap[cat.slug];
                                    return { ...prev, categoryImages: nextMap };
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[#68645D] hover:text-[#242321]"
                              >
                                <RotateCcw className="h-3 w-3" strokeWidth={1.7} />
                                Restaurar padrão
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-1 flex justify-end">
                  <button
                    type="submit"
                    className="bg-[#2A7E82] px-6 py-2.5 text-xs font-medium text-white hover:bg-[#21666A]"
                  >
                    Salvar imagens das categorias
                  </button>
                </div>
              </form>

              <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiRequest(
                      '/api/admin/banners',
                      {
                        method: 'POST',
                        body: JSON.stringify({
                          title: bannerTitle,
                          subtitle: bannerSubtitle,
                          ctaLabel: bannerCta,
                          targetPath: bannerPath,
                        }),
                      },
                      adminToken,
                    );
                    setBannerTitle('');
                    setBannerSubtitle('');
                    flash('ok', 'Banner promocional criado.');
                    await loadDashboard();
                    onStoreChanged();
                  }}
                  className="border border-[#E5DFD5] bg-white p-6 space-y-3"
                >
                  <h3 className="font-serif text-2xl text-[#242321]">Novo banner</h3>
                  <input required placeholder="Título do banner" value={bannerTitle} onChange={(e) => setBannerTitle(e.target.value)} className="w-full border border-[#E5DFD5] px-3 py-2 text-xs" />
                  <textarea rows={2} placeholder="Subtítulo" value={bannerSubtitle} onChange={(e) => setBannerSubtitle(e.target.value)} className="w-full border border-[#E5DFD5] px-3 py-2 text-xs" />
                  <input placeholder="Texto do botão" value={bannerCta} onChange={(e) => setBannerCta(e.target.value)} className="w-full border border-[#E5DFD5] px-3 py-2 text-xs" />
                  <input placeholder="Destino (ex: /catalogo)" value={bannerPath} onChange={(e) => setBannerPath(e.target.value)} className="w-full border border-[#E5DFD5] px-3 py-2 text-xs" />
                  <button type="submit" className="w-full bg-[#242321] py-2.5 text-xs font-medium text-white hover:bg-[#2A7E82]">
                    Adicionar banner
                  </button>
                </form>

                <div className="border border-[#E5DFD5] bg-white divide-y divide-[#E5DFD5] self-start">
                  {data.banners.map((b) => (
                    <div key={b.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                      <div>
                        <p className="font-medium text-sm text-[#242321]">{b.title}</p>
                        <p className="text-[#68645D]">{b.subtitle}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/banners/${b.id}`, { method: 'DELETE' }, adminToken);
                          await loadDashboard();
                          onStoreChanged();
                        }}
                        className="text-[#68645D] hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ---------------- AVALIAÇÕES & NEWSLETTER ---------------- */}
          {tab === 'avaliacoes' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="border border-[#E5DFD5] bg-white divide-y divide-[#E5DFD5]">
                <div className="p-4 bg-[#F3EFE8] text-xs font-medium">Avaliações de clientes</div>
                {data.reviews.map((rev) => (
                  <div key={rev.id} className="p-4 space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium text-[#242321]">{rev.authorName} · {rev.rating}/5</span>
                      <span className={rev.approved ? 'text-[#21666A]' : 'text-[#A68B5B]'}>
                        {rev.approved ? 'Publicada' : 'Aguardando aprovação'}
                      </span>
                    </div>
                    <p className="text-[#4F4B45]">{rev.comment}</p>
                    <div className="flex gap-3 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/reviews/${rev.id}`, { method: 'PUT', body: JSON.stringify({ approved: !rev.approved }) }, adminToken);
                          await loadDashboard();
                          onStoreChanged();
                        }}
                        className="text-[#2A7E82] underline"
                      >
                        {rev.approved ? 'Ocultar' : 'Aprovar'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/reviews/${rev.id}`, { method: 'DELETE' }, adminToken);
                          await loadDashboard();
                          onStoreChanged();
                        }}
                        className="text-red-700 underline"
                      >
                        Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border border-[#E5DFD5] bg-white divide-y divide-[#E5DFD5] self-start">
                <div className="p-4 bg-[#F3EFE8] text-xs font-medium">
                  Cadastros de newsletter ({data.newsletter.length})
                </div>
                {data.newsletter.length === 0 ? (
                  <p className="p-4 text-xs text-[#68645D]">Nenhum cadastro ainda.</p>
                ) : (
                  data.newsletter.map((sub) => (
                    <div key={sub.id} className="p-3.5 text-xs flex justify-between">
                      <span>{sub.name ? `${sub.name} — ` : ''}{sub.email}</span>
                      <span className="text-[#68645D]">{new Date(sub.consentAt).toLocaleDateString('pt-BR')}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ---------------- CONFIGURAÇÕES & CUSTO ZERO ---------------- */}
          {tab === 'config' && settingsDraft && (
            <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6">
              <form onSubmit={handleSaveSettings} className="border border-[#E5DFD5] bg-white p-6 space-y-5">
                <h2 className="font-serif text-2xl font-medium text-[#242321]">
                  Pagamentos, contato & integrações
                </h2>

                <div className="space-y-3 border-b border-[#E5DFD5] pb-5">
                  <h3 className="text-xs font-medium tracking-wide text-[#A68B5B]">PIX Direto (0% comissão)</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={settingsDraft.pixKeyType}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, pixKeyType: e.target.value as PixKeyType })}
                      className="border border-[#E5DFD5] bg-white px-3 py-2 text-xs"
                    >
                      <option value="random">Chave aleatória</option>
                      <option value="email">E-mail</option>
                      <option value="phone">Telefone</option>
                      <option value="cpf">CPF</option>
                      <option value="cnpj">CNPJ</option>
                    </select>
                    <input
                      value={settingsDraft.pixKey}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, pixKey: e.target.value })}
                      placeholder="Sua chave PIX"
                      className="border border-[#E5DFD5] px-3 py-2 text-xs"
                    />
                    <input
                      value={settingsDraft.pixMerchantName}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, pixMerchantName: e.target.value })}
                      placeholder="Nome do recebedor"
                      className="border border-[#E5DFD5] px-3 py-2 text-xs"
                    />
                    <input
                      value={settingsDraft.pixMerchantCity}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, pixMerchantCity: e.target.value })}
                      placeholder="Cidade do recebedor (sem acentos)"
                      className="border border-[#E5DFD5] px-3 py-2 text-xs"
                    />
                  </div>
                  <p className="text-[11px] text-[#68645D]">
                    Ao preencher sua chave PIX, o checkout gera automaticamente um QR Code e código Copia e Cola oficial (padrão Banco Central) com valor exato e identificador do pedido, sem intermediários.
                  </p>
                </div>

                <div className="space-y-3 border-b border-[#E5DFD5] pb-5">
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsDraft.creditCardEnabled}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, creditCardEnabled: e.target.checked })}
                      className="accent-[#2A7E82]"
                    />
                    Exibir opção de cartão de crédito no checkout
                  </label>
                  <textarea
                    rows={2}
                    value={settingsDraft.creditCardInstructions}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, creditCardInstructions: e.target.value })}
                    className="w-full border border-[#E5DFD5] px-3 py-2 text-xs"
                  />
                </div>

                <div className="space-y-3 border-b border-[#E5DFD5] pb-5">
                  <h3 className="text-xs font-medium tracking-wide text-[#A68B5B]">Retirada no local</h3>
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsDraft.pickupEnabled}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, pickupEnabled: e.target.checked })}
                      className="accent-[#2A7E82]"
                    />
                    Ativar modalidade &ldquo;Retirar no local&rdquo; no checkout (habilita pagamento em dinheiro)
                  </label>
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">Endereço de retirada</label>
                      <input
                        value={settingsDraft.pickupAddress}
                        onChange={(e) => setSettingsDraft({ ...settingsDraft, pickupAddress: e.target.value })}
                        placeholder="Informe o endereço completo da loja ou ponto de retirada"
                        className="w-full border border-[#E5DFD5] px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Dias e horários disponíveis para retirada</label>
                      <input
                        value={settingsDraft.pickupHours}
                        onChange={(e) => setSettingsDraft({ ...settingsDraft, pickupHours: e.target.value })}
                        placeholder="Ex: Segunda a sexta, das 9h às 18h"
                        className="w-full border border-[#E5DFD5] px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Orientações adicionais (opcional)</label>
                      <textarea
                        rows={2}
                        value={settingsDraft.pickupInstructions}
                        onChange={(e) => setSettingsDraft({ ...settingsDraft, pickupInstructions: e.target.value })}
                        placeholder="Ex: apresentar código do pedido ou combinar antes pelo WhatsApp"
                        className="w-full border border-[#E5DFD5] px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-[#68645D]">
                    Essas informações só aparecem no checkout após você preenchê-las aqui. Nenhum endereço ou horário fictício é exibido.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">WhatsApp (somente números com DDD)</label>
                    <input value={settingsDraft.whatsappNumber} onChange={(e) => setSettingsDraft({ ...settingsDraft, whatsappNumber: e.target.value })} placeholder="5511999999999" className="w-full border border-[#E5DFD5] px-3 py-2 text-xs tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Instagram (sem @)</label>
                    <input value={settingsDraft.instagramHandle} onChange={(e) => setSettingsDraft({ ...settingsDraft, instagramHandle: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">E-mail de contato</label>
                    <input type="email" value={settingsDraft.contactEmail} onChange={(e) => setSettingsDraft({ ...settingsDraft, contactEmail: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">CEP de origem (envios)</label>
                    <input value={settingsDraft.shippingOriginCep} onChange={(e) => setSettingsDraft({ ...settingsDraft, shippingOriginCep: e.target.value })} maxLength={9} placeholder="01001000" className="w-full border border-[#E5DFD5] px-3 py-2 text-xs tabular-nums" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Google Analytics (opcional, ex: G-XXXXXXXXXX)</label>
                    <input value={settingsDraft.gaMeasurementId} onChange={(e) => setSettingsDraft({ ...settingsDraft, gaMeasurementId: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 text-xs font-mono" />
                  </div>
                </div>

                <button type="submit" className="bg-[#2A7E82] px-6 py-2.5 text-xs font-medium text-white hover:bg-[#21666A]">
                  Salvar configurações
                </button>
              </form>

              {/* Zero-Cost Breakdown Guide */}
              <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-6 space-y-4 text-xs leading-relaxed text-[#4F4B45] self-start">
                <h2 className="font-serif text-2xl font-medium text-[#242321]">
                  Transparência de custos
                </h2>
                <p>
                  A <strong>Lunéa Joias</strong> foi estruturada para operar sem mensalidade de plataforma e sem comissão obrigatória sobre suas vendas:
                </p>
                <div className="space-y-3">
                  <div>
                    <p className="font-medium text-[#242321]">1. Plataforma da loja: R$ 0</p>
                    <p>Código próprio sem aluguel mensal nem taxa percentual por pedido.</p>
                  </div>
                  <div>
                    <p className="font-medium text-[#242321]">2. Pagamento PIX direto: R$ 0</p>
                    <p>O QR Code EMV oficial envia o valor direto para sua conta bancária (tarifas de PIX PF/PJ dependem exclusivamente do seu banco). A confirmação é feita manualmente no painel.</p>
                  </div>
                  <div>
                    <p className="font-medium text-[#242321]">3. Cartão de crédito (opcional)</p>
                    <p>Caso opte por usar maquininha/link externo (ex: InfinitePay, Mercado Pago, SumUp), as taxas da operadora podem ser repassadas ao comprador de forma transparente conforme regras vigentes.</p>
                  </div>
                  <div>
                    <p className="font-medium text-[#242321]">4. Frete & transportadora (Melhor Envio / Correios)</p>
                    <p>A conta no Melhor Envio é gratuita; você paga apenas a etiqueta do envio gerado. Configure a variável <code className="font-mono">MELHOR_ENVIO_TOKEN</code> e o CEP de origem no servidor para ativar o cálculo automático.</p>
                  </div>
                  <div>
                    <p className="font-medium text-[#242321]">5. Domínio & hospedagem</p>
                    <p>Hospedagem inicial em planos gratuitos (com limites de uso e suspensão por inatividade dependendo do provedor). Caso queira domínio próprio (.com.br), há taxa anual aproximada de R$ 40 no Registro.br.</p>
                  </div>
                  <div>
                    <p className="font-medium text-[#242321]">6. Banco de dados PostgreSQL</p>
                    <p>Todos os produtos, variações, movimentações de estoque, pedidos e configurações são persistidos automaticamente no PostgreSQL configurado pela variável <code className="font-mono">DATABASE_URL</code> (com criação automática das tabelas ao iniciar o servidor).</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- FINANCEIRO ---------------- */}
          {tab === 'financeiro' && adminToken && (
            <FinanceModule adminToken={adminToken} />
          )}

          {/* ---------------- PRECIFICAÇÃO ---------------- */}
          {tab === 'precificacao' && adminToken && (
            <PricingModule
              adminToken={adminToken}
              onStoreChanged={() => {
                void loadDashboard();
                onStoreChanged();
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import type { Banner, CartItem, CustomerProfile, Product, Review } from './types';
import { apiRequest, type PublicSettings } from './lib/storefront';
import { Layout } from './components/Layout';
import { HomePage } from './components/HomePage';
import { CatalogPage } from './components/CatalogPage';
import { ProductDetailPage } from './components/ProductDetailPage';
import { CartContent, CartDrawer } from './components/CartDrawer';
import { CheckoutPage } from './components/CheckoutPage';
import { AccountPage } from './components/AccountPage';
import { InstitutionalPage } from './components/InstitutionalPage';
import { AdminPage } from './components/AdminPage';
import { QuickViewModal } from './components/QuickViewModal';

const CART_STORAGE_KEY = 'lunea_cart_v1';
const FAVORITES_STORAGE_KEY = 'lunea_favorites_v1';

const DEFAULT_SETTINGS: PublicSettings = {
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
  creditCardEnabled: false,
  creditCardInstructions: '',
  gaMeasurementId: '',
  pixConfigured: false,
  shippingConfigured: false,
  pickupEnabled: true,
  pickupAddress: '',
  pickupHours: '',
  pickupInstructions: '',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [route, setRoute] = useState<string>(() => window.location.pathname + window.location.search);
  const [settings, setSettings] = useState<PublicSettings>(DEFAULT_SETTINGS);
  const [products, setProducts] = useState<Product[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);

  const [cartItems, setCartItems] = useState<CartItem[]>(() => readStorage<CartItem[]>(CART_STORAGE_KEY, []));
  const [favorites, setFavorites] = useState<string[]>(() => readStorage<string[]>(FAVORITES_STORAGE_KEY, []));
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [toast, setToast] = useState<string>('');

  // Keep auth tokens strictly in React memory (never persisted in localStorage)
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(''), 2800);
  }, []);

  const fetchBootstrap = useCallback(async () => {
    try {
      const data = await apiRequest<{
        settings: PublicSettings;
        products: Product[];
        banners: Banner[];
        reviews: Review[];
      }>('/api/bootstrap');
      setSettings(data.settings);
      setProducts(data.products);
      setBanners(data.banners);
      setReviews(data.reviews);
    } catch {
      // keep defaults
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBootstrap();
  }, [fetchBootstrap]);

  // Persist cart and favorites across refreshes
  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // ignore quota errors
    }
  }, [cartItems]);

  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // ignore
    }
  }, [favorites]);

  // Optional Google Analytics injection only when configured
  useEffect(() => {
    const gaId = settings.gaMeasurementId?.trim();
    if (!gaId || !/^G-[A-Z0-9]+$/.test(gaId)) return;
    if (document.getElementById('lunea-ga-script')) return;
    const script = document.createElement('script');
    script.id = 'lunea-ga-script';
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
    document.head.appendChild(script);
    const inline = document.createElement('script');
    inline.text = `window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${gaId}');`;
    document.head.appendChild(inline);
  }, [settings.gaMeasurementId]);

  useEffect(() => {
    const onPopState = () => setRoute(window.location.pathname + window.location.search);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((path: string) => {
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleToggleFavorite = useCallback(
    (productId: string) => {
      setFavorites((prev) => {
        const exists = prev.includes(productId);
        const next = exists ? prev.filter((id) => id !== productId) : [...prev, productId];
        showToast(exists ? 'Removido dos favoritos' : 'Salvo nos favoritos');
        if (customerToken) {
          apiRequest('/api/customer/me', { method: 'PUT', body: JSON.stringify({ favoriteIds: next }) }, customerToken).catch(() => {});
        }
        return next;
      });
    },
    [customerToken, showToast],
  );

  const handleAddToCart = useCallback(
    (product: Product, quantity = 1, variationId?: string) => {
      const activeVars = Array.isArray(product.variations)
        ? product.variations.filter((v) => v.active !== false)
        : [];
      const chosenVar = variationId
        ? activeVars.find((v) => v.id === variationId)
        : activeVars.find((v) => v.stock > 0) || activeVars[0];
      const maxStock = chosenVar ? chosenVar.stock : product.stock;
      if (maxStock <= 0) return;
      const resolvedVarId = chosenVar?.id;
      setCartItems((prev) => {
        const existing = prev.find(
          (i) => i.productId === product.id && (i.variationId || '') === (resolvedVarId || ''),
        );
        if (existing) {
          return prev.map((i) =>
            i.productId === product.id && (i.variationId || '') === (resolvedVarId || '')
              ? { ...i, quantity: Math.min(maxStock, i.quantity + quantity) }
              : i,
          );
        }
        return [
          ...prev,
          {
            productId: product.id,
            ...(resolvedVarId ? { variationId: resolvedVarId } : {}),
            quantity: Math.min(maxStock, quantity),
          },
        ];
      });
      setCartOpen(true);
      showToast(
        chosenVar
          ? `${product.name} (${chosenVar.label}) adicionado ao carrinho`
          : `${product.name} adicionado ao carrinho`,
      );
    },
    [showToast],
  );

  const handleBuyNow = useCallback(
    (product: Product, quantity = 1, variationId?: string) => {
      const activeVars = Array.isArray(product.variations)
        ? product.variations.filter((v) => v.active !== false)
        : [];
      const chosenVar = variationId
        ? activeVars.find((v) => v.id === variationId)
        : activeVars.find((v) => v.stock > 0) || activeVars[0];
      const maxStock = chosenVar ? chosenVar.stock : product.stock;
      if (maxStock <= 0) return;
      const resolvedVarId = chosenVar?.id;
      setCartItems((prev) => {
        const existing = prev.find(
          (i) => i.productId === product.id && (i.variationId || '') === (resolvedVarId || ''),
        );
        if (existing) {
          return prev.map((i) =>
            i.productId === product.id && (i.variationId || '') === (resolvedVarId || '')
              ? { ...i, quantity: Math.min(maxStock, i.quantity + quantity) }
              : i,
          );
        }
        return [
          ...prev,
          {
            productId: product.id,
            ...(resolvedVarId ? { variationId: resolvedVarId } : {}),
            quantity: Math.min(maxStock, quantity),
          },
        ];
      });
      setCartOpen(false);
      navigate('/checkout');
    },
    [navigate],
  );

  const handleUpdateQty = useCallback((productId: string, qty: number, variationId?: string) => {
    const match = (i: CartItem) => i.productId === productId && (i.variationId || '') === (variationId || '');
    if (qty <= 0) {
      setCartItems((prev) => prev.filter((i) => !match(i)));
      return;
    }
    setCartItems((prev) => prev.map((i) => (match(i) ? { ...i, quantity: qty } : i)));
  }, []);

  const handleRemoveItem = useCallback((productId: string, variationId?: string) => {
    setCartItems((prev) =>
      prev.filter((i) => !(i.productId === productId && (i.variationId || '') === (variationId || ''))),
    );
  }, []);

  const handleOrderComplete = useCallback(() => {
    setCartItems([]);
    setAppliedCoupon(null);
    fetchBootstrap();
  }, [fetchBootstrap]);

  const parsedUrl = new URL(route, window.location.origin);
  const pathname = parsedUrl.pathname;
  const params = parsedUrl.searchParams;
  const totalCartQty = cartItems.reduce((acc, i) => acc + i.quantity, 0);

  const renderPage = () => {
    if (loading && products.length === 0) {
      return (
        <div className="mx-auto max-w-[1240px] px-4 py-24 text-center text-sm text-[#68645D]">
          Preparando a coleção Lunéa Joias...
        </div>
      );
    }

    if (pathname === '/') {
      return (
        <HomePage
          settings={settings}
          products={products}
          reviews={reviews}
          banners={banners}
          favorites={favorites}
          onNavigate={navigate}
          onToggleFavorite={handleToggleFavorite}
          onQuickView={setQuickViewProduct}
          onAddToCart={(p) => handleAddToCart(p, 1)}
          onOpenProduct={(slug) => navigate(`/produto/${slug}`)}
        />
      );
    }

    if (pathname === '/catalogo') {
      return (
        <CatalogPage
          products={products}
          favorites={favorites}
          initialCategory={params.get('categoria') || 'all'}
          initialFilter={params.get('filtro') || ''}
          initialQuery={params.get('q') || ''}
          onToggleFavorite={handleToggleFavorite}
          onQuickView={setQuickViewProduct}
          onAddToCart={(p) => handleAddToCart(p, 1)}
          onOpenProduct={(slug) => navigate(`/produto/${slug}`)}
        />
      );
    }

    if (pathname.startsWith('/produto/')) {
      const slug = pathname.replace('/produto/', '');
      return (
        <ProductDetailPage
          slug={slug}
          settings={settings}
          favorites={favorites}
          onNavigate={navigate}
          onToggleFavorite={handleToggleFavorite}
          onQuickView={setQuickViewProduct}
          onAddToCart={handleAddToCart}
          onBuyNow={handleBuyNow}
        />
      );
    }

    if (pathname === '/carrinho') {
      return (
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <h1 className="font-serif text-4xl font-medium text-[#242321] mb-8 border-b border-[#E5DFD5] pb-5">
            Meu carrinho
          </h1>
          <CartContent
            isPage
            items={cartItems}
            products={products}
            appliedCoupon={appliedCoupon}
            onApplyCoupon={setAppliedCoupon}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveItem}
            onCheckout={() => navigate('/checkout')}
            onContinue={() => navigate('/catalogo')}
          />
        </div>
      );
    }

    if (pathname === '/checkout') {
      return (
        <CheckoutPage
          settings={settings}
          items={cartItems}
          products={products}
          appliedCoupon={appliedCoupon}
          customer={customer}
          customerToken={customerToken}
          onOrderComplete={handleOrderComplete}
          onNavigate={navigate}
        />
      );
    }

    if (pathname === '/conta') {
      return (
        <AccountPage
          customer={customer}
          customerToken={customerToken}
          products={products}
          favorites={favorites}
          initialTab={params.get('aba') || 'pedidos'}
          onAuthSuccess={(token, profile) => {
            setCustomerToken(token);
            setCustomer(profile);
            if (profile.favoriteIds?.length) {
              setFavorites((prev) => Array.from(new Set([...prev, ...profile.favoriteIds])));
            }
          }}
          onLogout={() => {
            if (customerToken) {
              apiRequest('/api/auth/logout', { method: 'POST' }, customerToken).catch(() => {});
            }
            setCustomerToken(null);
            setCustomer(null);
          }}
          onCustomerUpdate={setCustomer}
          onToggleFavorite={handleToggleFavorite}
          onQuickView={setQuickViewProduct}
          onAddToCart={(p) => handleAddToCart(p, 1)}
          onOpenProduct={(slug) => navigate(`/produto/${slug}`)}
        />
      );
    }

    if (pathname.startsWith('/pagina/')) {
      const slug = pathname.replace('/pagina/', '');
      return <InstitutionalPage slug={slug} settings={settings} onNavigate={navigate} />;
    }

    if (pathname === '/admin') {
      return (
        <AdminPage
          adminToken={adminToken}
          onAdminAuth={setAdminToken}
          onStoreChanged={fetchBootstrap}
        />
      );
    }

    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="font-serif text-4xl font-medium text-[#242321]">Página não encontrada</h1>
        <p className="mt-2 text-sm text-[#68645D]">
          O endereço acessado não está disponível. Volte para explorar nossa coleção.
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-6 bg-[#2A7E82] px-6 py-3 text-sm font-medium text-white hover:bg-[#21666A]"
        >
          Voltar ao início
        </button>
      </div>
    );
  };

  return (
    <Layout
      settings={settings}
      currentPath={pathname}
      cartCount={totalCartQty}
      favoritesCount={favorites.length}
      onNavigate={navigate}
      onOpenCart={() => setCartOpen(true)}
      onSearch={(q) => navigate(q ? `/catalogo?q=${encodeURIComponent(q)}` : '/catalogo')}
    >
      {renderPage()}

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cartItems}
        products={products}
        appliedCoupon={appliedCoupon}
        onApplyCoupon={setAppliedCoupon}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onCheckout={() => {
          setCartOpen(false);
          navigate('/checkout');
        }}
        onContinue={() => {
          setCartOpen(false);
          navigate('/catalogo');
        }}
      />

      <QuickViewModal
        product={quickViewProduct}
        isFavorite={quickViewProduct ? favorites.includes(quickViewProduct.id) : false}
        onClose={() => setQuickViewProduct(null)}
        onToggleFavorite={handleToggleFavorite}
        onAddToCart={(p) => handleAddToCart(p, 1)}
        onOpenProduct={(slug) => navigate(`/produto/${slug}`)}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#242321] text-[#FAF8F4] px-5 py-2.5 text-xs font-medium shadow-lg"
        >
          {toast}
        </div>
      )}
    </Layout>
  );
}

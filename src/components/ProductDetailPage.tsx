import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Heart,
  Minus,
  Plus,
  Share2,
  ShoppingBag,
  Star,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import type { Product, Review, ShippingQuoteResult } from '../types';
import {
  CATEGORY_LABELS,
  apiRequest,
  formatBRL,
  formatCep,
  getEffectivePrice,
  type PublicSettings,
} from '../lib/storefront';
import { SafeImage } from './BrandMark';
import { ProductCard } from './ProductCard';

interface ProductDetailPageProps {
  slug: string;
  settings: PublicSettings;
  favorites: string[];
  onNavigate: (path: string) => void;
  onToggleFavorite: (productId: string) => void;
  onQuickView: (product: Product) => void;
  onAddToCart: (product: Product, quantity: number, variationId?: string) => void;
  onBuyNow: (product: Product, quantity: number, variationId?: string) => void;
}

export function ProductDetailPage({
  slug,
  settings,
  favorites,
  onNavigate,
  onToggleFavorite,
  onQuickView,
  onAddToCart,
  onBuyNow,
}: ProductDetailPageProps) {
  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [selectedVariationId, setSelectedVariationId] = useState<string>('');
  const [careOpen, setCareOpen] = useState(true);
  const [shareMsg, setShareMsg] = useState('');

  // Shipping simulator state
  const [cepInput, setCepInput] = useState('');
  const [shippingQuote, setShippingQuote] = useState<ShippingQuoteResult | null>(null);
  const [shippingLoading, setShippingLoading] = useState(false);

  // Review form state
  const [revName, setRevName] = useState('');
  const [revCity, setRevCity] = useState('');
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState('');
  const [revStatus, setRevStatus] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setActiveImageIdx(0);
    setQuantity(1);
    setShippingQuote(null);
    apiRequest<{ product: Product; related: Product[]; reviews: Review[] }>(
      `/api/products/${encodeURIComponent(slug)}`,
    )
      .then((data) => {
        if (!active) return;
        setProduct(data.product);
        const firstActiveVar = data.product.variations?.find((v) => v.active !== false && v.stock > 0)
          || data.product.variations?.find((v) => v.active !== false);
        setSelectedVariationId(firstActiveVar?.id || '');
        setRelated(data.related);
        setReviews(data.reviews);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Produto não encontrado.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const handleCalculateShipping = async (e: FormEvent) => {
    e.preventDefault();
    if (!product) return;
    setShippingLoading(true);
    setShippingQuote(null);
    try {
      const result = await apiRequest<ShippingQuoteResult>('/api/shipping/calculate', {
        method: 'POST',
        body: JSON.stringify({
          cep: cepInput,
          items: [{ productId: product.id, quantity }],
        }),
      });
      setShippingQuote(result);
    } catch (err) {
      setShippingQuote({
        configured: false,
        cep: cepInput,
        options: [],
        message: err instanceof Error ? err.message : 'Não foi possível consultar o frete.',
      });
    } finally {
      setShippingLoading(false);
    }
  };

  const handleShare = async () => {
    if (!product) return;
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${product.name} · Lunéa Joias`, url });
        return;
      } catch {
        // Fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareMsg('Link copiado');
      window.setTimeout(() => setShareMsg(''), 2500);
    } catch {
      setShareMsg('Copie o endereço na barra do navegador');
    }
  };

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!product) return;
    setRevStatus('');
    try {
      const res = await apiRequest<{ message: string }>('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          productId: product.id,
          authorName: revName,
          city: revCity,
          rating: revRating,
          comment: revComment,
        }),
      });
      setRevStatus(res.message);
      setRevName('');
      setRevCity('');
      setRevComment('');
      setRevRating(5);
    } catch (err) {
      setRevStatus(err instanceof Error ? err.message : 'Erro ao enviar avaliação.');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-20 text-center text-sm text-[#68645D]">
        Carregando detalhes da peça...
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-20 text-center">
        <h1 className="font-serif text-3xl text-[#242321]">Peça não encontrada</h1>
        <p className="mt-2 text-sm text-[#68645D]">{error}</p>
        <button
          type="button"
          onClick={() => onNavigate('/catalogo')}
          className="mt-6 bg-[#2A7E82] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#21666A]"
        >
          Voltar ao catálogo
        </button>
      </div>
    );
  }

  const activeVariations = Array.isArray(product.variations)
    ? product.variations.filter((v) => v.active !== false)
    : [];
  const selectedVariation = activeVariations.find((v) => v.id === selectedVariationId) || activeVariations[0] || null;
  const availableStock = selectedVariation ? selectedVariation.stock : product.stock;
  const effectivePrice =
    selectedVariation && typeof selectedVariation.priceOverride === 'number' && selectedVariation.priceOverride > 0
      ? selectedVariation.priceOverride
      : getEffectivePrice(product);
  const hasPromo = !selectedVariation?.priceOverride && effectivePrice < product.price;
  const outOfStock = availableStock <= 0;
  const isFav = favorites.includes(product.id);
  const images = product.images.length > 0 ? product.images : [''];

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      <button
        type="button"
        onClick={() => onNavigate('/catalogo')}
        className="mb-8 inline-flex items-center gap-1.5 text-xs font-medium text-[#68645D] hover:text-[#242321]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Voltar ao catálogo
      </button>

      {/* Main Contiguous Purchase Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14 items-start">
        {/* Gallery */}
        <div className="space-y-4">
          <div className="relative aspect-[4/3] overflow-hidden border border-[#E5DFD5] bg-[#F3EFE8]">
            <SafeImage
              src={images[activeImageIdx]}
              alt={product.name}
              fallbackTitle={product.name}
              className="h-full w-full object-cover"
            />
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              aria-label="Ampliar fotografia"
              className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 bg-[#FAF8F4]/95 border border-[#E5DFD5] px-3 py-1.5 text-xs font-medium text-[#242321] hover:text-[#2A7E82]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
              Ampliar
            </button>
          </div>

          {images.length > 1 && (
            <div className="grid grid-cols-4 gap-3">
              {images.map((img, idx) => (
                <button
                  key={`${img}-${idx}`}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`aspect-[4/3] overflow-hidden border transition-colors ${
                    activeImageIdx === idx ? 'border-[#2A7E82]' : 'border-[#E5DFD5] opacity-75 hover:opacity-100'
                  }`}
                >
                  <SafeImage
                    src={img}
                    alt={`${product.name} - foto ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Purchase Module */}
        <div className="flex flex-col">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#68645D] mb-2">
            <span>{CATEGORY_LABELS[product.category] || product.category}</span>
            <span aria-hidden="true" className="text-[#A68B5B]">·</span>
            <span>{product.material}</span>
            {product.sku && (
              <>
                <span aria-hidden="true" className="text-[#A68B5B]">·</span>
                <span className="font-mono text-[11px] text-[#68645D]">SKU: {selectedVariation?.sku || product.sku}</span>
              </>
            )}
          </div>

          <h1 className="font-serif text-4xl sm:text-[42px] leading-tight font-medium text-[#242321]">
            {product.name}
          </h1>

          <div className="mt-5 flex items-baseline gap-3 tabular-nums">
            <span className="text-3xl font-medium text-[#242321]">{formatBRL(effectivePrice)}</span>
            {hasPromo && (
              <span className="text-base text-[#68645D] line-through">{formatBRL(product.price)}</span>
            )}
          </div>

          <p className="mt-2 text-xs text-[#68645D]">
            Pagamento via PIX sem comissão de plataforma.
            {settings.creditCardEnabled
              ? ' Opção de cartão de crédito disponível no checkout (taxas da operadora informadas ao comprador).'
              : ' Parcelamento no cartão disponível apenas quando habilitado nas configurações da loja.'}
          </p>

          <p className="mt-6 text-[15px] leading-relaxed text-[#4F4B45]">
            {product.description || product.shortDescription}
          </p>

          {activeVariations.length > 0 && (
            <div className="mt-6 space-y-2">
              <p className="text-xs font-medium text-[#242321]">Escolha a opção:</p>
              <div className="flex flex-wrap gap-2">
                {activeVariations.map((v) => {
                  const selected = selectedVariation?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariationId(v.id);
                        setQuantity(1);
                      }}
                      className={`border px-3 py-1.5 text-xs transition-colors ${
                        selected
                          ? 'border-[#2A7E82] bg-[#EAF3F3] text-[#21666A] font-medium'
                          : 'border-[#E5DFD5] bg-white text-[#242321] hover:border-[#2A7E82]'
                      } ${v.stock <= 0 ? 'opacity-50 line-through' : ''}`}
                    >
                      {v.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center gap-2 text-xs font-medium tabular-nums">
            <span className={outOfStock ? 'text-red-700' : availableStock <= 3 ? 'text-[#A68B5B]' : 'text-[#21666A]'}>
              {outOfStock
                ? 'Temporariamente esgotado'
                : availableStock <= 3
                  ? `Últimas ${availableStock} unidades disponíveis`
                  : `${availableStock} unidades disponíveis`}
            </span>
          </div>

          {/* Quantity & CTAs */}
          <div className="mt-6 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center border border-[#E5DFD5] bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Diminuir quantidade"
                  className="h-11 w-10 flex items-center justify-center text-[#242321] hover:bg-[#F3EFE8]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-10 text-center text-sm font-medium tabular-nums">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(Math.max(1, availableStock), q + 1))}
                  aria-label="Aumentar quantidade"
                  className="h-11 w-10 flex items-center justify-center text-[#242321] hover:bg-[#F3EFE8]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                disabled={outOfStock}
                onClick={() => onAddToCart(product, quantity, selectedVariation?.id)}
                className="flex-1 inline-flex items-center justify-center gap-2 border border-[#242321] bg-transparent px-6 py-3 text-sm font-medium text-[#242321] transition-colors hover:bg-[#242321] hover:text-white disabled:opacity-45 whitespace-nowrap"
              >
                <ShoppingBag className="h-4 w-4" strokeWidth={1.6} />
                Adicionar ao carrinho
              </button>
            </div>

            <button
              type="button"
              disabled={outOfStock}
              onClick={() => onBuyNow(product, quantity, selectedVariation?.id)}
              className="w-full bg-[#2A7E82] px-6 py-3.5 text-sm font-medium text-white transition-colors hover:bg-[#21666A] disabled:opacity-45"
            >
              Comprar agora
            </button>

            <div className="flex items-center gap-4 pt-1">
              <button
                type="button"
                onClick={() => onToggleFavorite(product.id)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#68645D] hover:text-[#2A7E82]"
              >
                <Heart className="h-4 w-4" fill={isFav ? 'currentColor' : 'none'} />
                {isFav ? 'Salvo nos favoritos' : 'Adicionar aos favoritos'}
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#68645D] hover:text-[#2A7E82]"
              >
                <Share2 className="h-4 w-4" />
                {shareMsg || 'Compartilhar peça'}
              </button>
            </div>
          </div>

          {/* Shipping Simulator */}
          <div className="mt-8 border-t border-[#E5DFD5] pt-6">
            <div className="flex items-center gap-2 text-sm font-medium text-[#242321] mb-3">
              <Truck className="h-4 w-4 text-[#2A7E82]" strokeWidth={1.6} />
              <span>Simular frete e prazo</span>
            </div>
            <form onSubmit={handleCalculateShipping} className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                value={formatCep(cepInput)}
                onChange={(e) => setCepInput(e.target.value)}
                placeholder="Digite seu CEP"
                maxLength={9}
                className="flex-1 border border-[#E5DFD5] bg-white px-3.5 py-2.5 text-sm tabular-nums focus:border-[#2A7E82] focus:outline-none"
              />
              <button
                type="submit"
                disabled={shippingLoading}
                className="border border-[#E5DFD5] bg-[#F3EFE8] px-5 py-2.5 text-xs font-medium text-[#242321] hover:border-[#2A7E82] disabled:opacity-50"
              >
                {shippingLoading ? 'Calculando...' : 'Calcular'}
              </button>
            </form>

            {shippingQuote && (
              <div className="mt-3 text-xs leading-relaxed">
                {shippingQuote.options.length > 0 ? (
                  <ul className="divide-y divide-[#E5DFD5] border border-[#E5DFD5] bg-white">
                    {shippingQuote.options.map((opt) => (
                      <li key={opt.id} className="flex items-center justify-between px-3.5 py-2.5">
                        <div>
                          <p className="font-medium text-[#242321]">
                            {opt.carrier} — {opt.service}
                          </p>
                          <p className="text-[#68645D]">
                            Prazo estimado: até {opt.deliveryDays} dias úteis
                          </p>
                        </div>
                        <span className="font-medium text-[#242321] tabular-nums">
                          {formatBRL(opt.price)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[#68645D] bg-[#F3EFE8] border border-[#E5DFD5] p-3">
                    {shippingQuote.message}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Care guide accordion */}
          <div className="mt-6 border-y border-[#E5DFD5]">
            <button
              type="button"
              onClick={() => setCareOpen((v) => !v)}
              className="flex w-full items-center justify-between py-4 text-left text-sm font-medium text-[#242321]"
            >
              <span>Cuidados com a sua peça</span>
              <ChevronDown
                className={`h-4 w-4 text-[#68645D] transition-transform ${careOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {careOpen && (
              <div className="pb-4 text-xs leading-relaxed text-[#68645D] space-y-2">
                <p>
                  {product.careNotes ||
                    'Evite contato direto com perfumes, cremes, água do mar e piscina. Guarde individualmente em local seco e limpe suavemente com flanela seca.'}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('/pagina/cuidados-prata-925')}
                  className="text-[#2A7E82] underline underline-offset-2"
                >
                  Ler guia completo de cuidados com a prata 925
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Reviews Section */}
      <section className="mt-20 border-t border-[#E5DFD5] pt-14">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
          <div>
            <h2 className="font-serif text-3xl font-medium text-[#242321] mb-6">
              Avaliações sobre esta peça
            </h2>
            {reviews.length === 0 ? (
              <p className="text-sm text-[#68645D]">
                Ainda não há avaliações publicadas para esta joia. Seja a primeira pessoa a compartilhar sua experiência.
              </p>
            ) : (
              <div className="space-y-4">
                {reviews.map((rev) => (
                  <div key={rev.id} className="border border-[#E5DFD5] bg-white p-5">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-sm font-medium text-[#242321]">{rev.authorName}</span>
                      <div className="flex items-center gap-0.5 text-[#A68B5B]">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className="h-3.5 w-3.5"
                            fill={i < rev.rating ? 'currentColor' : 'none'}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="text-sm text-[#4F4B45] leading-relaxed">{rev.comment}</p>
                    {rev.city && <p className="mt-2 text-xs text-[#68645D]">{rev.city}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleReviewSubmit} className="border border-[#E5DFD5] bg-white p-6 space-y-4">
            <h3 className="font-serif text-2xl font-medium text-[#242321]">Deixe sua avaliação</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={revName}
                onChange={(e) => setRevName(e.target.value)}
                placeholder="Seu nome"
                className="border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
              />
              <input
                type="text"
                value={revCity}
                onChange={(e) => setRevCity(e.target.value)}
                placeholder="Cidade / UF (opcional)"
                className="border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2 text-xs text-[#68645D]">
              <span>Sua nota:</span>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRevRating(n)}
                    aria-label={`${n} estrelas`}
                    className="p-1 text-[#A68B5B]"
                  >
                    <Star className="h-4 w-4" fill={n <= revRating ? 'currentColor' : 'none'} />
                  </button>
                ))}
              </div>
            </div>
            <textarea
              required
              rows={3}
              value={revComment}
              onChange={(e) => setRevComment(e.target.value)}
              placeholder="Conte o que achou da peça e do atendimento..."
              className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
            />
            <button
              type="submit"
              className="bg-[#242321] px-6 py-2.5 text-xs font-medium text-white hover:bg-[#2A7E82]"
            >
              Enviar avaliação
            </button>
            {revStatus && <p className="text-xs text-[#21666A]">{revStatus}</p>}
          </form>
        </div>
      </section>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="mt-20 border-t border-[#E5DFD5] pt-14">
          <h2 className="font-serif text-3xl font-medium text-[#242321] mb-8">
            Você também pode gostar
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {related.map((item) => (
              <ProductCard
                key={item.id}
                product={item}
                isFavorite={favorites.includes(item.id)}
                onToggleFavorite={onToggleFavorite}
                onQuickView={onQuickView}
                onAddToCart={(p) => onAddToCart(p, 1)}
                onOpenProduct={(s) => onNavigate(`/produto/${s}`)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Zoom Lightbox */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#242321]/85 p-4"
          onClick={() => setZoomOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Fechar ampliação"
            className="absolute top-5 right-5 flex h-10 w-10 items-center justify-center bg-white text-[#242321]"
          >
            <X className="h-5 w-5" />
          </button>
          <SafeImage
            src={images[activeImageIdx]}
            alt={product.name}
            className="max-h-[88vh] max-w-[92vw] object-contain"
          />
        </div>
      )}
    </div>
  );
}

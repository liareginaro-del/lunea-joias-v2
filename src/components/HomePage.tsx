import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Gift,
  HeartHandshake,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import type { Banner, Product, Review } from '../types';
import {
  CATEGORIES,
  STUDIO_IMAGE_PATHS,
  apiRequest,
  type PublicSettings,
} from '../lib/storefront';
import { MoonStarMark, SafeImage } from './BrandMark';
import { ProductCard } from './ProductCard';

interface HomePageProps {
  settings: PublicSettings;
  products: Product[];
  reviews: Review[];
  banners: Banner[];
  favorites: string[];
  onNavigate: (path: string) => void;
  onToggleFavorite: (productId: string) => void;
  onQuickView: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onOpenProduct: (slug: string) => void;
}

type HighlightTab = 'best-sellers' | 'new' | 'favorites';

export function HomePage({
  settings,
  products,
  reviews,
  banners,
  favorites,
  onNavigate,
  onToggleFavorite,
  onQuickView,
  onAddToCart,
  onOpenProduct,
}: HomePageProps) {
  const [highlightTab, setHighlightTab] = useState<HighlightTab>('best-sellers');
  const [newsEmail, setNewsEmail] = useState('');
  const [newsName, setNewsName] = useState('');
  const [newsConsent, setNewsConsent] = useState(false);
  const [newsStatus, setNewsStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [newsSubmitting, setNewsSubmitting] = useState(false);

  const highlightedProducts = useMemo(() => {
    if (highlightTab === 'new') {
      return products.filter((p) => p.isNew).slice(0, 6);
    }
    if (highlightTab === 'favorites') {
      return products.filter((p) => p.isFeatured).slice(0, 6);
    }
    return products.filter((p) => p.isBestSeller).slice(0, 6);
  }, [products, highlightTab]);

  const handleNewsletter = async (e: FormEvent) => {
    e.preventDefault();
    setNewsStatus(null);
    setNewsSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/newsletter', {
        method: 'POST',
        body: JSON.stringify({
          email: newsEmail,
          name: newsName,
          consent: newsConsent,
        }),
      });
      setNewsStatus({ type: 'ok', text: res.message });
      setNewsEmail('');
      setNewsName('');
      setNewsConsent(false);
    } catch (err) {
      setNewsStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao cadastrar e-mail.',
      });
    } finally {
      setNewsSubmitting(false);
    }
  };

  const activePromoBanner = banners.find((b) => b.active);

  return (
    <div className="bg-[#FAF8F4]">
      {/* 1. Editorial Hero Banner */}
      <section className="relative w-full overflow-hidden border-b border-[#E5DFD5] bg-[#F3EFE8]">
        <div className="relative min-h-[540px] lg:min-h-[620px] flex items-center">
          <SafeImage
            src={STUDIO_IMAGE_PATHS.hero}
            alt="Joias em prata 925 Lunéa Joias sobre pedra travertino e linho creme"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#FAF8F4]/95 via-[#FAF8F4]/78 to-[#FAF8F4]/10" />

          <div className="relative z-10 mx-auto w-full max-w-[1240px] px-4 sm:px-6 lg:px-8 py-20">
            <div className="max-w-xl">
              <div className="mb-4 flex items-center gap-2 text-xs font-medium tracking-[0.14em] text-[#68645D]">
                <MoonStarMark className="h-4 w-4 text-[#A68B5B]" />
                <span>Prata 925</span>
                <span aria-hidden="true" className="text-[#A68B5B]">·</span>
                <span>Ouro 18k</span>
              </div>

              <h1 className="font-serif text-[clamp(2.5rem,5vw,4rem)] leading-[1.06] font-medium text-[#242321]">
                {settings.heroTitle || 'Sua essência merece brilhar.'}
              </h1>

              <p className="mt-5 max-w-md text-[16px] leading-relaxed text-[#4F4B45]">
                {settings.heroSubtitle ||
                  'Descubra joias que revelam sua beleza em cada detalhe.'}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('/catalogo')}
                  className="inline-flex items-center gap-2.5 bg-[#2A7E82] px-7 py-3.5 text-sm font-medium text-white transition-colors hover:bg-[#21666A] whitespace-nowrap"
                >
                  {settings.heroCta || 'Conheça nossa coleção'}
                  <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/catalogo?categoria=ouro-18k')}
                  className="inline-flex items-center gap-1.5 border-b border-[#242321]/40 pb-1 text-sm font-medium text-[#242321] transition-colors hover:border-[#2A7E82] hover:text-[#2A7E82] whitespace-nowrap"
                >
                  Prata banhada a ouro 18k
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Categories Section */}
      <section className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-medium tracking-[0.12em] text-[#A68B5B] mb-2">
              Coleções Lunéa
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-medium text-[#242321]">
              Explore por categoria
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/catalogo')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#2A7E82] hover:text-[#21666A] self-start sm:self-auto whitespace-nowrap"
          >
            Ver todas as peças
            <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {CATEGORIES.map((cat) => {
            const categoryImage = settings.categoryImages?.[cat.slug] || cat.image;
            return (
            <button
              key={cat.slug}
              type="button"
              onClick={() =>
                cat.slug === 'novidades'
                  ? onNavigate('/catalogo?filtro=novidades')
                  : onNavigate(`/catalogo?categoria=${cat.slug}`)
              }
              className={`group flex flex-col text-left border border-[#E5DFD5] bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-[#2A7E82]/60 ${
                cat.slug === 'ouro-18k' ? 'col-span-2 md:col-span-1 lg:col-span-2' : ''
              }`}
            >
              {categoryImage ? (
                <div className={`w-full overflow-hidden bg-[#F3EFE8] ${cat.slug === 'ouro-18k' ? 'aspect-[16/9] lg:aspect-[2/1]' : 'aspect-[4/3]'}`}>
                  <SafeImage
                    src={categoryImage}
                    alt={cat.name}
                    fallbackTitle={cat.name}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                </div>
              ) : (
                <div className="aspect-[4/3] w-full flex flex-col items-center justify-center bg-gradient-to-br from-[#F3EFE8] via-[#FAF8F4] to-[#EAF3F3] p-6 text-center">
                  <MoonStarMark className="h-7 w-7 text-[#2A7E82] mb-2" />
                  <span className="font-serif text-xl italic text-[#242321]">Recém-chegadas</span>
                </div>
              )}
              <div className="p-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif text-[20px] font-medium text-[#242321] group-hover:text-[#2A7E82] transition-colors">
                    {cat.name}
                  </h3>
                  <p className="text-xs text-[#68645D] mt-0.5">{cat.subtitle}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-[#A68B5B] shrink-0 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
            );
          })}
        </div>
      </section>

      {/* 3. Featured Products with interactive tabs */}
      <section className="border-y border-[#E5DFD5] bg-white py-16 lg:py-20">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div>
              <p className="text-xs font-medium tracking-[0.12em] text-[#A68B5B] mb-2">
                Seleção especial
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-medium text-[#242321]">
                Peças em destaque
              </h2>
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 bg-[#F3EFE8] p-1 border border-[#E5DFD5]">
              <button
                type="button"
                onClick={() => setHighlightTab('best-sellers')}
                className={`px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  highlightTab === 'best-sellers'
                    ? 'bg-white text-[#242321] shadow-sm'
                    : 'text-[#68645D] hover:text-[#242321]'
                }`}
              >
                Mais vendidos
              </button>
              <button
                type="button"
                onClick={() => setHighlightTab('new')}
                className={`px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  highlightTab === 'new'
                    ? 'bg-white text-[#242321] shadow-sm'
                    : 'text-[#68645D] hover:text-[#242321]'
                }`}
              >
                Novidades
              </button>
              <button
                type="button"
                onClick={() => setHighlightTab('favorites')}
                className={`px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  highlightTab === 'favorites'
                    ? 'bg-white text-[#242321] shadow-sm'
                    : 'text-[#68645D] hover:text-[#242321]'
                }`}
              >
                Favoritos da coleção
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {highlightedProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isFavorite={favorites.includes(product.id)}
                onToggleFavorite={onToggleFavorite}
                onQuickView={onQuickView}
                onAddToCart={onAddToCart}
                onOpenProduct={onOpenProduct}
              />
            ))}
          </div>

          <div className="mt-12 text-center">
            <button
              type="button"
              onClick={() => onNavigate('/catalogo')}
              className="inline-flex items-center gap-2 border border-[#242321] px-8 py-3 text-sm font-medium text-[#242321] transition-colors hover:border-[#2A7E82] hover:bg-[#2A7E82] hover:text-white"
            >
              Explorar catálogo completo
              <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
            </button>
          </div>
        </div>
      </section>

      {/* 4. Institutional Manifesto Section */}
      <section className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-stretch">
          <div className="overflow-hidden border border-[#E5DFD5] bg-[#F3EFE8] min-h-[340px]">
            <SafeImage
              src={STUDIO_IMAGE_PATHS.sets}
              alt="Embalagem especial de linho creme com fita azul-turquesa e conjunto em prata 925"
              className="h-full w-full object-cover"
            />
          </div>

          <div className="flex flex-col justify-center">
            <div className="mb-4 flex items-center gap-2 text-xs font-medium tracking-[0.12em] text-[#A68B5B]">
              <MoonStarMark className="h-4 w-4 text-[#A68B5B]" />
              <span>Nossa essência</span>
            </div>

            <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-medium text-[#242321] leading-tight">
              {settings.aboutTitle || 'Muito além de uma joia.'}
            </h2>

            <p className="mt-6 text-[16px] leading-[1.8] text-[#4F4B45] max-w-prose">
              {settings.aboutBody ||
                'Acreditamos que cada pessoa carrega uma essência única. Nossa missão é encontrar joias que valorizem sua beleza, expressem sua personalidade e acompanhem momentos especiais. Cada detalhe importa, e queremos fazer parte da sua história.'}
            </p>

            <div className="mt-8">
              <button
                type="button"
                onClick={() => onNavigate('/pagina/quem-somos')}
                className="inline-flex items-center gap-2 border-b border-[#2A7E82] pb-1 text-sm font-medium text-[#2A7E82] hover:text-[#21666A]"
              >
                Conheça a Lunéa Joias
                <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Special Collection Banner */}
      <section className="relative overflow-hidden bg-[#242321] text-[#FAF8F4]">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-16 lg:py-20 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-xl">
            <p className="text-xs font-medium tracking-[0.14em] text-[#A68B5B] mb-2">
              Curadoria especial
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-medium leading-tight">
              {activePromoBanner?.title || settings.specialBannerTitle}
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#FAF8F4]/80 leading-relaxed">
              {activePromoBanner?.subtitle || settings.specialBannerSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(activePromoBanner?.targetPath || '/catalogo')}
            className="inline-flex items-center justify-center gap-2 bg-[#2A7E82] px-7 py-3.5 text-sm font-medium text-white transition-colors hover:bg-[#359499] whitespace-nowrap self-start lg:self-auto"
          >
            {activePromoBanner?.ctaLabel || settings.specialBannerCta || 'Ver toda a coleção'}
            <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </div>
      </section>

      {/* 6. Store Differentials */}
      <section className="border-b border-[#E5DFD5] bg-white py-14">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-8">
            {[
              { icon: Sparkles, title: 'Prata 925', desc: 'Peças selecionadas em prata 925 e opção banhada a ouro 18k.' },
              { icon: ShieldCheck, title: 'Compra segura', desc: 'Checkout simples com proteção de dados (LGPD).' },
              { icon: HeartHandshake, title: 'Atendimento personalizado', desc: 'Suporte próximo antes e depois da compra.' },
              { icon: Gift, title: 'Embalagem especial', desc: 'Todos os pedidos seguem cuidadosamente embalados.' },
              { icon: MoonStarMark, title: 'Cuidado em cada pedido', desc: 'Conferência manual de cada peça antes do envio.' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex flex-col items-start gap-2.5">
                  <Icon className="h-5 w-5 text-[#2A7E82]" strokeWidth={1.5} />
                  <h3 className="font-serif text-[20px] font-medium text-[#242321]">{item.title}</h3>
                  <p className="text-xs leading-relaxed text-[#68645D]">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. Customer Reviews */}
      {reviews.length > 0 && (
        <section className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
          <div className="text-center max-w-xl mx-auto mb-12">
            <p className="text-xs font-medium tracking-[0.12em] text-[#A68B5B] mb-2">
              Experiências reais
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-medium text-[#242321]">
              Quem escolhe a Lunéa
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {reviews.slice(0, 3).map((review) => (
              <blockquote
                key={review.id}
                className="flex flex-col justify-between bg-white border border-[#E5DFD5] p-6"
              >
                <div>
                  <div className="flex items-center gap-0.5 text-[#A68B5B] mb-4" aria-label={`Nota ${review.rating} de 5`}>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className="h-3.5 w-3.5"
                        fill={i < review.rating ? 'currentColor' : 'none'}
                        strokeWidth={1.6}
                      />
                    ))}
                  </div>
                  <p className="text-sm leading-relaxed text-[#4F4B45]">
                    “{review.comment}”
                  </p>
                </div>
                <footer className="mt-6 pt-4 border-t border-[#E5DFD5]/70">
                  <p className="text-sm font-medium text-[#242321]">{review.authorName}</p>
                  <p className="text-xs text-[#68645D]">
                    {[review.city, review.productName].filter(Boolean).join(' · ')}
                  </p>
                </footer>
              </blockquote>
            ))}
          </div>
        </section>
      )}

      {/* 8. Newsletter Registration */}
      <section className="border-t border-[#E5DFD5] bg-[#F3EFE8] py-16">
        <div className="mx-auto max-w-2xl px-4 sm:px-6 text-center">
          <MoonStarMark className="h-6 w-6 text-[#A68B5B] mx-auto mb-3" />
          <h2 className="font-serif text-3xl sm:text-4xl font-medium text-[#242321]">
            Receba novidades e lançamentos
          </h2>
          <p className="mt-3 text-sm text-[#68645D] leading-relaxed">
            Cadastre-se para saber em primeira mão sobre novas peças, reposições e condições especiais.
          </p>

          <form onSubmit={handleNewsletter} className="mt-8 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={newsName}
                onChange={(e) => setNewsName(e.target.value)}
                placeholder="Seu nome (opcional)"
                className="w-full border border-[#E5DFD5] bg-white px-4 py-3 text-sm text-[#242321] placeholder:text-[#68645D]/70 focus:border-[#2A7E82] focus:outline-none"
              />
              <input
                type="email"
                required
                value={newsEmail}
                onChange={(e) => setNewsEmail(e.target.value)}
                placeholder="Seu melhor e-mail"
                className="w-full border border-[#E5DFD5] bg-white px-4 py-3 text-sm text-[#242321] placeholder:text-[#68645D]/70 focus:border-[#2A7E82] focus:outline-none"
              />
            </div>

            <label className="inline-flex items-start gap-2.5 text-left text-xs text-[#68645D] cursor-pointer">
              <input
                type="checkbox"
                checked={newsConsent}
                onChange={(e) => setNewsConsent(e.target.checked)}
                className="mt-0.5 accent-[#2A7E82]"
              />
              <span>
                Concordo em receber novidades por e-mail e li a{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('/pagina/politica-privacidade')}
                  className="underline hover:text-[#2A7E82]"
                >
                  Política de Privacidade
                </button>{' '}
                (LGPD).
              </span>
            </label>

            <div>
              <button
                type="submit"
                disabled={newsSubmitting}
                className="bg-[#242321] px-8 py-3 text-sm font-medium text-white transition-colors hover:bg-[#2A7E82] disabled:opacity-50"
              >
                {newsSubmitting ? 'Enviando...' : 'Quero receber novidades'}
              </button>
            </div>

            {newsStatus && (
              <p
                className={`text-xs font-medium ${
                  newsStatus.type === 'ok' ? 'text-[#21666A]' : 'text-red-700'
                }`}
              >
                {newsStatus.text}
              </p>
            )}
          </form>
        </div>
      </section>
    </div>
  );
}

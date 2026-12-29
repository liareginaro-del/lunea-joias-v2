import { Eye, Heart, ShoppingBag } from 'lucide-react';
import type { Product } from '../types';
import { CATEGORY_LABELS, formatBRL, getEffectivePrice } from '../lib/storefront';
import { SafeImage } from './BrandMark';

interface ProductCardProps {
  product: Product;
  isFavorite: boolean;
  onToggleFavorite: (productId: string) => void;
  onQuickView: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onOpenProduct: (slug: string) => void;
}

export function ProductCard({
  product,
  isFavorite,
  onToggleFavorite,
  onQuickView,
  onAddToCart,
  onOpenProduct,
}: ProductCardProps) {
  const effectivePrice = getEffectivePrice(product);
  const hasPromo = effectivePrice < product.price;
  const outOfStock = product.stock <= 0;
  const lowStock = product.stock > 0 && product.stock <= 3;

  const statusTag = outOfStock
    ? 'Esgotado'
    : lowStock
      ? 'Últimas unidades'
      : product.isNew
        ? 'Novo'
        : product.isBestSeller
          ? 'Mais vendido'
          : '';

  return (
    <article className="group flex flex-col bg-white border border-[#E5DFD5]/80 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-18px_rgba(36,35,33,0.22)]">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F3EFE8]">
        <button
          type="button"
          onClick={() => onOpenProduct(product.slug)}
          className="block h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2A7E82]"
          aria-label={`Ver detalhes de ${product.name}`}
        >
          <SafeImage
            src={product.images[0]}
            alt={product.name}
            fallbackTitle={product.name}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </button>

        {statusTag && (
          <span className="pointer-events-none absolute top-3 left-3 bg-[#FAF8F4]/92 px-2.5 py-1 text-[11px] font-medium tracking-wide text-[#242321] border border-[#E5DFD5]">
            {statusTag}
          </span>
        )}

        <div className="absolute top-3 right-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onToggleFavorite(product.id)}
            aria-label={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
            className={`flex h-9 w-9 items-center justify-center border transition-colors ${
              isFavorite
                ? 'border-[#2A7E82] bg-[#2A7E82] text-white'
                : 'border-[#E5DFD5] bg-[#FAF8F4]/95 text-[#242321] hover:border-[#2A7E82] hover:text-[#2A7E82]'
            }`}
          >
            <Heart className="h-4 w-4" fill={isFavorite ? 'currentColor' : 'none'} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            onClick={() => onQuickView(product)}
            aria-label={`Visualização rápida de ${product.name}`}
            className="flex h-9 w-9 items-center justify-center border border-[#E5DFD5] bg-[#FAF8F4]/95 text-[#242321] transition-colors hover:border-[#2A7E82] hover:text-[#2A7E82]"
          >
            <Eye className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="mb-1.5 flex items-center gap-1.5 text-xs text-[#68645D]">
          <span>{CATEGORY_LABELS[product.category] || product.category}</span>
          <span aria-hidden="true" className="text-[#A68B5B]">·</span>
          <span className="truncate">{product.material === 'Prata 925 banhada a ouro 18k' ? 'Ouro 18k' : 'Prata 925'}</span>
        </div>

        <button
          type="button"
          onClick={() => onOpenProduct(product.slug)}
          className="text-left focus-visible:outline-none focus-visible:underline"
        >
          <h3 className="font-serif text-[21px] leading-snug font-medium text-[#242321] transition-colors group-hover:text-[#2A7E82]">
            {product.name}
          </h3>
        </button>

        <div className="mt-auto pt-4 flex items-end justify-between gap-3">
          <div className="flex flex-col tabular-nums">
            {hasPromo && (
              <span className="text-xs text-[#68645D] line-through">{formatBRL(product.price)}</span>
            )}
            <span className="text-[16px] font-medium text-[#242321]">{formatBRL(effectivePrice)}</span>
          </div>

          <button
            type="button"
            disabled={outOfStock}
            onClick={() => onAddToCart(product)}
            className="inline-flex items-center gap-1.5 border border-[#242321] bg-transparent px-3.5 py-2 text-xs font-medium text-[#242321] transition-colors hover:border-[#2A7E82] hover:bg-[#2A7E82] hover:text-white disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="h-3.5 w-3.5" strokeWidth={1.6} />
            {outOfStock ? 'Indisponível' : 'Adicionar'}
          </button>
        </div>
      </div>
    </article>
  );
}

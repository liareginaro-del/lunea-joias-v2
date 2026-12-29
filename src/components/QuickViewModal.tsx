import { ArrowRight, Heart, ShoppingBag, X } from 'lucide-react';
import type { Product } from '../types';
import { CATEGORY_LABELS, formatBRL, getEffectivePrice } from '../lib/storefront';
import { SafeImage } from './BrandMark';

interface QuickViewModalProps {
  product: Product | null;
  isFavorite: boolean;
  onClose: () => void;
  onToggleFavorite: (productId: string) => void;
  onAddToCart: (product: Product) => void;
  onOpenProduct: (slug: string) => void;
}

export function QuickViewModal({
  product,
  isFavorite,
  onClose,
  onToggleFavorite,
  onAddToCart,
  onOpenProduct,
}: QuickViewModalProps) {
  if (!product) return null;

  const effectivePrice = getEffectivePrice(product);
  const hasPromo = effectivePrice < product.price;
  const outOfStock = product.stock <= 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#242321]/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Visualização rápida de ${product.name}`}
    >
      <div
        className="relative grid w-full max-w-3xl grid-cols-1 md:grid-cols-2 bg-[#FAF8F4] border border-[#E5DFD5] shadow-2xl overflow-hidden max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar visualização rápida"
          className="absolute top-4 right-4 z-10 flex h-9 w-9 items-center justify-center bg-white/95 border border-[#E5DFD5] text-[#242321] hover:text-[#2A7E82]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="aspect-[4/3] md:aspect-auto md:h-full bg-[#F3EFE8] overflow-hidden">
          <SafeImage
            src={product.images[0]}
            alt={product.name}
            fallbackTitle={product.name}
            className="h-full w-full object-cover"
          />
        </div>

        <div className="flex flex-col p-6 md:p-8 overflow-y-auto">
          <div className="flex items-center gap-2 text-xs text-[#68645D] mb-2">
            <span>{CATEGORY_LABELS[product.category] || product.category}</span>
            <span aria-hidden="true" className="text-[#A68B5B]">·</span>
            <span>{product.material}</span>
          </div>

          <h2 className="font-serif text-3xl font-medium text-[#242321] leading-tight">
            {product.name}
          </h2>

          <div className="mt-4 flex items-baseline gap-3 tabular-nums">
            <span className="text-2xl font-medium text-[#242321]">{formatBRL(effectivePrice)}</span>
            {hasPromo && (
              <span className="text-sm text-[#68645D] line-through">{formatBRL(product.price)}</span>
            )}
          </div>

          <p className="mt-4 text-sm leading-relaxed text-[#68645D]">
            {product.shortDescription || product.description}
          </p>

          <p className="mt-4 text-xs text-[#68645D] tabular-nums">
            {outOfStock
              ? 'Peça temporariamente esgotada.'
              : product.stock <= 3
                ? `Últimas ${product.stock} unidades disponíveis.`
                : `${product.stock} unidades em estoque.`}
          </p>

          <div className="mt-6 flex flex-col gap-3">
            <button
              type="button"
              disabled={outOfStock}
              onClick={() => {
                onAddToCart(product);
                onClose();
              }}
              className="flex w-full items-center justify-center gap-2 bg-[#2A7E82] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#21666A] disabled:opacity-45"
            >
              <ShoppingBag className="h-4 w-4" strokeWidth={1.6} />
              {outOfStock ? 'Indisponível' : 'Adicionar ao carrinho'}
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onToggleFavorite(product.id)}
                className="flex flex-1 items-center justify-center gap-2 border border-[#E5DFD5] bg-white px-4 py-2.5 text-xs font-medium text-[#242321] hover:border-[#2A7E82] hover:text-[#2A7E82]"
              >
                <Heart className="h-3.5 w-3.5" fill={isFavorite ? 'currentColor' : 'none'} />
                {isFavorite ? 'Salvo nos favoritos' : 'Favoritar'}
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenProduct(product.slug);
                }}
                className="flex flex-1 items-center justify-center gap-1.5 border border-[#E5DFD5] bg-white px-4 py-2.5 text-xs font-medium text-[#242321] hover:border-[#2A7E82] hover:text-[#2A7E82]"
              >
                Ver detalhes
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

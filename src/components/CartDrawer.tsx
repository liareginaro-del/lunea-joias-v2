import { useState, type FormEvent } from 'react';
import { Minus, Plus, ShoppingBag, Tag, Trash2, Truck, X } from 'lucide-react';
import type { CartItem, Product, ShippingQuoteResult } from '../types';
import { apiRequest, cartItemKey, formatBRL, formatCep, getEffectivePrice } from '../lib/storefront';
import { SafeImage } from './BrandMark';

interface CartSummaryProps {
  items: CartItem[];
  products: Product[];
  appliedCoupon: { code: string; discount: number } | null;
  onApplyCoupon: (coupon: { code: string; discount: number } | null) => void;
  onUpdateQty: (productId: string, qty: number, variationId?: string) => void;
  onRemoveItem: (productId: string, variationId?: string) => void;
  onCheckout: () => void;
  onContinue: () => void;
  isPage?: boolean;
}

export function CartContent({
  items,
  products,
  appliedCoupon,
  onApplyCoupon,
  onUpdateQty,
  onRemoveItem,
  onCheckout,
  onContinue,
  isPage = false,
}: CartSummaryProps) {
  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [cepInput, setCepInput] = useState('');
  const [shippingQuote, setShippingQuote] = useState<ShippingQuoteResult | null>(null);
  const [shippingLoading, setShippingLoading] = useState(false);

  const detailed = items
    .map((ci) => {
      const product = products.find((p) => p.id === ci.productId);
      if (!product) return null;
      const variation = ci.variationId
        ? product.variations?.find((v) => v.id === ci.variationId)
        : undefined;
      const unitPrice =
        variation && typeof variation.priceOverride === 'number' && variation.priceOverride > 0
          ? variation.priceOverride
          : getEffectivePrice(product);
      const maxStock = variation ? variation.stock : product.stock;
      return { ...ci, product, variation, maxStock, unitPrice, lineTotal: unitPrice * ci.quantity };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const subtotal = Number(detailed.reduce((acc, row) => acc + row.lineTotal, 0).toFixed(2));
  const discount = appliedCoupon ? Math.min(subtotal, appliedCoupon.discount) : 0;
  const total = Math.max(0, subtotal - discount);

  const handleCoupon = async (e: FormEvent) => {
    e.preventDefault();
    setCouponError('');
    try {
      const res = await apiRequest<{ code: string; discount: number }>('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code: couponInput, subtotal }),
      });
      onApplyCoupon({ code: res.code, discount: res.discount });
      setCouponInput('');
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : 'Cupom inválido.');
    }
  };

  const handleShipping = async (e: FormEvent) => {
    e.preventDefault();
    setShippingLoading(true);
    try {
      const res = await apiRequest<ShippingQuoteResult>('/api/shipping/calculate', {
        method: 'POST',
        body: JSON.stringify({ cep: cepInput, items }),
      });
      setShippingQuote(res);
    } catch (err) {
      setShippingQuote({
        configured: false,
        cep: cepInput,
        options: [],
        message: err instanceof Error ? err.message : 'Erro ao consultar frete.',
      });
    } finally {
      setShippingLoading(false);
    }
  };

  if (detailed.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
        <ShoppingBag className="h-9 w-9 text-[#A68B5B] mb-3" strokeWidth={1.3} />
        <p className="font-serif text-2xl text-[#242321]">Sua sacola está vazia</p>
        <p className="mt-2 text-sm text-[#68645D] max-w-xs">
          Explore nossas peças em prata 925 e prata 925 banhada a ouro 18k.
        </p>
        <button
          type="button"
          onClick={onContinue}
          className="mt-6 bg-[#2A7E82] px-6 py-3 text-sm font-medium text-white hover:bg-[#21666A]"
        >
          Conhecer a coleção
        </button>
      </div>
    );
  }

  return (
    <div className={isPage ? 'grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-10' : 'flex flex-1 flex-col overflow-hidden'}>
      <div className={isPage ? 'space-y-4' : 'flex-1 overflow-y-auto px-5 py-4 space-y-4'}>
        {detailed.map((row) => (
          <div
            key={cartItemKey(row.productId, row.variationId)}
            className="flex gap-4 border border-[#E5DFD5] bg-white p-3.5"
          >
            <div className="h-20 w-20 shrink-0 overflow-hidden bg-[#F3EFE8]">
              <SafeImage
                src={row.product.images[0]}
                alt={row.product.name}
                className="h-full w-full object-cover"
              />
            </div>

            <div className="flex flex-1 flex-col justify-between min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-serif text-lg leading-tight font-medium text-[#242321] truncate">
                    {row.product.name}
                  </p>
                  <p className="text-[11px] text-[#68645D] mt-0.5">
                    {row.variation ? `${row.variation.label} · ` : ''}
                    {row.product.material}
                  </p>
                  {(row.variation?.sku || row.product.sku) && (
                    <p className="font-mono text-[10px] text-[#68645D]">
                      {row.variation?.sku || row.product.sku}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveItem(row.productId, row.variationId)}
                  aria-label={`Remover ${row.product.name}`}
                  className="text-[#68645D] hover:text-red-700 p-1 shrink-0"
                >
                  <Trash2 className="h-4 w-4" strokeWidth={1.6} />
                </button>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <div className="inline-flex items-center border border-[#E5DFD5]">
                  <button
                    type="button"
                    onClick={() => onUpdateQty(row.productId, row.quantity - 1, row.variationId)}
                    aria-label="Diminuir quantidade"
                    className="h-7 w-7 flex items-center justify-center hover:bg-[#F3EFE8]"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-7 text-center text-xs tabular-nums">{row.quantity}</span>
                  <button
                    type="button"
                    onClick={() => onUpdateQty(row.productId, Math.min(row.maxStock, row.quantity + 1), row.variationId)}
                    aria-label="Aumentar quantidade"
                    className="h-7 w-7 flex items-center justify-center hover:bg-[#F3EFE8]"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
                <span className="text-sm font-medium text-[#242321] tabular-nums">
                  {formatBRL(row.lineTotal)}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Summary & Coupon */}
      <div
        className={
          isPage
            ? 'border border-[#E5DFD5] bg-white p-6 space-y-5 self-start'
            : 'border-t border-[#E5DFD5] bg-white px-5 py-4 space-y-4'
        }
      >
        <form onSubmit={handleCoupon} className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-[#242321]">
            <Tag className="h-3.5 w-3.5 text-[#A68B5B]" />
            Cupom de desconto
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              placeholder="Ex: BEMVINDA10"
              className="flex-1 border border-[#E5DFD5] px-3 py-2 text-xs uppercase focus:border-[#2A7E82] focus:outline-none"
            />
            <button
              type="submit"
              className="border border-[#E5DFD5] bg-[#F3EFE8] px-3.5 py-2 text-xs font-medium text-[#242321] hover:border-[#2A7E82]"
            >
              Aplicar
            </button>
          </div>
          {couponError && <p className="text-[11px] text-red-700">{couponError}</p>}
          {appliedCoupon && (
            <div className="flex items-center justify-between text-xs text-[#21666A]">
              <span>Cupom {appliedCoupon.code} aplicado</span>
              <button
                type="button"
                onClick={() => onApplyCoupon(null)}
                className="underline text-[#68645D]"
              >
                Remover
              </button>
            </div>
          )}
        </form>

        <form onSubmit={handleShipping} className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-[#242321]">
            <Truck className="h-3.5 w-3.5 text-[#2A7E82]" />
            Calcular frete
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={formatCep(cepInput)}
              onChange={(e) => setCepInput(e.target.value)}
              placeholder="00000-000"
              maxLength={9}
              className="flex-1 border border-[#E5DFD5] px-3 py-2 text-xs tabular-nums focus:border-[#2A7E82] focus:outline-none"
            />
            <button
              type="submit"
              disabled={shippingLoading}
              className="border border-[#E5DFD5] bg-[#F3EFE8] px-3.5 py-2 text-xs font-medium text-[#242321] hover:border-[#2A7E82]"
            >
              {shippingLoading ? '...' : 'OK'}
            </button>
          </div>
          {shippingQuote && (
            <p className="text-[11px] text-[#68645D] leading-snug">
              {shippingQuote.options.length > 0
                ? `${shippingQuote.options[0].carrier} (${shippingQuote.options[0].service}): ${formatBRL(shippingQuote.options[0].price)} · ${shippingQuote.options[0].deliveryDays} dias úteis`
                : shippingQuote.message}
            </p>
          )}
        </form>

        <div className="border-t border-[#E5DFD5] pt-3 space-y-1.5 text-sm tabular-nums">
          <div className="flex justify-between text-[#68645D]">
            <span>Subtotal</span>
            <span>{formatBRL(subtotal)}</span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-[#21666A]">
              <span>Desconto</span>
              <span>-{formatBRL(discount)}</span>
            </div>
          )}
          <div className="flex justify-between pt-2 border-t border-[#E5DFD5]/70 text-base font-medium text-[#242321]">
            <span>Total</span>
            <span>{formatBRL(total)}</span>
          </div>
          <p className="text-[11px] text-[#68645D]">
            Frete calculado ou combinado na etapa de finalização.
          </p>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={onCheckout}
            className="w-full bg-[#2A7E82] py-3 text-sm font-medium text-white transition-colors hover:bg-[#21666A]"
          >
            Finalizar pedido
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="w-full border border-[#E5DFD5] bg-transparent py-2.5 text-xs font-medium text-[#242321] hover:border-[#242321]"
          >
            Continuar comprando
          </button>
        </div>
      </div>
    </div>
  );
}

interface CartDrawerProps extends CartSummaryProps {
  open: boolean;
  onClose: () => void;
}

export function CartDrawer({ open, onClose, ...rest }: CartDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#242321]/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Carrinho de compras"
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-[#FAF8F4] border-l border-[#E5DFD5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5DFD5] bg-white px-5 py-4">
          <h2 className="font-serif text-2xl font-medium text-[#242321]">Meu carrinho</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar carrinho"
            className="p-1.5 text-[#68645D] hover:text-[#242321]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <CartContent {...rest} />
      </div>
    </div>
  );
}

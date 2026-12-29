import { useEffect, useState, type FormEvent } from 'react';
import {
  Banknote,
  CheckCircle2,
  Copy,
  CreditCard,
  MapPin,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Store,
  Truck,
} from 'lucide-react';
import type {
  CartItem,
  CustomerProfile,
  DeliveryMethod,
  Order,
  PaymentMethod,
  PixPayloadData,
  Product,
  ShippingOption,
  ShippingQuoteResult,
} from '../types';
import {
  ORDER_DELIVERY_LABELS,
  ORDER_PAYMENT_LABELS,
  ORDER_PAYMENT_METHOD_LABELS,
  apiRequest,
  buildWhatsAppUrl,
  formatBRL,
  formatCep,
  getEffectivePrice,
  type PublicSettings,
} from '../lib/storefront';

interface CheckoutPageProps {
  settings: PublicSettings;
  items: CartItem[];
  products: Product[];
  appliedCoupon: { code: string; discount: number } | null;
  customer: CustomerProfile | null;
  customerToken: string | null;
  onOrderComplete: () => void;
  onNavigate: (path: string) => void;
}

function WhatsAppIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2zm0 18.15h-.01c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.23 8.23 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.22 8.23zm4.52-6.16c-.25-.12-1.47-.72-1.7-.81-.23-.08-.39-.12-.56.13-.17.25-.64.8-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07s.89 2.4 1.01 2.57c.12.17 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.1-.23-.17-.48-.29z" />
    </svg>
  );
}

function PickupGuidanceText() {
  return (
    <div className="space-y-2 text-xs leading-relaxed text-[#4F4B45]">
      <p className="flex items-center gap-2 font-medium text-sm text-[#242321]">
        <Store className="h-4 w-4 text-[#2A7E82] shrink-0" />
        <span>Retirada no local</span>
      </p>
      <p className="font-medium text-[#242321]">Escolheu retirar seu pedido pessoalmente? 💛</p>
      <p>
        Após finalizar a compra, entre em contato conosco pelo WhatsApp para combinar o melhor dia e horário para a retirada.
      </p>
      <p>
        Aguarde nossa confirmação de que seu pedido está pronto antes de se deslocar até o local. Assim, garantimos que tudo esteja preparado para receber você!
      </p>
      <p className="text-[#242321]">Será um prazer entregar seu pedido pessoalmente. ✨</p>
    </div>
  );
}

export function CheckoutPage({
  settings,
  items,
  products,
  appliedCoupon,
  customer,
  customerToken,
  onOrderComplete,
  onNavigate,
}: CheckoutPageProps) {
  const defaultAddr = customer?.addresses.find((a) => a.isDefault) || customer?.addresses[0];

  const [name, setName] = useState(customer?.name || '');
  const [cpf, setCpf] = useState(customer?.cpf || '');
  const [email, setEmail] = useState(customer?.email || '');
  const [phone, setPhone] = useState(customer?.phone || '');
  const [cep, setCep] = useState(defaultAddr?.cep || '');
  const [street, setStreet] = useState(defaultAddr?.street || '');
  const [number, setNumber] = useState(defaultAddr?.number || '');
  const [complement, setComplement] = useState(defaultAddr?.complement || '');
  const [neighborhood, setNeighborhood] = useState(defaultAddr?.neighborhood || '');
  const [city, setCity] = useState(defaultAddr?.city || '');
  const [stateUf, setStateUf] = useState(defaultAddr?.state || '');
  const [notes, setNotes] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('shipping');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [lgpdAccepted, setLgpdAccepted] = useState(false);

  const [cepLoading, setCepLoading] = useState(false);
  const [cepMsg, setCepMsg] = useState('');
  const [shippingQuote, setShippingQuote] = useState<ShippingQuoteResult | null>(null);
  const [selectedShipping, setSelectedShipping] = useState<ShippingOption | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<{ order: Order; pix: PixPayloadData | null } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!settings.pickupEnabled && deliveryMethod === 'pickup') {
      setDeliveryMethod('shipping');
    }
  }, [settings.pickupEnabled, deliveryMethod]);

  const handleDeliveryChange = (next: DeliveryMethod) => {
    setDeliveryMethod(next);
    if (next === 'shipping') {
      if (paymentMethod === 'cash') {
        setPaymentMethod('pix');
      }
    } else {
      setSelectedShipping(null);
      if (paymentMethod === 'credit_card_manual') {
        setPaymentMethod('pix');
      }
    }
  };

  const isPickup = deliveryMethod === 'pickup' && settings.pickupEnabled;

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
      return { ...ci, product, variation, unitPrice, lineTotal: unitPrice * ci.quantity };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const subtotal = Number(detailed.reduce((acc, r) => acc + r.lineTotal, 0).toFixed(2));
  const discount = appliedCoupon ? Math.min(subtotal, appliedCoupon.discount) : 0;
  const shippingCost = isPickup ? 0 : selectedShipping ? selectedShipping.price : 0;
  const total = Math.max(0, subtotal - discount + shippingCost);

  const handleLookupCep = async () => {
    const digits = cep.replace(/\D/g, '');
    if (digits.length !== 8) {
      setCepMsg('Digite 8 números para buscar o CEP.');
      return;
    }
    setCepLoading(true);
    setCepMsg('');
    try {
      const data = await apiRequest<{
        street: string;
        neighborhood: string;
        city: string;
        state: string;
      }>(`/api/cep/${digits}`);
      if (data.street) setStreet(data.street);
      if (data.neighborhood) setNeighborhood(data.neighborhood);
      if (data.city) setCity(data.city);
      if (data.state) setStateUf(data.state);
      setCepMsg('Endereço preenchido automaticamente.');

      const quote = await apiRequest<ShippingQuoteResult>('/api/shipping/calculate', {
        method: 'POST',
        body: JSON.stringify({ cep: digits, items }),
      });
      setShippingQuote(quote);
      setSelectedShipping(quote.options[0] || null);
    } catch (err) {
      setCepMsg(err instanceof Error ? err.message : 'CEP não localizado.');
    } finally {
      setCepLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: Order; pix: PixPayloadData | null }>(
        '/api/orders',
        {
          method: 'POST',
          body: JSON.stringify({
            items,
            customerName: name,
            customerEmail: email,
            customerPhone: phone,
            customerCpf: cpf,
            address: isPickup
              ? {}
              : {
                  cep,
                  street,
                  number,
                  complement,
                  neighborhood,
                  city,
                  state: stateUf,
                },
            couponCode: appliedCoupon?.code || '',
            deliveryMethod: isPickup ? 'pickup' : 'shipping',
            shippingOptionId: isPickup ? null : selectedShipping?.id || null,
            paymentMethod,
            lgpdAccepted,
            notes,
          }),
        },
        customerToken,
      );
      setConfirmed(res);
      onOrderComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar pedido.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyPix = async () => {
    if (!confirmed?.pix?.copyPasteCode) return;
    try {
      await navigator.clipboard.writeText(confirmed.pix.copyPasteCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  if (confirmed) {
    const { order, pix } = confirmed;
    const confirmedIsPickup = (order.deliveryMethod || 'shipping') === 'pickup';
    const pickupWhatsappMsg = `Olá! Fiz um pedido na LUNÉA JOIAS e escolhi a opção de retirada no local. Gostaria de combinar o dia e o horário para retirar. Meu número de pedido é: ${order.code}.`;
    const pickupWhatsappUrl = confirmedIsPickup
      ? buildWhatsAppUrl(settings.whatsappNumber, pickupWhatsappMsg)
      : null;
    const shippingWhatsappUrl = !confirmedIsPickup
      ? buildWhatsAppUrl(
          settings.whatsappNumber,
          `Olá! Acabei de fazer o pedido ${order.code} na Lunéa Joias no valor de ${formatBRL(order.total)}. Gostaria de confirmar o pagamento e combinar o envio.`,
        )
      : null;

    return (
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-14">
        <div className="border border-[#E5DFD5] bg-white p-6 sm:p-10 space-y-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-7 w-7 text-[#2A7E82] shrink-0 mt-0.5" strokeWidth={1.6} />
            <div>
              <p className="text-xs font-medium tracking-[0.12em] text-[#A68B5B]">Pedido registrado</p>
              <h1 className="font-serif text-3xl sm:text-4xl font-medium text-[#242321]">
                Obrigada pela sua compra, {order.customerName.split(' ')[0]}!
              </h1>
              <p className="mt-1 text-sm text-[#68645D] tabular-nums">
                Código do pedido: <strong className="text-[#242321]">{order.code}</strong> · Identificador: {order.txid}
              </p>
            </div>
          </div>

          {/* Payment Instructions */}
          {order.paymentMethod === 'pix' && pix && (
            <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium text-[#242321]">
                <QrCode className="h-4 w-4 text-[#2A7E82]" />
                <span>Instruções de pagamento via PIX</span>
              </div>

              <p className="text-xs leading-relaxed text-[#4F4B45]">{pix.instructions}</p>

              {pix.configured && pix.qrCodeDataUrl && pix.copyPasteCode ? (
                <div className="flex flex-col sm:flex-row items-center gap-6 pt-2">
                  <div className="border border-[#E5DFD5] bg-white p-2 shrink-0">
                    <img
                      src={pix.qrCodeDataUrl}
                      alt={`QR Code PIX do pedido ${order.code}`}
                      className="h-48 w-48"
                    />
                  </div>
                  <div className="flex-1 w-full space-y-3">
                    <div className="text-xs text-[#68645D] space-y-1">
                      <p>Recebedor: <strong className="text-[#242321]">{pix.merchantName}</strong></p>
                      <p>Valor exato: <strong className="text-[#242321] tabular-nums">{formatBRL(order.total)}</strong></p>
                      {pix.keyMasked && <p>Chave ({pix.keyType}): {pix.keyMasked}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-medium text-[#68645D]">PIX Copia e Cola</label>
                      <textarea
                        readOnly
                        rows={3}
                        value={pix.copyPasteCode}
                        className="w-full border border-[#E5DFD5] bg-white p-2.5 text-[11px] font-mono text-[#242321]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyPix}
                      className="inline-flex items-center gap-1.5 bg-[#2A7E82] px-4 py-2 text-xs font-medium text-white hover:bg-[#21666A]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copied ? 'Código copiado!' : 'Copiar código PIX'}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs font-medium text-[#A68B5B]">
                  Status atual: Aguardando instruções / confirmação manual pela loja.
                </p>
              )}
            </div>
          )}

          {order.paymentMethod === 'credit_card_manual' && (
            <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-5 text-xs leading-relaxed text-[#4F4B45]">
              <p className="font-medium text-[#242321] mb-1">Pagamento via cartão de crédito</p>
              <p>{settings.creditCardInstructions}</p>
            </div>
          )}

          {order.paymentMethod === 'cash' && (
            <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-5 space-y-1.5 text-xs leading-relaxed text-[#4F4B45]">
              <div className="flex items-center gap-2 text-sm font-medium text-[#242321]">
                <Banknote className="h-4 w-4 text-[#2A7E82]" />
                <span>Pagamento em dinheiro no momento da retirada.</span>
              </div>
              <p>
                Status atual: <strong className="text-[#A68B5B]">{ORDER_PAYMENT_LABELS[order.paymentStatus]}</strong>. O pagamento será confirmado pela loja após o recebimento presencial no ato da retirada.
              </p>
            </div>
          )}

          {/* Receipt summary */}
          <div className="border-t border-[#E5DFD5] pt-5 space-y-3">
            <h2 className="font-serif text-2xl font-medium text-[#242321]">Resumo do pedido</h2>
            <p className="text-xs text-[#68645D]">
              Entrega: <strong className="text-[#242321]">{ORDER_DELIVERY_LABELS[order.deliveryMethod || 'shipping']}</strong> · Pagamento: <strong className="text-[#242321]">{ORDER_PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}</strong>
            </p>
            <ul className="divide-y divide-[#E5DFD5] text-sm">
              {order.items.map((item) => (
                <li key={`${item.productId}::${item.variationId || ''}`} className="flex justify-between gap-3 py-2">
                  <span className="text-[#4F4B45]">
                    {item.quantity}x {item.name}
                    {item.variationLabel ? ` (${item.variationLabel})` : ''}
                    {(item.variationSku || item.sku) && (
                      <span className="ml-1.5 font-mono text-[10px] text-[#68645D]">
                        {item.variationSku || item.sku}
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums text-[#242321] shrink-0">{formatBRL(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <div className="border-t border-[#E5DFD5] pt-3 space-y-1 text-sm tabular-nums">
              <div className="flex justify-between text-[#68645D]">
                <span>Subtotal</span>
                <span>{formatBRL(order.subtotal)}</span>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between text-[#21666A]">
                  <span>Desconto {order.couponCode ? `(${order.couponCode})` : ''}</span>
                  <span>-{formatBRL(order.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#68645D]">
                <span>Frete</span>
                <span>
                  {confirmedIsPickup
                    ? 'R$ 0,00 (Retirada no local)'
                    : order.shippingCost !== null
                      ? formatBRL(order.shippingCost)
                      : 'A combinar com a loja'}
                </span>
              </div>
              <div className="flex justify-between pt-2 text-base font-medium text-[#242321]">
                <span>Total</span>
                <span>{formatBRL(order.total)}</span>
              </div>
            </div>
          </div>

          {confirmedIsPickup ? (
            <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-5 sm:p-6 space-y-4">
              <PickupGuidanceText />

              {pickupWhatsappUrl ? (
                <a
                  href={pickupWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2.5 bg-[#2A7E82] px-5 py-3 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-[#21666A]"
                >
                  <WhatsAppIcon className="h-4 w-4 shrink-0" />
                  <span>Combinar retirada pelo WhatsApp</span>
                </a>
              ) : (
                <p className="text-[11px] text-[#A68B5B]">
                  O número oficial de WhatsApp da loja ainda não foi cadastrado no painel administrativo.
                </p>
              )}

              <div className="border-t border-[#E5DFD5] pt-3 text-xs text-[#4F4B45] space-y-1">
                {order.pickupSnapshot?.address ? (
                  <p>Endereço: <strong className="text-[#242321]">{order.pickupSnapshot.address}</strong></p>
                ) : (
                  <p>O endereço exato de retirada será confirmado pela loja após o contato.</p>
                )}
                {order.pickupSnapshot?.hours ? (
                  <p>Dias e horários: <strong className="text-[#242321]">{order.pickupSnapshot.hours}</strong></p>
                ) : (
                  <p>Os dias e horários disponíveis serão combinados diretamente com a loja.</p>
                )}
                {order.pickupSnapshot?.instructions && <p>{order.pickupSnapshot.instructions}</p>}
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#68645D]">
              <p className="font-medium text-[#242321] mb-1">Endereço de entrega</p>
              <p>
                {order.address.street}, {order.address.number}
                {order.address.complement ? ` — ${order.address.complement}` : ''} · {order.address.neighborhood}
              </p>
              <p>
                {order.address.city}/{order.address.state} · CEP {formatCep(order.address.cep)}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {shippingWhatsappUrl && (
              <a
                href={shippingWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-[#2A7E82] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#21666A]"
              >
                <MessageCircle className="h-4 w-4" />
                Enviar comprovante pelo WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={() => onNavigate('/catalogo')}
              className="border border-[#E5DFD5] px-5 py-2.5 text-xs font-medium text-[#242321] hover:border-[#242321]"
            >
              Continuar comprando
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (detailed.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="font-serif text-3xl text-[#242321]">Seu carrinho está vazio</h1>
        <p className="mt-2 text-sm text-[#68645D]">Adicione suas peças favoritas antes de finalizar a compra.</p>
        <button
          type="button"
          onClick={() => onNavigate('/catalogo')}
          className="mt-6 bg-[#2A7E82] px-6 py-3 text-sm font-medium text-white hover:bg-[#21666A]"
        >
          Ir para o catálogo
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
      <div className="mb-10 border-b border-[#E5DFD5] pb-6">
        <p className="text-xs font-medium tracking-[0.12em] text-[#A68B5B] mb-1">
          Finalização segura
        </p>
        <h1 className="font-serif text-4xl font-medium text-[#242321]">Finalizar pedido</h1>
        <p className="mt-1.5 text-sm text-[#68645D]">
          Você não precisa criar uma conta para comprar.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-10">
        <div className="space-y-8">
          {/* Customer Details */}
          <section className="border border-[#E5DFD5] bg-white p-6 space-y-4">
            <h2 className="font-serif text-2xl font-medium text-[#242321]">1. Seus dados</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#4F4B45] mb-1">Nome completo *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4F4B45] mb-1">E-mail *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4F4B45] mb-1">Telefone / WhatsApp *</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(00) 00000-0000"
                  className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#4F4B45] mb-1">
                  CPF (opcional — necessário apenas se solicitado pela transportadora/nota)
                </label>
                <input
                  type="text"
                  value={cpf}
                  onChange={(e) => setCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  maxLength={14}
                  className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm tabular-nums focus:border-[#2A7E82] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Delivery Modality & Address / Pickup Details */}
          <section className="border border-[#E5DFD5] bg-white p-6 space-y-5">
            <h2 className="font-serif text-2xl font-medium text-[#242321]">2. Modalidade de entrega</h2>

            <div className="space-y-3">
              <label
                className={`flex items-start gap-3 border p-4 cursor-pointer transition-colors ${
                  !isPickup ? 'border-[#2A7E82] bg-[#EAF3F3]/35' : 'border-[#E5DFD5]'
                }`}
              >
                <input
                  type="radio"
                  name="deliveryMethod"
                  value="shipping"
                  checked={!isPickup}
                  onChange={() => handleDeliveryChange('shipping')}
                  className="mt-1 accent-[#2A7E82]"
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-[#242321]">
                    <Truck className="h-4 w-4 text-[#2A7E82]" />
                    <span>Entrega pelos Correios ou transportadora</span>
                  </div>
                  <p className="mt-1 text-xs text-[#68645D] leading-relaxed">
                    Para outras cidades ou clientes locais que preferirem receber em casa, com cálculo de frete, prazo estimado e código de rastreamento após o envio.
                  </p>
                </div>
              </label>

              {settings.pickupEnabled && (
                <label
                  className={`flex items-start gap-3 border p-4 cursor-pointer transition-colors ${
                    isPickup ? 'border-[#2A7E82] bg-[#EAF3F3]/35' : 'border-[#E5DFD5]'
                  }`}
                >
                  <input
                    type="radio"
                    name="deliveryMethod"
                    value="pickup"
                    checked={isPickup}
                    onChange={() => handleDeliveryChange('pickup')}
                    className="mt-1 accent-[#2A7E82]"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2 text-sm font-medium text-[#242321]">
                      <span className="flex items-center gap-2">
                        <Store className="h-4 w-4 text-[#2A7E82]" />
                        <span>Retirar no local</span>
                      </span>
                      <span className="text-xs font-medium text-[#21666A]">Sem frete</span>
                    </div>
                    <p className="mt-1 text-xs text-[#68645D] leading-relaxed">
                      Prefere retirar seu pedido pessoalmente? Escolha a opção Retirada no local e combine a melhor forma de receber sua encomenda.
                    </p>
                  </div>
                </label>
              )}
            </div>

            {isPickup ? (
              <div className="border-t border-[#E5DFD5] pt-5 space-y-4">
                <div className="bg-[#FAF8F4] border border-[#E5DFD5] p-5 space-y-4">
                  <PickupGuidanceText />

                  {(() => {
                    const preOrderPickupUrl = buildWhatsAppUrl(
                      settings.whatsappNumber,
                      'Olá! Estou finalizando um pedido na LUNÉA JOIAS e escolhi a opção de retirada no local. Gostaria de combinar o dia e o horário para retirar.',
                    );
                    return preOrderPickupUrl ? (
                      <div className="space-y-1.5">
                        <a
                          href={preOrderPickupUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex w-full sm:w-auto items-center justify-center gap-2.5 bg-[#2A7E82] px-5 py-2.5 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-[#21666A]"
                        >
                          <WhatsAppIcon className="h-4 w-4 shrink-0" />
                          <span>Combinar retirada pelo WhatsApp</span>
                        </a>
                        <p className="text-[11px] text-[#68645D]">
                          Ao finalizar o pedido abaixo, este botão também preencherá automaticamente o seu número de pedido.
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#A68B5B]">
                        O WhatsApp oficial da loja ainda não foi cadastrado no painel administrativo.
                      </p>
                    );
                  })()}

                  <div className="border-t border-[#E5DFD5] pt-3 space-y-1.5 text-xs leading-relaxed text-[#4F4B45]">
                    <div className="flex items-center gap-2 font-medium text-[#242321]">
                      <MapPin className="h-4 w-4 text-[#2A7E82]" />
                      <span>Endereço e horário de retirada</span>
                    </div>
                    <p>
                      <strong className="text-[#242321]">Endereço:</strong>{' '}
                      {settings.pickupAddress.trim() || 'Será informado pela loja após a confirmação do pedido.'}
                    </p>
                    <p>
                      <strong className="text-[#242321]">Dias e horários:</strong>{' '}
                      {settings.pickupHours.trim() || 'A combinar diretamente com a loja após o registro do pedido.'}
                    </p>
                    {settings.pickupInstructions.trim() && (
                      <p>
                        <strong className="text-[#242321]">Orientações:</strong> {settings.pickupInstructions}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="border-t border-[#E5DFD5] pt-5 grid grid-cols-1 sm:grid-cols-6 gap-4">
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-[#4F4B45] mb-1">CEP *</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required={!isPickup}
                        inputMode="numeric"
                        value={formatCep(cep)}
                        onChange={(e) => setCep(e.target.value)}
                        placeholder="00000-000"
                        maxLength={9}
                        className="flex-1 border border-[#E5DFD5] px-3.5 py-2.5 text-sm tabular-nums focus:border-[#2A7E82] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleLookupCep}
                        disabled={cepLoading}
                        className="border border-[#E5DFD5] bg-[#F3EFE8] px-4 text-xs font-medium text-[#242321] hover:border-[#2A7E82]"
                      >
                        {cepLoading ? '...' : 'Buscar CEP'}
                      </button>
                    </div>
                    {cepMsg && <p className="mt-1 text-[11px] text-[#68645D]">{cepMsg}</p>}
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-xs font-medium text-[#4F4B45] mb-1">Endereço *</label>
                    <input
                      type="text"
                      required={!isPickup}
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#4F4B45] mb-1">Número *</label>
                    <input
                      type="text"
                      required={!isPickup}
                      value={number}
                      onChange={(e) => setNumber(e.target.value)}
                      className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-[#4F4B45] mb-1">Complemento</label>
                    <input
                      type="text"
                      value={complement}
                      onChange={(e) => setComplement(e.target.value)}
                      className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-[#4F4B45] mb-1">Bairro *</label>
                    <input
                      type="text"
                      required={!isPickup}
                      value={neighborhood}
                      onChange={(e) => setNeighborhood(e.target.value)}
                      className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-xs font-medium text-[#4F4B45] mb-1">Cidade *</label>
                    <input
                      type="text"
                      required={!isPickup}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#4F4B45] mb-1">Estado (UF) *</label>
                    <input
                      type="text"
                      required={!isPickup}
                      maxLength={2}
                      value={stateUf}
                      onChange={(e) => setStateUf(e.target.value.toUpperCase())}
                      placeholder="SP"
                      className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm uppercase focus:border-[#2A7E82] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Shipping options */}
                <div className="border-t border-[#E5DFD5] pt-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#242321] mb-2">
                    <Truck className="h-4 w-4 text-[#2A7E82]" />
                    <span>Envio e frete</span>
                  </div>
                  {shippingQuote && shippingQuote.options.length > 0 ? (
                    <div className="space-y-2">
                      {shippingQuote.options.map((opt) => (
                        <label
                          key={opt.id}
                          className={`flex items-center justify-between border p-3 text-xs cursor-pointer ${
                            selectedShipping?.id === opt.id
                              ? 'border-[#2A7E82] bg-[#EAF3F3]/40'
                              : 'border-[#E5DFD5]'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="shippingOpt"
                              checked={selectedShipping?.id === opt.id}
                              onChange={() => setSelectedShipping(opt)}
                              className="accent-[#2A7E82]"
                            />
                            <span>
                              <strong>{opt.carrier} — {opt.service}</strong> · até {opt.deliveryDays} dias úteis
                            </span>
                          </span>
                          <span className="font-medium tabular-nums">{formatBRL(opt.price)}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#68645D] bg-[#F3EFE8] p-3 leading-relaxed">
                      {shippingQuote?.message ||
                        'Cálculo automático de frete indisponível até que a integração Melhor Envio/Correios seja configurada. Você pode finalizar seu pedido agora e combinar o envio com a loja.'}
                    </p>
                  )}
                </div>
              </>
            )}
          </section>

          {/* Payment Method */}
          <section className="border border-[#E5DFD5] bg-white p-6 space-y-4">
            <h2 className="font-serif text-2xl font-medium text-[#242321]">3. Forma de pagamento</h2>
            <label
              className={`flex items-start gap-3 border p-4 cursor-pointer ${
                paymentMethod === 'pix' ? 'border-[#2A7E82] bg-[#EAF3F3]/35' : 'border-[#E5DFD5]'
              }`}
            >
              <input
                type="radio"
                name="paymentMethod"
                value="pix"
                checked={paymentMethod === 'pix'}
                onChange={() => setPaymentMethod('pix')}
                className="mt-1 accent-[#2A7E82]"
              />
              <div>
                <div className="flex items-center gap-2 text-sm font-medium text-[#242321]">
                  <QrCode className="h-4 w-4 text-[#2A7E82]" />
                  <span>
                    {isPickup ? 'PIX (pagamento antecipado)' : 'PIX (preferencial · sem comissão de plataforma)'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#68645D] leading-relaxed">
                  {settings.pixConfigured
                    ? 'Ao confirmar o pedido, exibiremos o QR Code e o código PIX Copia e Cola com o identificador do pedido. A confirmação é feita manualmente pela loja.'
                    : 'Seu pedido será registrado e exibirá as orientações para receber os dados do PIX e realizar a confirmação manual.'}
                </p>
              </div>
            </label>

            {isPickup && (
              <label
                className={`flex items-start gap-3 border p-4 cursor-pointer ${
                  paymentMethod === 'cash' ? 'border-[#2A7E82] bg-[#EAF3F3]/35' : 'border-[#E5DFD5]'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="cash"
                  checked={paymentMethod === 'cash'}
                  onChange={() => setPaymentMethod('cash')}
                  className="mt-1 accent-[#2A7E82]"
                />
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-[#242321]">
                    <Banknote className="h-4 w-4 text-[#2A7E82]" />
                    <span>Dinheiro</span>
                  </div>
                  <p className="mt-1 text-xs text-[#68645D] leading-relaxed">
                    Pagamento em dinheiro no momento da retirada. O pedido será registrado como aguardando pagamento até a confirmação pela loja no recebimento presencial.
                  </p>
                </div>
              </label>
            )}

            {!isPickup && settings.creditCardEnabled && (
              <label
                className={`flex items-start gap-3 border p-4 cursor-pointer ${
                  paymentMethod === 'credit_card_manual'
                    ? 'border-[#2A7E82] bg-[#EAF3F3]/35'
                    : 'border-[#E5DFD5]'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="credit_card_manual"
                  checked={paymentMethod === 'credit_card_manual'}
                  onChange={() => setPaymentMethod('credit_card_manual')}
                  className="mt-1 accent-[#2A7E82]"
                />
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-[#242321]">
                    <CreditCard className="h-4 w-4 text-[#A68B5B]" />
                    <span>Cartão de crédito</span>
                  </div>
                  <p className="mt-1 text-xs text-[#68645D] leading-relaxed">
                    {settings.creditCardInstructions}
                  </p>
                </div>
              </label>
            )}

            <div>
              <label className="block text-xs font-medium text-[#4F4B45] mb-1">
                Observações do pedido (opcional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: é para presente, preferência de horário..."
                className="w-full border border-[#E5DFD5] px-3.5 py-2 text-sm focus:border-[#2A7E82] focus:outline-none"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#68645D] cursor-pointer">
              <input
                type="checkbox"
                required
                checked={lgpdAccepted}
                onChange={(e) => setLgpdAccepted(e.target.checked)}
                className="mt-0.5 accent-[#2A7E82]"
              />
              <span>
                Li e concordo com a{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('/pagina/politica-privacidade')}
                  className="underline hover:text-[#2A7E82]"
                >
                  Política de Privacidade
                </button>{' '}
                e autorizo o uso dos dados apenas para processamento e entrega deste pedido (LGPD).
              </span>
            </label>
          </section>
        </div>

        {/* Order Summary Sidebar */}
        <aside className="border border-[#E5DFD5] bg-white p-6 space-y-5 self-start lg:sticky lg:top-24">
          <h2 className="font-serif text-2xl font-medium text-[#242321]">Resumo</h2>
          <ul className="divide-y divide-[#E5DFD5] text-sm">
            {detailed.map((row) => (
              <li key={`${row.productId}::${row.variationId || ''}`} className="flex justify-between gap-3 py-2.5">
                <span className="text-[#4F4B45]">
                  {row.quantity}x {row.product.name}
                  {row.variation ? ` (${row.variation.label})` : ''}
                  {(row.variation?.sku || row.product.sku) && (
                    <span className="block font-mono text-[10px] text-[#68645D]">
                      {row.variation?.sku || row.product.sku}
                    </span>
                  )}
                </span>
                <span className="tabular-nums text-[#242321] shrink-0">
                  {formatBRL(row.lineTotal)}
                </span>
              </li>
            ))}
          </ul>

          <div className="border-t border-[#E5DFD5] pt-3 space-y-1.5 text-sm tabular-nums">
            <div className="flex justify-between text-[#68645D]">
              <span>Subtotal</span>
              <span>{formatBRL(subtotal)}</span>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-[#21666A]">
                <span>Cupom {appliedCoupon?.code}</span>
                <span>-{formatBRL(discount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#68645D]">
              <span>Frete</span>
              <span>
                {isPickup
                  ? 'R$ 0,00 (Retirada no local)'
                  : selectedShipping
                    ? formatBRL(selectedShipping.price)
                    : 'A combinar'}
              </span>
            </div>
            <div className="flex justify-between border-t border-[#E5DFD5] pt-2.5 text-base font-medium text-[#242321]">
              <span>Total</span>
              <span>{formatBRL(total)}</span>
            </div>
          </div>

          {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-3">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-[#2A7E82] py-3.5 text-sm font-medium text-white transition-colors hover:bg-[#21666A] disabled:opacity-50"
          >
            {submitting ? 'Registrando pedido...' : 'Confirmar pedido'}
          </button>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#68645D]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#2A7E82]" />
            Pagamento confirmado com segurança pela loja
          </p>
        </aside>
      </form>
    </div>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { Heart, LogOut, MapPin, Package, Plus, Trash2, User } from 'lucide-react';
import type { CustomerProfile, Order, Product } from '../types';
import {
  ORDER_DELIVERY_LABELS,
  ORDER_FULFILLMENT_LABELS,
  ORDER_PAYMENT_LABELS,
  ORDER_PAYMENT_METHOD_LABELS,
  apiRequest,
  formatBRL,
  formatCep,
} from '../lib/storefront';
import { ProductCard } from './ProductCard';

interface AccountPageProps {
  customer: CustomerProfile | null;
  customerToken: string | null;
  products: Product[];
  favorites: string[];
  initialTab?: string;
  onAuthSuccess: (token: string, customer: CustomerProfile) => void;
  onLogout: () => void;
  onCustomerUpdate: (customer: CustomerProfile) => void;
  onToggleFavorite: (productId: string) => void;
  onQuickView: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onOpenProduct: (slug: string) => void;
}

type Tab = 'pedidos' | 'dados' | 'enderecos' | 'favoritos';
type AuthMode = 'login' | 'register' | 'forgot';

export function AccountPage({
  customer,
  customerToken,
  products,
  favorites,
  initialTab,
  onAuthSuccess,
  onLogout,
  onCustomerUpdate,
  onToggleFavorite,
  onQuickView,
  onAddToCart,
  onOpenProduct,
}: AccountPageProps) {
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [tab, setTab] = useState<Tab>((initialTab as Tab) || 'pedidos');
  const [orders, setOrders] = useState<Order[]>([]);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // Auth form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  // Profile fields
  const [profName, setProfName] = useState(customer?.name || '');
  const [profPhone, setProfPhone] = useState(customer?.phone || '');
  const [profCpf, setProfCpf] = useState(customer?.cpf || '');

  // New address fields
  const [addrLabel, setAddrLabel] = useState('');
  const [addrCep, setAddrCep] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrNumber, setAddrNumber] = useState('');
  const [addrComp, setAddrComp] = useState('');
  const [addrNeigh, setAddrNeigh] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('');

  useEffect(() => {
    if (initialTab === 'favoritos' || initialTab === 'pedidos' || initialTab === 'dados' || initialTab === 'enderecos') {
      setTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (customer) {
      setProfName(customer.name);
      setProfPhone(customer.phone);
      setProfCpf(customer.cpf || '');
    }
  }, [customer]);

  useEffect(() => {
    if (!customerToken) return;
    apiRequest<{ customer: CustomerProfile; orders: Order[] }>(
      '/api/customer/me',
      {},
      customerToken,
    )
      .then((res) => {
        onCustomerUpdate(res.customer);
        setOrders(res.orders);
      })
      .catch(() => {
        // ignore
      });
  }, [customerToken]);

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    setMsg('');
    setLoading(true);
    try {
      if (authMode === 'login') {
        const res = await apiRequest<{ token: string; customer: CustomerProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onAuthSuccess(res.token, res.customer);
      } else if (authMode === 'register') {
        const res = await apiRequest<{ token: string; customer: CustomerProfile }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, phone, password }),
        });
        onAuthSuccess(res.token, res.customer);
      } else {
        const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setMsg(res.message);
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro na autenticação.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    setMsg('');
    setErrMsg('');
    try {
      const res = await apiRequest<{ customer: CustomerProfile }>(
        '/api/customer/me',
        {
          method: 'PUT',
          body: JSON.stringify({ name: profName, phone: profPhone, cpf: profCpf }),
        },
        customerToken,
      );
      onCustomerUpdate(res.customer);
      setMsg('Dados atualizados com sucesso.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao atualizar dados.');
    }
  };

  const handleAddAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    setMsg('');
    setErrMsg('');
    try {
      const res = await apiRequest<{ customer: CustomerProfile }>(
        '/api/customer/addresses',
        {
          method: 'POST',
          body: JSON.stringify({
            label: addrLabel || 'Casa',
            cep: addrCep,
            street: addrStreet,
            number: addrNumber,
            complement: addrComp,
            neighborhood: addrNeigh,
            city: addrCity,
            state: addrState,
          }),
        },
        customerToken,
      );
      onCustomerUpdate(res.customer);
      setAddrLabel('');
      setAddrCep('');
      setAddrStreet('');
      setAddrNumber('');
      setAddrComp('');
      setAddrNeigh('');
      setAddrCity('');
      setAddrState('');
      setMsg('Endereço salvo.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erro ao salvar endereço.');
    }
  };

  const handleDeleteAddress = async (id: string) => {
    if (!customerToken) return;
    try {
      const res = await apiRequest<{ customer: CustomerProfile }>(
        `/api/customer/addresses/${id}`,
        { method: 'DELETE' },
        customerToken,
      );
      onCustomerUpdate(res.customer);
    } catch {
      // ignore
    }
  };

  const favoriteProducts = products.filter((p) => favorites.includes(p.id));

  if (!customer) {
    return (
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
          <div className="border border-[#E5DFD5] bg-white p-6 sm:p-8 space-y-6">
            <div>
              <p className="text-xs font-medium tracking-[0.12em] text-[#A68B5B] mb-1">Área do cliente</p>
              <h1 className="font-serif text-3xl sm:text-4xl font-medium text-[#242321]">
                {authMode === 'login' ? 'Entrar na minha conta' : authMode === 'register' ? 'Criar minha conta' : 'Recuperar senha'}
              </h1>
            </div>

            <div className="inline-flex border border-[#E5DFD5] bg-[#F3EFE8] p-1">
              <button
                type="button"
                onClick={() => { setAuthMode('login'); setErrMsg(''); setMsg(''); }}
                className={`px-4 py-1.5 text-xs font-medium ${authMode === 'login' ? 'bg-white text-[#242321]' : 'text-[#68645D]'}`}
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode('register'); setErrMsg(''); setMsg(''); }}
                className={`px-4 py-1.5 text-xs font-medium ${authMode === 'register' ? 'bg-white text-[#242321]' : 'text-[#68645D]'}`}
              >
                Criar conta
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode('forgot'); setErrMsg(''); setMsg(''); }}
                className={`px-4 py-1.5 text-xs font-medium ${authMode === 'forgot' ? 'bg-white text-[#242321]' : 'text-[#68645D]'}`}
              >
                Esqueci a senha
              </button>
            </div>

            <form onSubmit={handleAuth} className="space-y-4">
              {authMode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#4F4B45] mb-1">Nome completo</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#4F4B45] mb-1">Telefone / WhatsApp</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-[#4F4B45] mb-1">E-mail</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                />
              </div>

              {authMode !== 'forgot' && (
                <div>
                  <label className="block text-xs font-medium text-[#4F4B45] mb-1">Senha</label>
                  <input
                    type="password"
                    required
                    minLength={authMode === 'register' ? 6 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
                  />
                </div>
              )}

              {errMsg && <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5">{errMsg}</p>}
              {msg && <p className="text-xs text-[#21666A] bg-[#EAF3F3] border border-[#2A7E82]/25 p-2.5 leading-relaxed">{msg}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[#2A7E82] py-3 text-sm font-medium text-white hover:bg-[#21666A] disabled:opacity-50"
              >
                {loading
                  ? 'Processando...'
                  : authMode === 'login'
                    ? 'Entrar'
                    : authMode === 'register'
                      ? 'Cadastrar'
                      : 'Solicitar recuperação'}
              </button>
            </form>
          </div>

          {/* Always accessible Favorites even without login */}
          <div className="space-y-5">
            <h2 className="font-serif text-3xl font-medium text-[#242321]">
              Seus favoritos ({favoriteProducts.length})
            </h2>
            {favoriteProducts.length === 0 ? (
              <p className="text-sm text-[#68645D]">
                Salve as joias que você mais gosta clicando no coração em qualquer produto.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {favoriteProducts.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    isFavorite
                    onToggleFavorite={onToggleFavorite}
                    onQuickView={onQuickView}
                    onAddToCart={onAddToCart}
                    onOpenProduct={onOpenProduct}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5DFD5] pb-6 mb-8">
        <div>
          <p className="text-xs font-medium tracking-[0.12em] text-[#A68B5B] mb-1">Área do cliente</p>
          <h1 className="font-serif text-4xl font-medium text-[#242321]">
            Olá, {customer.name.split(' ')[0]}
          </h1>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 border border-[#E5DFD5] bg-white px-4 py-2 text-xs font-medium text-[#68645D] hover:text-[#242321]"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sair
        </button>
      </div>

      <div className="flex flex-wrap gap-2 mb-8">
        {[
          { id: 'pedidos', label: 'Meus pedidos', icon: Package },
          { id: 'dados', label: 'Meus dados', icon: User },
          { id: 'enderecos', label: 'Endereços', icon: MapPin },
          { id: 'favoritos', label: `Favoritos (${favoriteProducts.length})`, icon: Heart },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => { setTab(item.id as Tab); setMsg(''); setErrMsg(''); }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border transition-colors ${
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

      {msg && <p className="mb-5 text-xs text-[#21666A] bg-[#EAF3F3] border border-[#2A7E82]/25 p-3">{msg}</p>}
      {errMsg && <p className="mb-5 text-xs text-red-700 bg-red-50 border border-red-200 p-3">{errMsg}</p>}

      {tab === 'pedidos' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="border border-[#E5DFD5] bg-white p-10 text-center text-sm text-[#68645D]">
              Você ainda não realizou nenhum pedido com esta conta.
            </div>
          ) : (
            orders.map((order) => {
              const isPickup = (order.deliveryMethod || 'shipping') === 'pickup';
              return (
                <div key={order.id} className="border border-[#E5DFD5] bg-white p-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DFD5]/70 pb-3">
                    <div>
                      <p className="font-serif text-xl font-medium text-[#242321] tabular-nums">{order.code}</p>
                      <p className="text-xs text-[#68645D]">
                        {new Date(order.createdAt).toLocaleDateString('pt-BR')} · {ORDER_DELIVERY_LABELS[isPickup ? 'pickup' : 'shipping']} · {ORDER_PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}
                      </p>
                      <p className="text-xs text-[#68645D] mt-0.5">
                        {ORDER_PAYMENT_LABELS[order.paymentStatus]} · {ORDER_FULFILLMENT_LABELS[order.fulfillmentStatus] || order.fulfillmentStatus}
                      </p>
                    </div>
                    <span className="text-base font-medium tabular-nums">{formatBRL(order.total)}</span>
                  </div>
                  <ul className="text-xs text-[#4F4B45] space-y-1">
                    {order.items.map((item) => (
                      <li key={item.productId}>
                        {item.quantity}x {item.name} — {formatBRL(item.lineTotal)}
                      </li>
                    ))}
                  </ul>
                  {isPickup ? (
                    <div className="border-t border-[#E5DFD5]/60 pt-2 text-xs text-[#68645D] space-y-0.5">
                      <p className="font-medium text-[#242321]">Retirada no local (sem frete)</p>
                      {order.pickupSnapshot?.address ? (
                        <p>Endereço: {order.pickupSnapshot.address}</p>
                      ) : (
                        <p>Endereço e horários serão informados pela loja.</p>
                      )}
                      {order.pickupSnapshot?.hours && <p>Horários: {order.pickupSnapshot.hours}</p>}
                    </div>
                  ) : (
                    order.trackingCode && (
                      <p className="text-xs font-medium text-[#2A7E82]">
                        Código de rastreamento: <span className="font-mono">{order.trackingCode}</span>
                      </p>
                    )
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'dados' && (
        <form onSubmit={handleSaveProfile} className="max-w-xl border border-[#E5DFD5] bg-white p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#4F4B45] mb-1">Nome completo</label>
            <input
              type="text"
              required
              value={profName}
              onChange={(e) => setProfName(e.target.value)}
              className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4F4B45] mb-1">E-mail</label>
            <input
              type="email"
              disabled
              value={customer.email}
              className="w-full border border-[#E5DFD5] bg-[#F3EFE8] px-3.5 py-2.5 text-sm text-[#68645D]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4F4B45] mb-1">Telefone</label>
              <input
                type="tel"
                value={profPhone}
                onChange={(e) => setProfPhone(e.target.value)}
                className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm focus:border-[#2A7E82] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4F4B45] mb-1">CPF</label>
              <input
                type="text"
                value={profCpf}
                onChange={(e) => setProfCpf(e.target.value)}
                className="w-full border border-[#E5DFD5] px-3.5 py-2.5 text-sm tabular-nums focus:border-[#2A7E82] focus:outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            className="bg-[#2A7E82] px-6 py-2.5 text-xs font-medium text-white hover:bg-[#21666A]"
          >
            Salvar alterações
          </button>
        </form>
      )}

      {tab === 'enderecos' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-4">
            {customer.addresses.length === 0 ? (
              <p className="text-sm text-[#68645D]">Nenhum endereço salvo ainda.</p>
            ) : (
              customer.addresses.map((addr) => (
                <div key={addr.id} className="border border-[#E5DFD5] bg-white p-5 flex justify-between gap-4">
                  <div className="text-xs leading-relaxed text-[#4F4B45]">
                    <p className="font-medium text-sm text-[#242321] mb-1">
                      {addr.label} {addr.isDefault ? '· Principal' : ''}
                    </p>
                    <p>{addr.street}, {addr.number} {addr.complement ? `— ${addr.complement}` : ''}</p>
                    <p>{addr.neighborhood} · {addr.city}/{addr.state}</p>
                    <p>CEP {formatCep(addr.cep)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAddress(addr.id)}
                    aria-label="Excluir endereço"
                    className="text-[#68645D] hover:text-red-700 self-start"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddAddress} className="border border-[#E5DFD5] bg-white p-6 space-y-3">
            <h3 className="font-serif text-2xl font-medium text-[#242321] flex items-center gap-2">
              <Plus className="h-4 w-4 text-[#2A7E82]" />
              Novo endereço
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <input placeholder="Identificação (ex: Casa)" value={addrLabel} onChange={(e) => setAddrLabel(e.target.value)} className="border border-[#E5DFD5] px-3 py-2 text-xs" />
              <input required placeholder="CEP" value={formatCep(addrCep)} onChange={(e) => setAddrCep(e.target.value)} maxLength={9} className="border border-[#E5DFD5] px-3 py-2 text-xs tabular-nums" />
              <input required placeholder="Rua / Avenida" value={addrStreet} onChange={(e) => setAddrStreet(e.target.value)} className="col-span-2 border border-[#E5DFD5] px-3 py-2 text-xs" />
              <input required placeholder="Número" value={addrNumber} onChange={(e) => setAddrNumber(e.target.value)} className="border border-[#E5DFD5] px-3 py-2 text-xs" />
              <input placeholder="Complemento" value={addrComp} onChange={(e) => setAddrComp(e.target.value)} className="border border-[#E5DFD5] px-3 py-2 text-xs" />
              <input required placeholder="Bairro" value={addrNeigh} onChange={(e) => setAddrNeigh(e.target.value)} className="col-span-2 border border-[#E5DFD5] px-3 py-2 text-xs" />
              <input required placeholder="Cidade" value={addrCity} onChange={(e) => setAddrCity(e.target.value)} className="border border-[#E5DFD5] px-3 py-2 text-xs" />
              <input required placeholder="UF" maxLength={2} value={addrState} onChange={(e) => setAddrState(e.target.value.toUpperCase())} className="border border-[#E5DFD5] px-3 py-2 text-xs uppercase" />
            </div>
            <button type="submit" className="bg-[#242321] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#2A7E82]">
              Salvar endereço
            </button>
          </form>
        </div>
      )}

      {tab === 'favoritos' && (
        favoriteProducts.length === 0 ? (
          <p className="text-sm text-[#68645D]">Você ainda não salvou nenhuma peça nos favoritos.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {favoriteProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                isFavorite
                onToggleFavorite={onToggleFavorite}
                onQuickView={onQuickView}
                onAddToCart={onAddToCart}
                onOpenProduct={onOpenProduct}
              />
            ))}
          </div>
        )
      )}
    </div>
  );
}

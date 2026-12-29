import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Heart,
  Instagram,
  Menu,
  MessageCircle,
  Search,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import type { PublicSettings } from '../lib/storefront';
import { buildWhatsAppUrl } from '../lib/storefront';
import { MoonStarMark } from './BrandMark';

interface LayoutProps {
  settings: PublicSettings;
  currentPath: string;
  cartCount: number;
  favoritesCount: number;
  onNavigate: (path: string) => void;
  onOpenCart: () => void;
  onSearch: (query: string) => void;
  children: ReactNode;
}

export function Layout({
  settings,
  currentPath,
  cartCount,
  favoritesCount,
  onNavigate,
  onOpenCart,
  onSearch,
  children,
}: LayoutProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [announcementIdx, setAnnouncementIdx] = useState(0);

  const messages =
    settings.announcementMessages && settings.announcementMessages.length > 0
      ? settings.announcementMessages
      : [
          'Conheça nossa coleção de prata 925',
          'Embalagem especial em todos os pedidos',
          'Compre com segurança',
        ];

  useEffect(() => {
    if (messages.length <= 1) return;
    const timer = window.setInterval(() => {
      setAnnouncementIdx((prev) => (prev + 1) % messages.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [messages.length]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(searchTerm.trim());
    setSearchOpen(false);
    setMobileMenuOpen(false);
  };

  const navItems = [
    { label: 'Início', path: '/' },
    { label: 'Catálogo', path: '/catalogo' },
    { label: 'Sobre', path: '/pagina/quem-somos' },
    { label: 'Contato', path: '/pagina/contato' },
    { label: 'Admin', path: '/admin' },
  ];

  const whatsappUrl = buildWhatsAppUrl(
    settings.whatsappNumber,
    'Olá! Gostaria de saber mais sobre as joias da Lunéa Joias.',
  );

  const igUrl = settings.instagramHandle
    ? `https://instagram.com/${settings.instagramHandle.replace(/^@/, '')}`
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4] text-[#242321]">
      {/* Non-sticky top announcement strip to preserve mobile viewport space */}
      <div className="bg-[#242321] text-[#FAF8F4] px-4 py-2 text-center text-xs tracking-wide">
        <span>{messages[announcementIdx]}</span>
      </div>

      {/* Clean single-row 3-zone sticky header */}
      <header className="sticky top-0 z-40 h-16 border-b border-[#E5DFD5] bg-[#FAF8F4]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1240px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand mark & wordmark */}
          <button
            type="button"
            onClick={() => {
              onNavigate('/');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-2 text-[#242321] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2A7E82]"
          >
            <MoonStarMark className="h-5 w-5 text-[#2A7E82]" />
            <span className="font-serif text-[23px] font-medium tracking-[0.04em]">
              {settings.brandName || 'Lunéa Joias'}
            </span>
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium text-[#68645D]" aria-label="Navegação principal">
            {navItems.map((item) => {
              const active =
                item.path === '/'
                  ? currentPath === '/'
                  : currentPath.startsWith(item.path);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => onNavigate(item.path)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'text-[#242321]' : 'hover:text-[#242321]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-0.5 h-px bg-[#2A7E82]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Functional store icons */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Pesquisar joias"
              className="flex h-10 w-10 items-center justify-center text-[#242321] transition-colors hover:text-[#2A7E82]"
            >
              <Search className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/conta')}
              aria-label="Minha conta"
              className="flex h-10 w-10 items-center justify-center text-[#242321] transition-colors hover:text-[#2A7E82]"
            >
              <User className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/conta?aba=favoritos')}
              aria-label="Favoritos"
              className="relative flex h-10 w-10 items-center justify-center text-[#242321] transition-colors hover:text-[#2A7E82]"
            >
              <Heart className="h-[18px] w-[18px]" strokeWidth={1.6} />
              {favoritesCount > 0 && (
                <span className="absolute top-1.5 right-1 flex h-4 min-w-[16px] items-center justify-center bg-[#A68B5B] px-1 text-[10px] font-medium text-white tabular-nums">
                  {favoritesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Abrir carrinho com ${cartCount} itens`}
              className="relative flex h-10 w-10 items-center justify-center text-[#242321] transition-colors hover:text-[#2A7E82]"
            >
              <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={1.6} />
              {cartCount > 0 && (
                <span className="absolute top-1.5 right-1 flex h-4 min-w-[16px] items-center justify-center bg-[#2A7E82] px-1 text-[10px] font-medium text-white tabular-nums">
                  {cartCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
              className="flex md:hidden h-10 w-10 items-center justify-center text-[#242321]"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Expandable search strip */}
        {searchOpen && (
          <div className="border-b border-[#E5DFD5] bg-white px-4 py-3 shadow-sm">
            <form onSubmit={handleSearchSubmit} className="mx-auto flex max-w-2xl items-center gap-3">
              <Search className="h-4 w-4 text-[#68645D] shrink-0" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por anel, colar lua, prata 925, ouro 18k..."
                autoFocus
                className="w-full bg-transparent text-sm text-[#242321] placeholder:text-[#68645D]/70 focus:outline-none"
              />
              <button
                type="submit"
                className="bg-[#2A7E82] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#21666A] whitespace-nowrap shrink-0"
              >
                Buscar
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Fechar busca"
                className="p-1 text-[#68645D] hover:text-[#242321]"
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}

        {/* Mobile navigation drawer */}
        {mobileMenuOpen && (
          <nav
            className="md:hidden border-b border-[#E5DFD5] bg-[#FAF8F4] px-4 py-4 shadow-md"
            aria-label="Menu mobile"
          >
            <div className="flex flex-col gap-1">
              {navItems.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => {
                    onNavigate(item.path);
                    setMobileMenuOpen(false);
                  }}
                  className="py-2.5 text-left text-sm font-medium text-[#242321] border-b border-[#E5DFD5]/60 last:border-b-0"
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  onNavigate('/carrinho');
                  setMobileMenuOpen(false);
                }}
                className="py-2.5 text-left text-sm font-medium text-[#2A7E82]"
              >
                Meu carrinho ({cartCount})
              </button>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      {/* Complete Luxury Store Footer */}
      <footer className="border-t border-[#E5DFD5] bg-white">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <MoonStarMark className="h-5 w-5 text-[#2A7E82]" />
                <span className="font-serif text-2xl font-medium tracking-[0.04em]">
                  {settings.brandName || 'Lunéa Joias'}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[#68645D]">
                Joias e acessórios delicados em prata 925 e prata 925 banhada a ouro 18k.
                Sofisticação acessível, atendimento próximo e embalagem especial em cada pedido.
              </p>
              <div className="flex items-center gap-3 pt-1">
                {igUrl && (
                  <a
                    href={igUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Instagram da Lunéa Joias"
                    className="inline-flex h-9 w-9 items-center justify-center border border-[#E5DFD5] text-[#242321] transition-colors hover:border-[#2A7E82] hover:text-[#2A7E82]"
                  >
                    <Instagram className="h-4 w-4" strokeWidth={1.6} />
                  </a>
                )}
                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="WhatsApp da Lunéa Joias"
                    className="inline-flex h-9 w-9 items-center justify-center border border-[#E5DFD5] text-[#242321] transition-colors hover:border-[#2A7E82] hover:text-[#2A7E82]"
                  >
                    <MessageCircle className="h-4 w-4" strokeWidth={1.6} />
                  </a>
                )}
              </div>
            </div>

            <div>
              <h4 className="font-serif text-lg font-medium text-[#242321] mb-4">Navegação</h4>
              <ul className="space-y-2.5 text-sm text-[#68645D]">
                <li><button type="button" onClick={() => onNavigate('/catalogo')} className="hover:text-[#2A7E82]">Catálogo completo</button></li>
                <li><button type="button" onClick={() => onNavigate('/catalogo?categoria=aneis')} className="hover:text-[#2A7E82]">Anéis</button></li>
                <li><button type="button" onClick={() => onNavigate('/catalogo?categoria=colares')} className="hover:text-[#2A7E82]">Colares</button></li>
                <li><button type="button" onClick={() => onNavigate('/catalogo?categoria=ouro-18k')} className="hover:text-[#2A7E82]">Prata 925 banhada a ouro 18k</button></li>
                <li><button type="button" onClick={() => onNavigate('/conta')} className="hover:text-[#2A7E82]">Área do cliente</button></li>
              </ul>
            </div>

            <div>
              <h4 className="font-serif text-lg font-medium text-[#242321] mb-4">Institucional</h4>
              <ul className="space-y-2.5 text-sm text-[#68645D]">
                <li><button type="button" onClick={() => onNavigate('/pagina/quem-somos')} className="hover:text-[#2A7E82]">Quem somos</button></li>
                <li><button type="button" onClick={() => onNavigate('/pagina/cuidados-prata-925')} className="hover:text-[#2A7E82]">Cuidados com a prata 925</button></li>
                <li><button type="button" onClick={() => onNavigate('/pagina/perguntas-frequentes')} className="hover:text-[#2A7E82]">Perguntas frequentes</button></li>
                <li><button type="button" onClick={() => onNavigate('/pagina/contato')} className="hover:text-[#2A7E82]">Contato</button></li>
              </ul>
            </div>

            <div>
              <h4 className="font-serif text-lg font-medium text-[#242321] mb-4">Políticas & Segurança</h4>
              <ul className="space-y-2.5 text-sm text-[#68645D]">
                <li><button type="button" onClick={() => onNavigate('/pagina/politica-privacidade')} className="hover:text-[#2A7E82]">Política de privacidade (LGPD)</button></li>
                <li><button type="button" onClick={() => onNavigate('/pagina/politica-trocas')} className="hover:text-[#2A7E82]">Troca e devolução</button></li>
                <li><button type="button" onClick={() => onNavigate('/pagina/politica-envio')} className="hover:text-[#2A7E82]">Envio e entrega</button></li>
                <li><button type="button" onClick={() => onNavigate('/pagina/termos-uso')} className="hover:text-[#2A7E82]">Termos de uso</button></li>
              </ul>
            </div>
          </div>

          <div className="mt-12 border-t border-[#E5DFD5] pt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-[#68645D]">
            <p>© {new Date().getFullYear()} {settings.brandName || 'Lunéa Joias'}. Todos os direitos reservados.</p>
            <p>
              Pagamento preferencial via PIX · Sem comissão de plataforma
              {settings.contactEmail ? ` · ${settings.contactEmail}` : ''}
            </p>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp action */}
      {whatsappUrl ? (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noreferrer"
          aria-label="Falar com a Lunéa Joias no WhatsApp"
          className="fixed bottom-5 right-5 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-[#2A7E82] text-white shadow-lg transition-transform hover:scale-105 hover:bg-[#21666A]"
        >
          <MessageCircle className="h-5 w-5" strokeWidth={1.7} />
        </a>
      ) : (
        <button
          type="button"
          onClick={() => onNavigate('/pagina/contato')}
          aria-label="Atendimento Lunéa Joias"
          className="fixed bottom-5 right-5 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-[#2A7E82] text-white shadow-lg transition-transform hover:scale-105 hover:bg-[#21666A]"
        >
          <MessageCircle className="h-5 w-5" strokeWidth={1.7} />
        </button>
      )}
    </div>
  );
}

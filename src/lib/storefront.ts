import type { CategoryInfo, Product } from '../types';

export interface PublicSettings {
  brandName: string;
  announcementMessages: string[];
  heroTitle: string;
  heroSubtitle: string;
  heroCta: string;
  aboutTitle: string;
  aboutBody: string;
  specialBannerTitle: string;
  specialBannerSubtitle: string;
  specialBannerCta: string;
  whatsappNumber: string;
  instagramHandle: string;
  contactEmail: string;
  creditCardEnabled: boolean;
  creditCardInstructions: string;
  gaMeasurementId: string;
  pixConfigured: boolean;
  shippingConfigured: boolean;
  pickupEnabled: boolean;
  pickupAddress: string;
  pickupHours: string;
  pickupInstructions: string;
  categoryImages?: Record<string, string>;
}

export const STUDIO_IMAGE_PATHS = {
  hero: '/src/assets/images/hero_lunea_silver_1797618055035.jpg',
  rings: '/src/assets/images/cat_rings_silver_1797618055195.jpg',
  necklaces: '/src/assets/images/cat_necklaces_moon_1797618054420.jpg',
  earrings: '/src/assets/images/cat_earrings_pearl_1797618054955.jpg',
  gold: '/src/assets/images/cat_gold_vermeil_1797618055565.jpg',
  sets: '/src/assets/images/cat_sets_editorial_1797618055080.jpg',
} as const;

export const CATEGORIES: CategoryInfo[] = [
  {
    slug: 'aneis',
    name: 'Anéis',
    subtitle: 'Solitários e aparadores delicados',
    image: STUDIO_IMAGE_PATHS.rings,
  },
  {
    slug: 'colares',
    name: 'Colares',
    subtitle: 'Correntes finas e pingentes lunares',
    image: STUDIO_IMAGE_PATHS.necklaces,
  },
  {
    slug: 'gargantilhas',
    name: 'Gargantilhas',
    subtitle: 'Chokers delicadas junto ao colo',
    image: STUDIO_IMAGE_PATHS.necklaces,
  },
  {
    slug: 'pulseiras',
    name: 'Pulseiras',
    subtitle: 'Elos suaves para compor o pulso',
    image: STUDIO_IMAGE_PATHS.hero,
  },
  {
    slug: 'braceletes',
    name: 'Braceletes',
    subtitle: 'Formas minimalistas e estruturadas',
    image: STUDIO_IMAGE_PATHS.gold,
  },
  {
    slug: 'brincos',
    name: 'Brincos',
    subtitle: 'Argolas e gotas leves',
    image: STUDIO_IMAGE_PATHS.earrings,
  },
  {
    slug: 'conjuntos',
    name: 'Conjuntos',
    subtitle: 'Peças coordenadas para presentear',
    image: STUDIO_IMAGE_PATHS.sets,
  },
  {
    slug: 'tornozeleiras',
    name: 'Tornozeleiras',
    subtitle: 'Detalhes sutis para todos os dias',
    image: STUDIO_IMAGE_PATHS.hero,
  },
  {
    slug: 'novidades',
    name: 'Novidades',
    subtitle: 'Lançamentos da coleção',
  },
  {
    slug: 'ouro-18k',
    name: 'Prata 925 banhada a ouro 18K',
    subtitle: 'Banho suave e atemporal',
    image: STUDIO_IMAGE_PATHS.gold,
  },
];

export const CATEGORY_LABELS: Record<string, string> = {
  aneis: 'Anéis',
  colares: 'Colares',
  gargantilhas: 'Gargantilhas',
  pulseiras: 'Pulseiras',
  braceletes: 'Braceletes',
  brincos: 'Brincos',
  conjuntos: 'Conjuntos',
  tornozeleiras: 'Tornozeleiras',
  novidades: 'Novidades',
  'ouro-18k': 'Prata 925 banhada a ouro 18K',
};

export const SKU_PREFIX_MAP: Record<string, string> = {
  aneis: 'ANE',
  colares: 'COL',
  gargantilhas: 'GAR',
  pulseiras: 'PUL',
  braceletes: 'BRA',
  brincos: 'BRI',
  conjuntos: 'CJT',
  tornozeleiras: 'TOR',
};

export const PRODUCT_CATEGORY_LIST = [
  { slug: 'aneis', label: 'Anéis', prefix: 'ANE' },
  { slug: 'colares', label: 'Colares', prefix: 'COL' },
  { slug: 'gargantilhas', label: 'Gargantilhas', prefix: 'GAR' },
  { slug: 'pulseiras', label: 'Pulseiras', prefix: 'PUL' },
  { slug: 'braceletes', label: 'Braceletes', prefix: 'BRA' },
  { slug: 'brincos', label: 'Brincos', prefix: 'BRI' },
  { slug: 'conjuntos', label: 'Conjuntos', prefix: 'CJT' },
  { slug: 'tornozeleiras', label: 'Tornozeleiras', prefix: 'TOR' },
] as const;

export const PRODUCT_STATUS_LABELS: Record<string, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
};

export const STOCK_MOVEMENT_LABELS: Record<string, string> = {
  entrada: 'Entrada',
  venda: 'Saída por venda',
  reposicao: 'Reposição',
  ajuste: 'Ajuste de estoque',
  cancelamento: 'Cancelamento (estorno)',
  devolucao: 'Devolução',
};

export const FINISHING_TIER_LABELS: Record<string, string> = {
  simples: 'Peças simples',
  pedrarias: 'Peças com pedrarias',
  cravejadas: 'Peças cravejadas',
};

export const COMPLEXITY_LEVEL_LABELS: Record<string, string> = {
  basico: 'Básico',
  intermediario: 'Intermediário',
  elaborado: 'Elaborado',
  premium: 'Premium',
};

export const PRICING_DECISION_LABELS: Record<string, string> = {
  sem_referencia: 'Baseado em custo e categoria',
  equilibrado: 'Equilibrado com o mercado',
  acima_mercado: 'Acima da mediana regional',
  oportunidade_margem: 'Oportunidade de margem',
  incompativel: 'Alerta: custo x mercado',
};

export const REGIONAL_REFERENCE_STORES = [
  { storeName: 'La Rosa Prata', city: "Espigão d'Oeste - RO" },
  { storeName: 'Delicada Prata', city: 'Pimenta Bueno - RO' },
] as const;

export function cartItemKey(productId: string, variationId?: string | null): string {
  return variationId ? `${productId}::${variationId}` : productId;
}

export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatCep(cep: string): string {
  const d = cep.replace(/\D/g, '').slice(0, 8);
  if (d.length > 5) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return d;
}

export function formatPhone(phone: string): string {
  const d = phone.replace(/\D/g, '').slice(0, 11);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return phone;
}

export function getEffectivePrice(product: Product): number {
  if (typeof product.promoPrice === 'number' && product.promoPrice > 0 && product.promoPrice < product.price) {
    return product.promoPrice;
  }
  return product.price;
}

export function buildWhatsAppUrl(phoneDigits: string, message: string): string | null {
  const clean = phoneDigits.replace(/\D/g, '');
  if (clean.length < 10) return null;
  const withCountry = clean.startsWith('55') ? clean : `55${clean}`;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
}

export function safeImageUrl(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
  } catch {
    return null;
  }
  return null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(path, {
    ...options,
    headers,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data && data.error) || 'Não foi possível concluir a solicitação.');
  }
  return data as T;
}

export const ORDER_PAYMENT_LABELS: Record<string, string> = {
  awaiting_payment: 'Aguardando pagamento',
  partial: 'Parcialmente pago',
  paid: 'Pagamento confirmado',
  cancelled: 'Cancelado',
  refunded: 'Estornado',
};

export const ORDER_PAYMENT_METHOD_LABELS: Record<string, string> = {
  pix: 'PIX',
  cash: 'Dinheiro',
  credit_card_manual: 'Cartão de crédito',
};

export const ORDER_DELIVERY_LABELS: Record<string, string> = {
  shipping: 'Correios / transportadora',
  pickup: 'Retirada no local',
};

export const ORDER_FULFILLMENT_LABELS: Record<string, string> = {
  pending: 'Aguardando confirmação',
  preparing: 'Em preparação',
  ready_for_pickup: 'Aguardando retirada',
  picked_up: 'Pedido retirado',
  shipped: 'Enviado',
  delivered: 'Entregue',
  cancelled: 'Cancelado',
};

export type ProductCategory =
  | 'aneis'
  | 'colares'
  | 'gargantilhas'
  | 'pulseiras'
  | 'braceletes'
  | 'brincos'
  | 'conjuntos'
  | 'tornozeleiras';

export type CategorySlug = ProductCategory | 'novidades' | 'ouro-18k';

export type MaterialLabel = 'Prata 925' | 'Prata 925 banhada a ouro 18k';

export type ProductStatus = 'active' | 'inactive';

export interface ProductVariation {
  id: string;
  sku: string;
  label: string;
  color?: string;
  size?: string;
  finish?: string;
  stock: number;
  minStock?: number | null;
  costOverride?: number | null;
  priceOverride?: number | null;
  active: boolean;
}

export type StockMovementType =
  | 'entrada'
  | 'venda'
  | 'reposicao'
  | 'ajuste'
  | 'cancelamento'
  | 'devolucao';

export interface StockMovement {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  variationId?: string | null;
  variationSku?: string | null;
  variationLabel?: string | null;
  type: StockMovementType;
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  referenceOrderId?: string | null;
  referenceOrderCode?: string | null;
  unitCost?: number | null;
  reason: string;
  createdAt: string;
  createdBy: string;
}

export interface Product {
  id: string;
  sku?: string;
  slug: string;
  name: string;
  description: string;
  shortDescription: string;
  category: ProductCategory;
  material: MaterialLabel;
  color?: string;
  size?: string;
  supplier?: string;
  status?: ProductStatus;
  price: number;
  promoPrice?: number | null;
  stock: number;
  minStock?: number;
  variations?: ProductVariation[];
  images: string[];
  isNew: boolean;
  isBestSeller: boolean;
  isFeatured: boolean;
  salesCount: number;
  careNotes?: string;
  weightGrams?: number | null;
  dimensionsCm?: { length: number; width: number; height: number } | null;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryInfo {
  slug: CategorySlug;
  name: string;
  subtitle: string;
  image?: string;
}

export interface CartItem {
  productId: string;
  variationId?: string;
  quantity: number;
}

export interface Coupon {
  id: string;
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  minSubtotal: number;
  active: boolean;
  expiresAt?: string | null;
  usageCount: number;
  createdAt: string;
}

export interface ShippingOption {
  id: string;
  carrier: string;
  service: string;
  price: number;
  deliveryDays: number;
}

export interface ShippingQuoteResult {
  configured: boolean;
  cep: string;
  options: ShippingOption[];
  message: string;
}

export interface Address {
  id: string;
  label: string;
  cep: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  isDefault?: boolean;
}

export interface OrderItem {
  productId: string;
  sku?: string;
  variationId?: string | null;
  variationSku?: string | null;
  variationLabel?: string | null;
  name: string;
  slug: string;
  image: string;
  material: MaterialLabel;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export type DeliveryMethod = 'shipping' | 'pickup';
export type PaymentMethod = 'pix' | 'credit_card_manual' | 'cash';
export type PaymentStatus = 'awaiting_payment' | 'partial' | 'paid' | 'cancelled' | 'refunded';
export type FulfillmentStatus =
  | 'pending'
  | 'preparing'
  | 'ready_for_pickup'
  | 'picked_up'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface PixPayloadData {
  configured: boolean;
  copyPasteCode?: string;
  qrCodeDataUrl?: string;
  keyType?: PixKeyType;
  keyMasked?: string;
  merchantName?: string;
  merchantCity?: string;
  txid: string;
  instructions: string;
}

export interface Order {
  id: string;
  code: string;
  txid: string;
  customerId?: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerCpf?: string;
  address: {
    cep: string;
    street: string;
    number: string;
    complement?: string;
    neighborhood: string;
    city: string;
    state: string;
  };
  items: OrderItem[];
  subtotal: number;
  discount: number;
  couponCode?: string | null;
  shippingOption?: ShippingOption | null;
  shippingCost: number | null;
  total: number;
  deliveryMethod: DeliveryMethod;
  pickupSnapshot?: {
    address: string;
    hours: string;
    instructions?: string;
  } | null;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  trackingCode?: string;
  notes?: string;
  lgpdAcceptedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  cpf?: string;
  addresses: Address[];
  favoriteIds: string[];
  createdAt: string;
}

export interface Review {
  id: string;
  productId?: string | null;
  productName?: string | null;
  authorName: string;
  city?: string;
  rating: number;
  comment: string;
  approved: boolean;
  verifiedPurchase?: boolean;
  createdAt: string;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  targetPath: string;
  image?: string;
  active: boolean;
  createdAt: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  name?: string;
  consentAt: string;
}

export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';

export interface StoreSettings {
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
  pixKey: string;
  pixKeyType: PixKeyType;
  pixMerchantName: string;
  pixMerchantCity: string;
  creditCardEnabled: boolean;
  creditCardInstructions: string;
  shippingOriginCep: string;
  gaMeasurementId: string;
  pickupEnabled: boolean;
  pickupAddress: string;
  pickupHours: string;
  pickupInstructions: string;
  categoryImages?: Record<string, string>;
}

export interface AdminOverviewStats {
  confirmedRevenue: number;
  pendingRevenue: number;
  totalOrders: number;
  awaitingPaymentOrders: number;
  paidOrders: number;
  pickupOrders: number;
  lowStockProducts: Product[];
  topSellingProducts: Product[];
  totalCustomers: number;
  totalNewsletter: number;
  pendingReviews: number;
  integrations: {
    pixConfigured: boolean;
    shippingConfigured: boolean;
    pickupConfigured: boolean;
    whatsappConfigured: boolean;
    analyticsConfigured: boolean;
    adminEnvOverride: boolean;
  };
}

// ---------------- PRECIFICAÇÃO & EMBALAGENS ----------------

export type PackagingCategory =
  | 'sacolinha'
  | 'caixinha_envio'
  | 'saquinho_organza'
  | 'tag'
  | 'cartao_visita'
  | 'brinde'
  | 'outros';

export interface PackagingRestockEntry {
  id: string;
  date: string;
  supplier: string;
  totalValue: number;
  quantity: number;
  unitCost: number;
  notes?: string;
}

export interface PackagingMaterial {
  id: string;
  name: string;
  category: PackagingCategory;
  supplier: string;
  lastPurchaseTotal: number;
  lastPurchaseQty: number;
  unitCost: number;
  lastPurchaseDate: string;
  stockQty: number;
  minStock: number;
  history: PackagingRestockEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface PackagingProfileConfig {
  pickupMixPercent: number;
  shippingMixPercent: number;
  avgItemsPerOrder: number;
  pickupCardsPerOrder: number;
  shippingCardsPerOrder: number;
  shippingGiftsPerOrder: number;
  pickupBagMaterialId: string;
  shippingBoxMaterialId: string;
  organzaMaterialId: string;
  tagMaterialId: string;
  cardMaterialId: string;
  giftMaterialId: string;
}

export type FinishingTier = 'simples' | 'pedrarias' | 'cravejadas';
export type ComplexityLevel = 'basico' | 'intermediario' | 'elaborado' | 'premium';
export type PricingDecisionStatus =
  | 'sem_referencia'
  | 'equilibrado'
  | 'acima_mercado'
  | 'oportunidade_margem'
  | 'incompativel';

export interface FinishingTierRule {
  label: string;
  description: string;
  referenceMarginPercent: number;
  minMarginPercent: number;
}

export interface ComplexityRule {
  label: string;
  marginAdjustmentPercent: number;
}

export interface CompetitorPriceRef {
  id: string;
  storeName: string;
  city: string;
  productName: string;
  category: ProductCategory;
  material: MaterialLabel;
  finishingTier: FinishingTier;
  complexityLevel: ComplexityLevel;
  hasStones: boolean;
  isPave: boolean;
  price: number;
  sourceUrl: string;
  notes: string;
  researchedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface RegionalBenchmarkSummary {
  comparableCount: number;
  matchScope: 'exato' | 'categoria_acabamento' | 'insuficiente';
  isLimited: boolean;
  minPrice: number | null;
  maxPrice: number | null;
  averagePrice: number | null;
  medianPrice: number | null;
  stores: string[];
  references: CompetitorPriceRef[];
  message: string;
}

export interface PricingSettings {
  defaultMarginPercent: number;
  defaultPixFeePercent: number;
  defaultCardFeePercent: number;
  defaultCashFeePercent: number;
  defaultOtherTaxPercent: number;
  finishingTiers: Record<FinishingTier, FinishingTierRule>;
  complexityLevels: Record<ComplexityLevel, ComplexityRule>;
  packaging: PackagingProfileConfig;
}

export interface ProductCostConfig {
  productId: string;
  sku: string;
  supplier: string;
  acquisitionCost: number;
  purchaseShippingProportional: number;
  purchaseDiscount: number;
  additionalCosts: number;
  useCustomPackagingCost?: boolean;
  customPackagingCost?: number;
  finishingTier?: FinishingTier;
  complexityLevel?: ComplexityLevel;
  useStoreDefaultMargin: boolean;
  desiredMarginPercent: number;
  customPaymentFeePercent: number | null;
  notes: string;
  updatedAt: string;
}

export interface PriceHistoryEntry {
  id: string;
  productId: string;
  sku?: string;
  productName: string;
  previousPrice: number;
  newPrice: number;
  costComplete: number;
  recommendedPrice: number;
  marginPercent: number;
  reason: string;
  changedAt: string;
}

export interface PackagingCostSummary {
  pickupPerOrder: number;
  pickupPerPiece: number;
  shippingPerOrder: number;
  shippingPerPiece: number;
  weightedAveragePerPiece: number;
  pickupMixPercent: number;
  shippingMixPercent: number;
  avgItemsPerOrder: number;
  pickupBreakdown: Array<{ label: string; unitCost: number; qtyPerOrder: number; totalPerOrder: number }>;
  shippingBreakdown: Array<{ label: string; unitCost: number; qtyPerOrder: number; totalPerOrder: number }>;
}

export interface ProductPricingRow {
  productId: string;
  name: string;
  slug: string;
  category: ProductCategory;
  material: MaterialLabel;
  status?: ProductStatus;
  stock: number;
  minStock?: number;
  salesCount: number;
  sku: string;
  supplier: string;
  acquisitionCost: number;
  purchaseShippingProportional: number;
  purchaseDiscount: number;
  additionalCosts: number;
  packagingEmbeddedCost: number;
  useCustomPackagingCost: boolean;
  customPackagingCost: number;
  costComplete: number;
  finishingTier: FinishingTier;
  complexityLevel: ComplexityLevel;
  tierReferenceMarginPercent: number;
  tierMinMarginPercent: number;
  complexityAdjustmentPercent: number;
  desiredMarginPercent: number;
  useStoreDefaultMargin: boolean;
  paymentFeePercent: number;
  otherTaxPercent: number;
  totalFeePercent: number;
  baseCalculatedPrice: number | null;
  minAllowedPrice: number | null;
  recommendedPrice: number | null;
  commercialSuggestedPrice: number | null;
  competitiveAlternativePrice: number | null;
  decisionStatus: PricingDecisionStatus;
  decisionTitle: string;
  decisionAlerts: string[];
  regionalBenchmark: RegionalBenchmarkSummary;
  diffFromMedianPercent: number | null;
  suggestedGrossMarginPercent: number;
  suggestedNetMarginPercent: number;
  suggestedUnitProfitGross: number;
  suggestedUnitProfitNet: number;
  formulaValid: boolean;
  formulaError?: string;
  currentPrice: number;
  currentPromoPrice: number | null;
  effectivePrice: number;
  grossProfit: number;
  netProfitEstimated: number;
  marginPercentActual: number;
  belowRecommended: boolean;
  breakEvenPrice: number | null;
  notes: string;
}

// ---------------- FINANCEIRO ----------------

export type FinancialExpenseCategory =
  | 'marketing'
  | 'publicidade'
  | 'reposicao_materiais'
  | 'frete'
  | 'servicos'
  | 'compras_extraordinarias'
  | 'outras';

export interface FinancialExpense {
  id: string;
  date: string;
  category: FinancialExpenseCategory;
  description: string;
  value: number;
  notes?: string;
  createdAt: string;
}

export interface OrderItemCostSnapshot {
  productId: string;
  sku?: string;
  variationSku?: string | null;
  variationLabel?: string | null;
  name: string;
  category: ProductCategory;
  quantity: number;
  unitPricePracticed: number;
  lineRevenue: number;
  unitAcquisitionCost: number;
  unitPurchaseShipping: number;
  unitPurchaseDiscount: number;
  unitAdditionalCost: number;
  unitPackagingEmbedded: number;
  unitCostComplete: number;
  lineCostComplete: number;
}

export interface OrderFinancialSnapshot {
  orderId: string;
  orderCode: string;
  orderDate: string;
  customerName: string;
  deliveryMethod: DeliveryMethod;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  revenueGross: number;
  discountAmount: number;
  couponCode?: string | null;
  revenueNetSales: number;
  shippingCharged: number;
  shippingSubsidized: number;
  items: OrderItemCostSnapshot[];
  totalProductCost: number;
  packagingEmbeddedTotal: number;
  packagingActualTotal: number;
  packagingVariance: number;
  paymentFeePercentApplied: number;
  paymentFeeAmount: number;
  additionalOrderExpenses: number;
  grossProfit: number;
  netProfit: number;
  amountPaid: number;
  amountPending: number;
  amountRefunded: number;
  isCostSnapshotLocked: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DistributionBucket = 'restock' | 'reserve' | 'investment' | 'personal';

export interface ProfitDistributionConfig {
  restockPercent: number;
  reservePercent: number;
  investmentPercent: number;
  personalWithdrawalPercent: number;
}

export interface ProfitDistributionEntry {
  id: string;
  date: string;
  type: 'allocation' | 'usage';
  bucket: DistributionBucket;
  amount: number;
  description: string;
  relatedPeriod?: string;
  createdAt: string;
}

export type CashFlowCategory =
  | 'venda_recebida'
  | 'estorno'
  | 'despesa'
  | 'investimento'
  | 'reposicao_estoque'
  | 'retirada_pessoal'
  | 'aporte'
  | 'outros';

export interface CashFlowEntry {
  id: string;
  date: string;
  kind: 'inflow' | 'outflow';
  category: CashFlowCategory;
  description: string;
  amount: number;
  sourceType: 'order' | 'expense' | 'distribution' | 'manual';
  sourceId?: string;
  notes?: string;
  createdAt: string;
}

export interface FinanceConfig {
  initialCashBalance: number;
  distribution: ProfitDistributionConfig;
}

export interface FinanceDashboardKPIs {
  totalRevenue: number;
  monthlyRevenue: number;
  receivedRevenue: number;
  pendingRevenue: number;
  refundedTotal: number;
  cancelledTotal: number;
  ordersCount: number;
  paidOrdersCount: number;
  partialOrdersCount: number;
  pendingOrdersCount: number;
  cancelledOrdersCount: number;
  refundedOrdersCount: number;
  costOfGoodsSold: number;
  productDirectCost: number;
  packagingEmbeddedTotal: number;
  packagingActualTotal: number;
  packagingVariance: number;
  operationalExpenses: number;
  paymentFeesTotal: number;
  shippingSubsidizedTotal: number;
  grossProfit: number;
  netProfit: number;
  cashBalance: number;
  reservedCommittedTotal: number;
  freeCashBalance: number;
  investmentsMadeTotal: number;
  personalWithdrawalsTotal: number;
  restockBalance: number;
  reserveBalance: number;
  investmentBalance: number;
  personalBalance: number;
  projectedDistribution: {
    baseProfit: number;
    restock: number;
    reserve: number;
    investment: number;
    personal: number;
  };
}

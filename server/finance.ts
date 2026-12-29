import { GoogleGenAI } from '@google/genai';
import type {
  CashFlowEntry,
  CompetitorPriceRef,
  ComplexityLevel,
  DistributionBucket,
  FinanceDashboardKPIs,
  FinishingTier,
  Order,
  OrderFinancialSnapshot,
  OrderItemCostSnapshot,
  PackagingCostSummary,
  PackagingMaterial,
  PricingDecisionStatus,
  PricingSettings,
  Product,
  ProductCostConfig,
  ProductPricingRow,
  RegionalBenchmarkSummary,
} from '../src/types';
import {
  createDefaultComplexityLevels,
  createDefaultFinishingTiers,
  type StoreData,
} from './store';

export function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

export function getEffectivePrice(product: Product): number {
  if (typeof product.promoPrice === 'number' && product.promoPrice > 0 && product.promoPrice < product.price) {
    return product.promoPrice;
  }
  return product.price;
}

function getMaterialUnitCost(materials: PackagingMaterial[], id: string): number {
  if (!id) return 0;
  const mat = materials.find((m) => m.id === id);
  return mat ? Math.max(0, mat.unitCost) : 0;
}

function getMaterialName(materials: PackagingMaterial[], id: string, fallback: string): string {
  if (!id) return fallback;
  const mat = materials.find((m) => m.id === id);
  return mat ? mat.name : fallback;
}

/**
 * Computes packaging costs for both delivery modalities and the weighted average per piece.
 */
export function calculatePackagingSummary(
  materials: PackagingMaterial[],
  pricingSettings: PricingSettings,
): PackagingCostSummary {
  const pkg = pricingSettings.packaging;
  const avgItems = Math.max(1, Number(pkg.avgItemsPerOrder) || 1);
  const pickupMix = Math.max(0, Math.min(100, Number(pkg.pickupMixPercent) || 0));
  const shippingMix = Math.max(0, Math.min(100, Number(pkg.shippingMixPercent) || 0));
  const totalMix = pickupMix + shippingMix > 0 ? pickupMix + shippingMix : 100;
  const pickupWeight = pickupMix / totalMix;
  const shippingWeight = shippingMix / totalMix;

  const bagUnit = getMaterialUnitCost(materials, pkg.pickupBagMaterialId);
  const boxUnit = getMaterialUnitCost(materials, pkg.shippingBoxMaterialId);
  const organzaUnit = getMaterialUnitCost(materials, pkg.organzaMaterialId);
  const tagUnit = getMaterialUnitCost(materials, pkg.tagMaterialId);
  const cardUnit = getMaterialUnitCost(materials, pkg.cardMaterialId);
  const giftUnit = getMaterialUnitCost(materials, pkg.giftMaterialId);

  const pickupCardsQty = Math.max(0, Number(pkg.pickupCardsPerOrder) || 0);
  const shippingCardsQty = Math.max(0, Number(pkg.shippingCardsPerOrder) || 0);
  const shippingGiftsQty = Math.max(0, Number(pkg.shippingGiftsPerOrder) || 0);

  const pickupBreakdown = [
    {
      label: getMaterialName(materials, pkg.pickupBagMaterialId, 'Sacolinha personalizada (1/pedido)'),
      unitCost: round2(bagUnit),
      qtyPerOrder: 1,
      totalPerOrder: round2(bagUnit * 1),
    },
    {
      label: getMaterialName(materials, pkg.organzaMaterialId, 'Saquinho de organza (1/peça)'),
      unitCost: round2(organzaUnit),
      qtyPerOrder: avgItems,
      totalPerOrder: round2(organzaUnit * avgItems),
    },
    {
      label: getMaterialName(materials, pkg.tagMaterialId, 'Tag personalizada (1/peça)'),
      unitCost: round2(tagUnit),
      qtyPerOrder: avgItems,
      totalPerOrder: round2(tagUnit * avgItems),
    },
    {
      label: getMaterialName(materials, pkg.cardMaterialId, 'Cartão de visita'),
      unitCost: round2(cardUnit),
      qtyPerOrder: pickupCardsQty,
      totalPerOrder: round2(cardUnit * pickupCardsQty),
    },
  ];

  const shippingBreakdown = [
    {
      label: getMaterialName(materials, pkg.shippingBoxMaterialId, 'Caixinha de envio (1/pedido)'),
      unitCost: round2(boxUnit),
      qtyPerOrder: 1,
      totalPerOrder: round2(boxUnit * 1),
    },
    {
      label: getMaterialName(materials, pkg.organzaMaterialId, 'Saquinho de organza (1/peça)'),
      unitCost: round2(organzaUnit),
      qtyPerOrder: avgItems,
      totalPerOrder: round2(organzaUnit * avgItems),
    },
    {
      label: getMaterialName(materials, pkg.tagMaterialId, 'Tag personalizada (1/peça)'),
      unitCost: round2(tagUnit),
      qtyPerOrder: avgItems,
      totalPerOrder: round2(tagUnit * avgItems),
    },
    {
      label: getMaterialName(materials, pkg.cardMaterialId, 'Cartão de visita'),
      unitCost: round2(cardUnit),
      qtyPerOrder: shippingCardsQty,
      totalPerOrder: round2(cardUnit * shippingCardsQty),
    },
    {
      label: getMaterialName(materials, pkg.giftMaterialId, 'Brinde'),
      unitCost: round2(giftUnit),
      qtyPerOrder: shippingGiftsQty,
      totalPerOrder: round2(giftUnit * shippingGiftsQty),
    },
  ];

  const pickupPerOrder = round2(pickupBreakdown.reduce((a, b) => a + b.totalPerOrder, 0));
  const shippingPerOrder = round2(shippingBreakdown.reduce((a, b) => a + b.totalPerOrder, 0));

  const pickupPerPiece = round2(pickupPerOrder / avgItems);
  const shippingPerPiece = round2(shippingPerOrder / avgItems);
  const weightedAveragePerPiece = round2(pickupPerPiece * pickupWeight + shippingPerPiece * shippingWeight);

  return {
    pickupPerOrder,
    pickupPerPiece,
    shippingPerOrder,
    shippingPerPiece,
    weightedAveragePerPiece,
    pickupMixPercent: pickupMix,
    shippingMixPercent: shippingMix,
    avgItemsPerOrder: avgItems,
    pickupBreakdown,
    shippingBreakdown,
  };
}

/**
 * Actual packaging cost consumed by a specific order based on its real delivery modality and item count.
 */
export function calculateActualOrderPackaging(
  materials: PackagingMaterial[],
  pricingSettings: PricingSettings,
  deliveryMethod: 'shipping' | 'pickup',
  totalPieceQty: number,
): number {
  const pkg = pricingSettings.packaging;
  const qty = Math.max(0, totalPieceQty);
  const organzaUnit = getMaterialUnitCost(materials, pkg.organzaMaterialId);
  const tagUnit = getMaterialUnitCost(materials, pkg.tagMaterialId);
  const cardUnit = getMaterialUnitCost(materials, pkg.cardMaterialId);

  if (deliveryMethod === 'pickup') {
    const bagUnit = getMaterialUnitCost(materials, pkg.pickupBagMaterialId);
    const cardsQty = Math.max(0, Number(pkg.pickupCardsPerOrder) || 0);
    return round2(bagUnit + organzaUnit * qty + tagUnit * qty + cardUnit * cardsQty);
  }

  const boxUnit = getMaterialUnitCost(materials, pkg.shippingBoxMaterialId);
  const giftUnit = getMaterialUnitCost(materials, pkg.giftMaterialId);
  const cardsQty = Math.max(0, Number(pkg.shippingCardsPerOrder) || 0);
  const giftsQty = Math.max(0, Number(pkg.shippingGiftsPerOrder) || 0);
  return round2(boxUnit + organzaUnit * qty + tagUnit * qty + cardUnit * cardsQty + giftUnit * giftsQty);
}

export function getDefaultPaymentFeePercent(settings: PricingSettings, paymentMethod: string): number {
  if (paymentMethod === 'credit_card_manual') return Math.max(0, settings.defaultCardFeePercent || 0);
  if (paymentMethod === 'cash') return Math.max(0, settings.defaultCashFeePercent || 0);
  return Math.max(0, settings.defaultPixFeePercent || 0);
}

/**
 * Commercial rounding to psychology-friendly .90 endings:
 * 97.30 -> 99.90 | 103.40 -> 109.90 | 128.20 -> 129.90
 */
export function commercialRoundPrice(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  if (raw < 10) {
    return round2(Math.max(0.9, Math.ceil(raw - 0.0001) - 0.1));
  }
  return round2(Math.ceil((raw + 0.1 - 1e-9) / 10) * 10 - 0.1);
}

export function previousCommercialStep(roundedPrice: number): number {
  if (roundedPrice <= 9.9) return round2(Math.max(0.9, roundedPrice - 1));
  return round2(roundedPrice - 10);
}

export function computeMedian(values: number[]): number | null {
  const valid = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  if (valid.length % 2 === 1) return round2(valid[mid]);
  return round2((valid[mid - 1] + valid[mid]) / 2);
}

export function buildRegionalBenchmark(
  competitorPrices: CompetitorPriceRef[],
  product: Product,
  finishingTier: FinishingTier,
  complexityLevel: ComplexityLevel,
): RegionalBenchmarkSummary {
  const pool = Array.isArray(competitorPrices)
    ? competitorPrices.filter((c) => Number.isFinite(c.price) && c.price > 0)
    : [];

  // Strict equivalence: NEVER compare different finishing tiers (e.g. simples vs cravejadas)
  const sameCatTier = pool.filter(
    (c) => c.category === product.category && c.finishingTier === finishingTier,
  );
  const exactComplexity = sameCatTier.filter((c) => c.complexityLevel === complexityLevel);
  const exactSameMaterial = exactComplexity.filter((c) => c.material === product.material);

  let selected: CompetitorPriceRef[] = [];
  let matchScope: RegionalBenchmarkSummary['matchScope'] = 'insuficiente';

  if (exactSameMaterial.length >= 2) {
    selected = exactSameMaterial;
    matchScope = 'exato';
  } else if (exactComplexity.length >= 2) {
    selected = exactComplexity;
    matchScope = 'exato';
  } else if (sameCatTier.length >= 2) {
    selected = sameCatTier;
    matchScope = 'categoria_acabamento';
  } else {
    selected = sameCatTier;
    matchScope = 'insuficiente';
  }

  const prices = selected.map((c) => round2(c.price));
  const minPrice = prices.length > 0 ? round2(Math.min(...prices)) : null;
  const maxPrice = prices.length > 0 ? round2(Math.max(...prices)) : null;
  const averagePrice =
    prices.length > 0 ? round2(prices.reduce((acc, p) => acc + p, 0) / prices.length) : null;
  const medianPrice = computeMedian(prices);
  const stores = Array.from(new Set(selected.map((c) => c.storeName.trim()).filter(Boolean)));
  const isLimited = selected.length < 2;

  let message: string;
  if (selected.length === 0) {
    message =
      'Nenhuma referência regional cadastrada para esta categoria e acabamento. O preço usa custo real + margem da categoria.';
  } else if (isLimited) {
    message =
      'Apenas 1 referência cadastrada nesta categoria/acabamento (dados limitados). Cadastre ao menos 2 lojas para ativar a mediana regional.';
  } else if (matchScope === 'exato') {
    message = `Comparação direta com ${selected.length} peças equivalentes (categoria, acabamento e complexidade).`;
  } else {
    message = `Comparação por categoria e mesmo acabamento (${selected.length} referências equivalentes).`;
  }

  return {
    comparableCount: selected.length,
    matchScope,
    isLimited,
    minPrice,
    maxPrice,
    averagePrice,
    medianPrice,
    stores,
    references: [...selected].sort((a, b) => a.price - b.price),
    message,
  };
}

export function getOrEmptyCostConfig(productId: string, existing?: ProductCostConfig): ProductCostConfig {
  if (existing) {
    return {
      ...existing,
      useCustomPackagingCost: Boolean(existing.useCustomPackagingCost),
      customPackagingCost: Math.max(0, Number(existing.customPackagingCost) || 0),
      finishingTier: existing.finishingTier || 'simples',
      complexityLevel: existing.complexityLevel || 'basico',
    };
  }
  return {
    productId,
    sku: '',
    supplier: '',
    acquisitionCost: 0,
    purchaseShippingProportional: 0,
    purchaseDiscount: 0,
    additionalCosts: 0,
    useCustomPackagingCost: false,
    customPackagingCost: 0,
    finishingTier: 'simples',
    complexityLevel: 'basico',
    useStoreDefaultMargin: true,
    desiredMarginPercent: 55,
    customPaymentFeePercent: null,
    notes: '',
    updatedAt: '',
  };
}

export function buildProductPricingRows(store: StoreData): {
  packagingSummary: PackagingCostSummary;
  rows: ProductPricingRow[];
} {
  const packagingSummary = calculatePackagingSummary(store.packagingMaterials, store.pricingSettings);
  const settings = store.pricingSettings;
  const defaultTiers = createDefaultFinishingTiers();
  const defaultComplexity = createDefaultComplexityLevels();
  const finishingTiers = { ...defaultTiers, ...(settings.finishingTiers || {}) };
  const complexityLevels = { ...defaultComplexity, ...(settings.complexityLevels || {}) };
  const competitorPrices = Array.isArray(store.competitorPrices) ? store.competitorPrices : [];

  const rows: ProductPricingRow[] = store.products.map((product) => {
    const cost = getOrEmptyCostConfig(product.id, store.productCosts[product.id]);
    const acq = Math.max(0, Number(cost.acquisitionCost) || 0);
    const shipProp = Math.max(0, Number(cost.purchaseShippingProportional) || 0);
    const disc = Math.max(0, Number(cost.purchaseDiscount) || 0);
    const addCost = Math.max(0, Number(cost.additionalCosts) || 0);

    const useCustomPackagingCost = Boolean(cost.useCustomPackagingCost);
    const customPackagingCost = round2(Math.max(0, Number(cost.customPackagingCost) || 0));
    const pkgCost = useCustomPackagingCost
      ? customPackagingCost
      : packagingSummary.weightedAveragePerPiece;

    const costComplete = round2(Math.max(0, acq + shipProp - disc + addCost) + pkgCost);

    const finishingTier: FinishingTier =
      cost.finishingTier && finishingTiers[cost.finishingTier] ? cost.finishingTier : 'simples';
    const complexityLevel: ComplexityLevel =
      cost.complexityLevel && complexityLevels[cost.complexityLevel] ? cost.complexityLevel : 'basico';

    const tierRule = finishingTiers[finishingTier];
    const complexityRule = complexityLevels[complexityLevel];

    const tierReferenceMarginPercent = round2(Math.max(0, Math.min(95, Number(tierRule.referenceMarginPercent) || 0)));
    const tierMinMarginPercent = round2(
      Math.max(0, Math.min(tierReferenceMarginPercent, Number(tierRule.minMarginPercent) || 0)),
    );
    const complexityAdjustmentPercent = round2(
      Math.max(0, Math.min(30, Number(complexityRule.marginAdjustmentPercent) || 0)),
    );

    const desiredMargin = cost.useStoreDefaultMargin
      ? round2(Math.min(95, tierReferenceMarginPercent + complexityAdjustmentPercent))
      : round2(Math.max(0, Math.min(95, Number(cost.desiredMarginPercent) || 0)));

    const paymentFee =
      cost.customPaymentFeePercent !== null && Number.isFinite(cost.customPaymentFeePercent)
        ? Math.max(0, cost.customPaymentFeePercent)
        : Math.max(0, settings.defaultCardFeePercent || settings.defaultPixFeePercent || 0);
    const otherTax = Math.max(0, Number(settings.defaultOtherTaxPercent) || 0);
    const totalFee = round2(paymentFee + otherTax);

    let formulaValid = true;
    let formulaError: string | undefined;
    let baseCalculatedPrice: number | null = null;
    let minAllowedPrice: number | null = null;
    let commercialSuggestedPrice: number | null = null;
    let breakEvenPrice: number | null = null;

    if (desiredMargin < 0 || totalFee < 0) {
      formulaValid = false;
      formulaError = 'Margem e taxas não podem ser negativas.';
    } else if (desiredMargin >= 99.5) {
      formulaValid = false;
      formulaError = 'A margem desejada deve ser menor que 99,5%.';
    } else if (totalFee >= 99.5) {
      formulaValid = false;
      formulaError = 'A soma das taxas percentuais deve ser menor que 99,5%.';
    } else {
      baseCalculatedPrice = round2(costComplete / (1 - desiredMargin / 100));
      minAllowedPrice = round2(costComplete / (1 - tierMinMarginPercent / 100));
      commercialSuggestedPrice = costComplete > 0 ? commercialRoundPrice(baseCalculatedPrice) : 0;
      breakEvenPrice = round2(costComplete / (1 - totalFee / 100));
    }

    const recommendedPrice = baseCalculatedPrice;
    const regionalBenchmark = buildRegionalBenchmark(
      competitorPrices,
      product,
      finishingTier,
      complexityLevel,
    );

    const decisionAlerts: string[] = [];
    let decisionStatus: PricingDecisionStatus = 'sem_referencia';
    let decisionTitle = 'Baseado em custo e categoria';
    let competitiveAlternativePrice: number | null = null;
    let diffFromMedianPercent: number | null = null;

    if (!formulaValid) {
      decisionStatus = 'incompativel';
      decisionTitle = 'Parâmetros inválidos para precificação';
      if (formulaError) decisionAlerts.push(formulaError);
    } else if (costComplete <= 0) {
      decisionStatus = 'sem_referencia';
      decisionTitle = 'Custo da peça não cadastrado';
      decisionAlerts.push(
        'Informe o custo de aquisição da peça (ou frete/embalagem) para gerar o preço sugerido.',
      );
    } else if (
      regionalBenchmark.isLimited ||
      regionalBenchmark.medianPrice === null ||
      commercialSuggestedPrice === null
    ) {
      decisionStatus = 'sem_referencia';
      decisionTitle = 'Baseado em custo e categoria';
      decisionAlerts.push(regionalBenchmark.message);
    } else {
      const median = regionalBenchmark.medianPrice;
      const floor = minAllowedPrice ?? costComplete;
      diffFromMedianPercent = round2(((commercialSuggestedPrice - median) / median) * 100);

      if (costComplete >= median || floor > median * 1.1) {
        decisionStatus = 'incompativel';
        decisionTitle = 'Alerta: custo incompatível com a mediana regional';
        competitiveAlternativePrice = round2(Math.max(costComplete, floor));
        decisionAlerts.push(
          `Mesmo com a margem mínima da categoria (${tierMinMarginPercent.toFixed(1)}%), o preço piso (${floor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}) ultrapassa a mediana regional (${median.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}). Revise o custo com o fornecedor ou posicione a peça como linha especial.`,
        );
      } else if (Math.abs(diffFromMedianPercent) <= 12) {
        decisionStatus = 'equilibrado';
        decisionTitle = 'Equilibrado com o mercado regional';
        if (
          baseCalculatedPrice !== null &&
          commercialSuggestedPrice > baseCalculatedPrice &&
          ((baseCalculatedPrice - median) / median) * 100 < diffFromMedianPercent
        ) {
          // Within healthy band — no negative alert needed
        }
      } else if (diffFromMedianPercent > 12) {
        decisionStatus = 'acima_mercado';
        decisionTitle = 'Preço sugerido acima da mediana regional';
        const lowerStep = previousCommercialStep(commercialSuggestedPrice);
        const baseWithinBand =
          baseCalculatedPrice !== null && ((baseCalculatedPrice - median) / median) * 100 <= 12;

        if (baseWithinBand && lowerStep >= floor) {
          competitiveAlternativePrice = lowerStep;
          decisionAlerts.push(
            `O arredondamento comercial para ${commercialSuggestedPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} elevou o preço para ${diffFromMedianPercent.toFixed(1)}% acima da mediana. O degrau inferior (${lowerStep.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}) ainda respeita sua margem mínima (${tierMinMarginPercent.toFixed(1)}%).`,
          );
        } else {
          const targetRaw = Math.max(floor, Math.min(median * 1.08, commercialSuggestedPrice));
          let candidate = commercialRoundPrice(targetRaw);
          if (((candidate - median) / median) * 100 > 12) {
            const stepped = previousCommercialStep(candidate);
            if (stepped >= floor) candidate = stepped;
          }
          competitiveAlternativePrice = round2(Math.max(floor, candidate));
          decisionAlerts.push(
            `O preço calculado ficou ${diffFromMedianPercent.toFixed(1)}% acima da mediana regional (${median.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}). Nenhuma redução automática foi aplicada para proteger sua margem.`,
          );
        }
      } else {
        decisionStatus = 'oportunidade_margem';
        decisionTitle = 'Oportunidade de margem competitiva';
        const midpoint = (commercialSuggestedPrice + median) / 2;
        competitiveAlternativePrice = round2(
          Math.max(commercialSuggestedPrice, commercialRoundPrice(midpoint)),
        );
        decisionAlerts.push(
          `O preço sugerido ficou ${Math.abs(diffFromMedianPercent).toFixed(1)}% abaixo da mediana regional (${median.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}). Avalie o preço intermediário ${competitiveAlternativePrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} para ganhar margem sem perder competitividade.`,
        );
      }
    }

    const suggestedBase = commercialSuggestedPrice ?? 0;
    const suggestedUnitProfitGross = round2(suggestedBase - costComplete);
    const suggestedGrossMarginPercent =
      suggestedBase > 0 ? round2((suggestedUnitProfitGross / suggestedBase) * 100) : 0;
    const feeOnSuggested = round2((suggestedBase * totalFee) / 100);
    const suggestedUnitProfitNet = round2(suggestedBase - costComplete - feeOnSuggested);
    const suggestedNetMarginPercent =
      suggestedBase > 0 ? round2((suggestedUnitProfitNet / suggestedBase) * 100) : 0;

    if (formulaValid && costComplete > 0 && totalFee > 0 && suggestedNetMarginPercent < tierMinMarginPercent * 0.7) {
      decisionAlerts.push(
        `Atenção às taxas (${totalFee.toFixed(1)}%): a margem líquida sobre o preço sugerido fica em ${suggestedNetMarginPercent.toFixed(1)}%.`,
      );
    }

    const effectivePrice = getEffectivePrice(product);
    const feeOnEffective = round2((effectivePrice * totalFee) / 100);
    const grossProfit = round2(effectivePrice - costComplete);
    const netProfitEstimated = round2(effectivePrice - costComplete - feeOnEffective);
    const marginPercentActual = effectivePrice > 0 ? round2((netProfitEstimated / effectivePrice) * 100) : 0;
    const belowRecommended =
      commercialSuggestedPrice !== null &&
      commercialSuggestedPrice > 0 &&
      effectivePrice + 0.01 < commercialSuggestedPrice;

    return {
      productId: product.id,
      name: product.name,
      slug: product.slug,
      category: product.category,
      material: product.material,
      status: product.status || 'active',
      stock: product.stock,
      minStock: typeof product.minStock === 'number' ? product.minStock : 3,
      salesCount: product.salesCount,
      sku: product.sku || cost.sku || '',
      supplier: cost.supplier || product.supplier || '',
      acquisitionCost: acq,
      purchaseShippingProportional: shipProp,
      purchaseDiscount: disc,
      additionalCosts: addCost,
      packagingEmbeddedCost: pkgCost,
      useCustomPackagingCost,
      customPackagingCost,
      costComplete,
      finishingTier,
      complexityLevel,
      tierReferenceMarginPercent,
      tierMinMarginPercent,
      complexityAdjustmentPercent,
      desiredMarginPercent: desiredMargin,
      useStoreDefaultMargin: cost.useStoreDefaultMargin,
      paymentFeePercent: paymentFee,
      otherTaxPercent: otherTax,
      totalFeePercent: totalFee,
      baseCalculatedPrice,
      minAllowedPrice,
      recommendedPrice,
      commercialSuggestedPrice,
      competitiveAlternativePrice,
      decisionStatus,
      decisionTitle,
      decisionAlerts,
      regionalBenchmark,
      diffFromMedianPercent,
      suggestedGrossMarginPercent,
      suggestedNetMarginPercent,
      suggestedUnitProfitGross,
      suggestedUnitProfitNet,
      formulaValid,
      formulaError,
      currentPrice: product.price,
      currentPromoPrice: product.promoPrice ?? null,
      effectivePrice,
      grossProfit,
      netProfitEstimated,
      marginPercentActual,
      belowRecommended,
      breakEvenPrice,
      notes: cost.notes,
    };
  });

  return { packagingSummary, rows };
}

export interface SimulationInput {
  costComplete: number;
  intendedPrice: number;
  desiredMarginPercent: number;
  promoDiscountPercent: number;
  cardFeePercent: number;
  otherTaxPercent: number;
  couponType: 'none' | 'percent' | 'fixed';
  couponValue: number;
  couponMinSubtotal: number;
  quantity: number;
}

export function runPriceSimulation(input: SimulationInput) {
  const costUnit = Math.max(0, Number(input.costComplete) || 0);
  const priceUnit = Math.max(0, Number(input.intendedPrice) || 0);
  const desiredMargin = Math.max(0, Math.min(99, Number(input.desiredMarginPercent) || 0));
  const promoPct = Math.max(0, Math.min(95, Number(input.promoDiscountPercent) || 0));
  const feePct = Math.max(0, Number(input.cardFeePercent) || 0) + Math.max(0, Number(input.otherTaxPercent) || 0);
  const qty = Math.max(1, Math.min(1000, Math.floor(Number(input.quantity) || 1)));

  const promoUnitPrice = round2(priceUnit * (1 - promoPct / 100));
  const promoSubtotal = round2(promoUnitPrice * qty);
  const originalSubtotal = round2(priceUnit * qty);

  let couponDiscount = 0;
  let couponApplied = false;
  if (input.couponType !== 'none' && promoSubtotal >= Math.max(0, Number(input.couponMinSubtotal) || 0)) {
    const val = Math.max(0, Number(input.couponValue) || 0);
    if (input.couponType === 'percent') {
      couponDiscount = round2((promoSubtotal * Math.min(95, val)) / 100);
    } else {
      couponDiscount = round2(Math.min(promoSubtotal, val));
    }
    couponApplied = couponDiscount > 0;
  }

  const finalRevenue = round2(Math.max(0, promoSubtotal - couponDiscount));
  const totalDiscount = round2(originalSubtotal - finalRevenue);
  const totalFees = round2((finalRevenue * Math.min(99.9, feePct)) / 100);
  const totalCost = round2(costUnit * qty);
  const profitAfterDiscount = round2(finalRevenue - totalCost - totalFees);
  const finalMarginPercent = finalRevenue > 0 ? round2((profitAfterDiscount / finalRevenue) * 100) : 0;

  const breakEvenUnit = feePct < 99.5 ? round2(costUnit / (1 - feePct / 100)) : null;
  const recommendedUnit = desiredMargin + feePct < 99.5 ? round2(costUnit / (1 - (desiredMargin + feePct) / 100)) : null;

  let warning: string | null = null;
  if (profitAfterDiscount < 0) {
    warning = 'Atenção: esta combinação gera PREJUÍZO líquido na venda.';
  } else if (finalMarginPercent < desiredMargin) {
    warning = `Atenção: a margem final (${finalMarginPercent.toFixed(1)}%) ficou abaixo da meta desejada (${desiredMargin.toFixed(1)}%).`;
  }

  return {
    originalPrice: originalSubtotal,
    originalUnitPrice: priceUnit,
    promoPrice: promoSubtotal,
    promoUnitPrice,
    couponApplied,
    couponDiscount,
    totalDiscount,
    finalRevenue,
    feesAmount: totalFees,
    totalCost,
    profitAfterDiscount,
    finalMarginPercent,
    breakEvenUnitPrice: breakEvenUnit,
    recommendedUnitPrice: recommendedUnit,
    quantity: qty,
    warning,
  };
}

/**
 * Synchronizes an Order into StoreData.orderFinancials idempotently.
 * When creating the snapshot for the first time, it locks the item-level cost snapshot
 * so future changes to product/packaging costs do NOT retroactively rewrite past sales.
 */
export function syncOrderFinancialSnapshot(
  store: StoreData,
  order: Order,
  overrides?: {
    amountPaid?: number;
    amountRefunded?: number;
    shippingSubsidized?: number;
    additionalOrderExpenses?: number;
  },
): OrderFinancialSnapshot {
  const existing = store.orderFinancials.find((s) => s.orderId === order.id);
  const deliveryMethod = order.deliveryMethod || 'shipping';
  const packagingSummary = calculatePackagingSummary(store.packagingMaterials, store.pricingSettings);
  const totalPieceQty = order.items.reduce((acc, i) => acc + i.quantity, 0);

  let itemsSnapshot: OrderItemCostSnapshot[];
  let totalProductCost: number;
  let packagingEmbeddedTotal: number;
  let packagingActualTotal: number;
  let paymentFeePercentApplied: number;

  if (existing && existing.isCostSnapshotLocked) {
    // Preserve locked historical costs!
    itemsSnapshot = existing.items;
    totalProductCost = existing.totalProductCost;
    packagingEmbeddedTotal = existing.packagingEmbeddedTotal;
    packagingActualTotal = existing.packagingActualTotal;
    paymentFeePercentApplied = existing.paymentFeePercentApplied;
  } else {
    itemsSnapshot = order.items.map((item) => {
      const product = store.products.find((p) => p.id === item.productId);
      const variation =
        item.variationId && product?.variations
          ? product.variations.find((v) => v.id === item.variationId)
          : undefined;
      const costCfg = getOrEmptyCostConfig(item.productId, store.productCosts[item.productId]);
      const acq =
        variation && typeof variation.costOverride === 'number' && variation.costOverride >= 0
          ? variation.costOverride
          : Math.max(0, Number(costCfg.acquisitionCost) || 0);
      const shipProp = Math.max(0, Number(costCfg.purchaseShippingProportional) || 0);
      const disc = Math.max(0, Number(costCfg.purchaseDiscount) || 0);
      const addCost = Math.max(0, Number(costCfg.additionalCosts) || 0);
      const pkgEmbedded = costCfg.useCustomPackagingCost
        ? round2(Math.max(0, Number(costCfg.customPackagingCost) || 0))
        : packagingSummary.weightedAveragePerPiece;
      const unitCostComplete = round2(Math.max(0, acq + shipProp - disc + addCost) + pkgEmbedded);
      return {
        productId: item.productId,
        sku: item.sku || product?.sku || '',
        variationSku: item.variationSku || variation?.sku || null,
        variationLabel: item.variationLabel || variation?.label || null,
        name: item.name,
        category: product?.category || 'colares',
        quantity: item.quantity,
        unitPricePracticed: item.unitPrice,
        lineRevenue: item.lineTotal,
        unitAcquisitionCost: acq,
        unitPurchaseShipping: shipProp,
        unitPurchaseDiscount: disc,
        unitAdditionalCost: addCost,
        unitPackagingEmbedded: pkgEmbedded,
        unitCostComplete,
        lineCostComplete: round2(unitCostComplete * item.quantity),
      };
    });

    totalProductCost = round2(
      itemsSnapshot.reduce(
        (acc, i) =>
          acc +
          Math.max(0, i.unitAcquisitionCost + i.unitPurchaseShipping - i.unitPurchaseDiscount + i.unitAdditionalCost) *
            i.quantity,
        0,
      ),
    );
    packagingEmbeddedTotal = round2(
      itemsSnapshot.reduce((acc, i) => acc + i.unitPackagingEmbedded * i.quantity, 0),
    );
    packagingActualTotal = calculateActualOrderPackaging(
      store.packagingMaterials,
      store.pricingSettings,
      deliveryMethod,
      totalPieceQty,
    );
    paymentFeePercentApplied = getDefaultPaymentFeePercent(store.pricingSettings, order.paymentMethod);
  }

  const revenueGross = round2(order.subtotal);
  const discountAmount = round2(order.discount || 0);
  const revenueNetSales = round2(Math.max(0, revenueGross - discountAmount));
  const shippingCharged = round2(deliveryMethod === 'pickup' ? 0 : order.shippingCost ?? 0);
  const shippingSubsidized = round2(
    overrides?.shippingSubsidized !== undefined
      ? Math.max(0, overrides.shippingSubsidized)
      : existing?.shippingSubsidized ?? 0,
  );
  const additionalOrderExpenses = round2(
    overrides?.additionalOrderExpenses !== undefined
      ? Math.max(0, overrides.additionalOrderExpenses)
      : existing?.additionalOrderExpenses ?? 0,
  );

  // Payment fee applies on the total charged amount when order is active
  const feeBase = round2(order.total);
  const paymentFeeAmount =
    order.paymentStatus === 'cancelled' || order.paymentStatus === 'refunded'
      ? 0
      : round2((feeBase * paymentFeePercentApplied) / 100);

  // Packaging variance = actual consumed - embedded average (positive = spent more than priced in)
  const packagingVariance = round2(packagingActualTotal - packagingEmbeddedTotal);

  // Gross profit deducts direct product cost + embedded packaging (NOT double counted!)
  const cogsTotal = round2(totalProductCost + packagingEmbeddedTotal);
  const grossProfit = round2(revenueNetSales - cogsTotal);

  // Net profit also adjusts for payment fees, packaging variance, subsidized shipping, and order-specific extras
  const netProfit =
    order.paymentStatus === 'cancelled' || order.paymentStatus === 'refunded'
      ? 0
      : round2(grossProfit - paymentFeeAmount - packagingVariance - shippingSubsidized - additionalOrderExpenses);

  let amountPaid = existing?.amountPaid ?? 0;
  let amountRefunded = existing?.amountRefunded ?? 0;
  if (overrides?.amountRefunded !== undefined) {
    amountRefunded = round2(Math.max(0, Math.min(order.total, overrides.amountRefunded)));
  }

  if (order.paymentStatus === 'paid') {
    amountPaid = round2(order.total);
    amountRefunded = 0;
  } else if (order.paymentStatus === 'awaiting_payment') {
    amountPaid = 0;
    amountRefunded = 0;
  } else if (order.paymentStatus === 'cancelled') {
    amountPaid = 0;
    amountRefunded = 0;
  } else if (order.paymentStatus === 'refunded') {
    amountPaid = round2(order.total);
    if (overrides?.amountRefunded === undefined && amountRefunded === 0) {
      amountRefunded = round2(order.total);
    }
  } else if (order.paymentStatus === 'partial') {
    if (overrides?.amountPaid !== undefined) {
      amountPaid = round2(Math.max(0, Math.min(order.total, overrides.amountPaid)));
    } else if (amountPaid <= 0 || amountPaid >= order.total) {
      amountPaid = round2(order.total * 0.5);
    }
  }

  const amountPending =
    order.paymentStatus === 'cancelled' || order.paymentStatus === 'refunded'
      ? 0
      : round2(Math.max(0, order.total - amountPaid));

  const now = new Date().toISOString();
  const snapshot: OrderFinancialSnapshot = {
    orderId: order.id,
    orderCode: order.code,
    orderDate: order.createdAt,
    customerName: order.customerName,
    deliveryMethod,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    revenueGross,
    discountAmount,
    couponCode: order.couponCode || null,
    revenueNetSales,
    shippingCharged,
    shippingSubsidized,
    items: itemsSnapshot,
    totalProductCost,
    packagingEmbeddedTotal,
    packagingActualTotal,
    packagingVariance,
    paymentFeePercentApplied,
    paymentFeeAmount,
    additionalOrderExpenses,
    grossProfit,
    netProfit,
    amountPaid,
    amountPending,
    amountRefunded,
    isCostSnapshotLocked: true,
    createdAt: existing?.createdAt || order.createdAt,
    updatedAt: now,
  };

  if (existing) {
    const idx = store.orderFinancials.findIndex((s) => s.orderId === order.id);
    if (idx !== -1) store.orderFinancials[idx] = snapshot;
  } else {
    store.orderFinancials.unshift(snapshot);
  }

  return snapshot;
}

export function reconcileAllOrders(store: StoreData): boolean {
  let changed = false;
  for (const order of store.orders) {
    const existing = store.orderFinancials.find((s) => s.orderId === order.id);
    if (!existing) {
      syncOrderFinancialSnapshot(store, order);
      changed = true;
    } else if (
      existing.paymentStatus !== order.paymentStatus ||
      existing.fulfillmentStatus !== order.fulfillmentStatus
    ) {
      syncOrderFinancialSnapshot(store, order);
      changed = true;
    }
  }
  return changed;
}

export interface FinanceFilters {
  period?: string; // 'day' | 'week' | 'month' | 'year' | 'custom' | 'all'
  startDate?: string;
  endDate?: string;
  productId?: string;
  category?: string;
  paymentMethod?: string;
  paymentStatus?: string;
}

function getDateRange(filters: FinanceFilters): { start: Date | null; end: Date | null } {
  const now = new Date();
  const period = filters.period || 'all';
  if (period === 'all') return { start: null, end: null };

  if (period === 'day') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return { start, end };
  }
  if (period === 'week') {
    const start = new Date(now);
    start.setDate(now.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    return { start, end: now };
  }
  if (period === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    return { start, end };
  }
  if (period === 'year') {
    const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0);
    const end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
    return { start, end };
  }
  if (period === 'custom') {
    const start = filters.startDate ? new Date(`${filters.startDate}T00:00:00`) : null;
    const end = filters.endDate ? new Date(`${filters.endDate}T23:59:59.999`) : null;
    return {
      start: start && !Number.isNaN(start.getTime()) ? start : null,
      end: end && !Number.isNaN(end.getTime()) ? end : null,
    };
  }
  return { start: null, end: null };
}

function inDateRange(isoDate: string, start: Date | null, end: Date | null): boolean {
  if (!start && !end) return true;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return false;
  if (start && d < start) return false;
  if (end && d > end) return false;
  return true;
}

export function buildFinanceDashboard(store: StoreData, filters: FinanceFilters = {}) {
  const { start, end } = getDateRange(filters);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);

  const filteredSnapshots = store.orderFinancials.filter((snap) => {
    if (!inDateRange(snap.orderDate, start, end)) return false;
    if (filters.paymentMethod && filters.paymentMethod !== 'all' && snap.paymentMethod !== filters.paymentMethod) {
      return false;
    }
    if (filters.paymentStatus && filters.paymentStatus !== 'all' && snap.paymentStatus !== filters.paymentStatus) {
      return false;
    }
    if (filters.productId && filters.productId !== 'all') {
      if (!snap.items.some((i) => i.productId === filters.productId)) return false;
    }
    if (filters.category && filters.category !== 'all') {
      if (!snap.items.some((i) => i.category === filters.category)) return false;
    }
    return true;
  });

  const filteredExpenses = store.expenses.filter((exp) => inDateRange(exp.date, start, end));

  const activeSnapshots = filteredSnapshots.filter(
    (s) => s.paymentStatus !== 'cancelled' && s.paymentStatus !== 'refunded',
  );

  const totalRevenue = round2(activeSnapshots.reduce((a, s) => a + s.revenueNetSales, 0));
  const monthlyRevenue = round2(
    store.orderFinancials
      .filter((s) => s.paymentStatus !== 'cancelled' && s.paymentStatus !== 'refunded' && new Date(s.orderDate) >= monthStart)
      .reduce((a, s) => a + s.revenueNetSales, 0),
  );
  const receivedRevenue = round2(filteredSnapshots.reduce((a, s) => a + Math.max(0, s.amountPaid - s.amountRefunded), 0));
  const pendingRevenue = round2(filteredSnapshots.reduce((a, s) => a + s.amountPending, 0));
  const refundedTotal = round2(filteredSnapshots.reduce((a, s) => a + s.amountRefunded, 0));
  const cancelledTotal = round2(
    filteredSnapshots.filter((s) => s.paymentStatus === 'cancelled').reduce((a, s) => a + s.revenueNetSales, 0),
  );

  const productDirectCost = round2(activeSnapshots.reduce((a, s) => a + s.totalProductCost, 0));
  const packagingEmbeddedTotal = round2(activeSnapshots.reduce((a, s) => a + s.packagingEmbeddedTotal, 0));
  const packagingActualTotal = round2(activeSnapshots.reduce((a, s) => a + s.packagingActualTotal, 0));
  const packagingVariance = round2(activeSnapshots.reduce((a, s) => a + s.packagingVariance, 0));
  const costOfGoodsSold = round2(productDirectCost + packagingEmbeddedTotal);

  const paymentFeesTotal = round2(activeSnapshots.reduce((a, s) => a + s.paymentFeeAmount, 0));
  const shippingSubsidizedTotal = round2(activeSnapshots.reduce((a, s) => a + s.shippingSubsidized, 0));
  const orderAdditionalExpenses = round2(activeSnapshots.reduce((a, s) => a + s.additionalOrderExpenses, 0));
  const operationalExpenses = round2(filteredExpenses.reduce((a, e) => a + e.value, 0));

  const grossProfit = round2(totalRevenue - costOfGoodsSold);
  const netProfit = round2(
    grossProfit - paymentFeesTotal - packagingVariance - shippingSubsidizedTotal - orderAdditionalExpenses - operationalExpenses,
  );

  // Accumulated profit distribution buckets (always global across store history)
  const bucketTotals: Record<DistributionBucket, { allocated: number; used: number; balance: number }> = {
    restock: { allocated: 0, used: 0, balance: 0 },
    reserve: { allocated: 0, used: 0, balance: 0 },
    investment: { allocated: 0, used: 0, balance: 0 },
    personal: { allocated: 0, used: 0, balance: 0 },
  };

  for (const entry of store.profitDistributions) {
    if (entry.type === 'allocation') {
      bucketTotals[entry.bucket].allocated = round2(bucketTotals[entry.bucket].allocated + entry.amount);
    } else {
      bucketTotals[entry.bucket].used = round2(bucketTotals[entry.bucket].used + entry.amount);
    }
  }
  for (const key of Object.keys(bucketTotals) as DistributionBucket[]) {
    bucketTotals[key].balance = round2(Math.max(0, bucketTotals[key].allocated - bucketTotals[key].used));
  }

  const dist = store.financeConfig.distribution;
  const positiveProfit = Math.max(0, netProfit);
  const projectedDistribution = {
    baseProfit: positiveProfit,
    restock: round2((positiveProfit * dist.restockPercent) / 100),
    reserve: round2((positiveProfit * dist.reservePercent) / 100),
    investment: round2((positiveProfit * dist.investmentPercent) / 100),
    personal: round2((positiveProfit * dist.personalWithdrawalPercent) / 100),
  };

  // Realized Cash Flow ledger (strictly realized cash inflows/outflows)
  const ledger: CashFlowEntry[] = [];
  for (const snap of store.orderFinancials) {
    if (snap.amountPaid > 0 && snap.paymentStatus !== 'cancelled') {
      ledger.push({
        id: `cf-ord-${snap.orderId}`,
        date: snap.orderDate.slice(0, 10),
        kind: 'inflow',
        category: 'venda_recebida',
        description: `Recebimento pedido ${snap.orderCode} (${snap.customerName})`,
        amount: snap.amountPaid,
        sourceType: 'order',
        sourceId: snap.orderId,
        createdAt: snap.orderDate,
      });
    }
    if (snap.amountRefunded > 0) {
      ledger.push({
        id: `cf-ref-${snap.orderId}`,
        date: snap.updatedAt.slice(0, 10),
        kind: 'outflow',
        category: 'estorno',
        description: `Estorno pedido ${snap.orderCode}`,
        amount: snap.amountRefunded,
        sourceType: 'order',
        sourceId: snap.orderId,
        createdAt: snap.updatedAt,
      });
    }
  }

  for (const exp of store.expenses) {
    ledger.push({
      id: `cf-exp-${exp.id}`,
      date: exp.date.slice(0, 10),
      kind: 'outflow',
      category: 'despesa',
      description: exp.description,
      amount: exp.value,
      sourceType: 'expense',
      sourceId: exp.id,
      notes: exp.notes,
      createdAt: exp.createdAt,
    });
  }

  for (const d of store.profitDistributions) {
    if (d.type === 'usage') {
      const cat =
        d.bucket === 'investment'
          ? 'investimento'
          : d.bucket === 'restock'
            ? 'reposicao_estoque'
            : d.bucket === 'personal'
              ? 'retirada_pessoal'
              : 'outros';
      ledger.push({
        id: `cf-dist-${d.id}`,
        date: d.date.slice(0, 10),
        kind: 'outflow',
        category: cat,
        description: d.description,
        amount: d.amount,
        sourceType: 'distribution',
        sourceId: d.id,
        createdAt: d.createdAt,
      });
    }
  }

  for (const m of store.manualCashFlow) {
    ledger.push(m);
  }

  ledger.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  let runningBalance = round2(store.financeConfig.initialCashBalance || 0);
  const cashFlowTimeline = ledger.map((entry) => {
    runningBalance = round2(runningBalance + (entry.kind === 'inflow' ? entry.amount : -entry.amount));
    return { ...entry, balanceAfter: runningBalance };
  });

  const reservedCommittedTotal = round2(
    bucketTotals.restock.balance +
      bucketTotals.reserve.balance +
      bucketTotals.investment.balance +
      bucketTotals.personal.balance,
  );
  const freeCashBalance = round2(runningBalance - reservedCommittedTotal);

  const kpis: FinanceDashboardKPIs = {
    totalRevenue,
    monthlyRevenue,
    receivedRevenue,
    pendingRevenue,
    refundedTotal,
    cancelledTotal,
    ordersCount: filteredSnapshots.length,
    paidOrdersCount: filteredSnapshots.filter((s) => s.paymentStatus === 'paid').length,
    partialOrdersCount: filteredSnapshots.filter((s) => s.paymentStatus === 'partial').length,
    pendingOrdersCount: filteredSnapshots.filter((s) => s.paymentStatus === 'awaiting_payment').length,
    cancelledOrdersCount: filteredSnapshots.filter((s) => s.paymentStatus === 'cancelled').length,
    refundedOrdersCount: filteredSnapshots.filter((s) => s.paymentStatus === 'refunded').length,
    costOfGoodsSold,
    productDirectCost,
    packagingEmbeddedTotal,
    packagingActualTotal,
    packagingVariance,
    operationalExpenses,
    paymentFeesTotal,
    shippingSubsidizedTotal,
    grossProfit,
    netProfit,
    cashBalance: runningBalance,
    reservedCommittedTotal,
    freeCashBalance,
    investmentsMadeTotal: bucketTotals.investment.used,
    personalWithdrawalsTotal: bucketTotals.personal.used,
    restockBalance: bucketTotals.restock.balance,
    reserveBalance: bucketTotals.reserve.balance,
    investmentBalance: bucketTotals.investment.balance,
    personalBalance: bucketTotals.personal.balance,
    projectedDistribution,
  };

  // Monthly chart series (last 6 months or active months)
  const monthlyMap = new Map<string, { month: string; faturamento: number; lucro: number; despesas: number }>();
  for (const s of activeSnapshots) {
    const m = s.orderDate.slice(0, 7);
    const cur = monthlyMap.get(m) || { month: m, faturamento: 0, lucro: 0, despesas: 0 };
    cur.faturamento = round2(cur.faturamento + s.revenueNetSales);
    cur.lucro = round2(cur.lucro + s.netProfit);
    monthlyMap.set(m, cur);
  }
  for (const e of filteredExpenses) {
    const m = e.date.slice(0, 7);
    const cur = monthlyMap.get(m) || { month: m, faturamento: 0, lucro: 0, despesas: 0 };
    cur.despesas = round2(cur.despesas + e.value);
    cur.lucro = round2(cur.lucro - e.value);
    monthlyMap.set(m, cur);
  }
  const monthlySeries = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));

  // Expense breakdown by category
  const expByCatMap = new Map<string, number>();
  for (const e of filteredExpenses) {
    expByCatMap.set(e.category, round2((expByCatMap.get(e.category) || 0) + e.value));
  }
  const expensesByCategory = Array.from(expByCatMap.entries()).map(([category, total]) => ({
    category,
    total,
  }));

  // Filtered cash flow entries
  const filteredCashFlow = cashFlowTimeline.filter((c) => inDateRange(c.date, start, end)).reverse();

  return {
    kpis,
    orderFinancials: filteredSnapshots,
    expenses: filteredExpenses,
    expensesByCategory,
    monthlySeries,
    cashFlow: filteredCashFlow,
    bucketTotals,
    profitDistributions: store.profitDistributions,
    financeConfig: store.financeConfig,
  };
}

/**
 * Real server-side Gemini AI Financial Assistant grounded exclusively in Lunéa Joias' live store data.
 */
export async function askFinancialAssistant(store: StoreData, question: string): Promise<string> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'Chave GEMINI_API_KEY não encontrada no servidor. Configure-a em Settings > Secrets para ativar o Assistente Financeiro com IA.',
    );
  }

  reconcileAllOrders(store);
  const allDash = buildFinanceDashboard(store, { period: 'all' });
  const monthDash = buildFinanceDashboard(store, { period: 'month' });
  const pricing = buildProductPricingRows(store);

  const productMarginTop = [...pricing.rows]
    .sort((a, b) => b.marginPercentActual - a.marginPercentActual)
    .slice(0, 5)
    .map((r) => ({
      name: r.name,
      currentPrice: r.effectivePrice,
      costComplete: r.costComplete,
      recommendedPrice: r.recommendedPrice,
      marginPercentActual: r.marginPercentActual,
      estimatedNetProfitUnit: r.netProfitEstimated,
      belowRecommended: r.belowRecommended,
    }));

  const belowRecommended = pricing.rows
    .filter((r) => r.belowRecommended)
    .map((r) => ({
      name: r.name,
      effectivePrice: r.effectivePrice,
      recommendedPrice: r.recommendedPrice,
      gap: r.recommendedPrice !== null ? round2(r.recommendedPrice - r.effectivePrice) : null,
    }));

  const profitByProductMap = new Map<string, { name: string; qty: number; revenue: number; profit: number }>();
  for (const snap of store.orderFinancials) {
    if (snap.paymentStatus === 'cancelled' || snap.paymentStatus === 'refunded') continue;
    for (const item of snap.items) {
      const cur = profitByProductMap.get(item.productId) || {
        name: item.name,
        qty: 0,
        revenue: 0,
        profit: 0,
      };
      cur.qty += item.quantity;
      cur.revenue = round2(cur.revenue + item.lineRevenue);
      cur.profit = round2(cur.profit + (item.lineRevenue - item.lineCostComplete));
      profitByProductMap.set(item.productId, cur);
    }
  }

  const contextSnapshot = {
    dataGeracao: new Date().toISOString().slice(0, 10),
    resumoMesAtual: monthDash.kpis,
    resumoGeral: allDash.kpis,
    embalagem: pricing.packagingSummary,
    distribuicaoConfigurada: store.financeConfig.distribution,
    saldosAcumuladosPorReserva: allDash.bucketTotals,
    maioresDespesas: [...store.expenses]
      .sort((a, b) => b.value - a.value)
      .slice(0, 8)
      .map((e) => ({ data: e.date, categoria: e.category, descricao: e.description, valor: e.value })),
    produtosComMaiorMargem: productMarginTop,
    produtosAbaixoDoRecomendado: belowRecommended,
    lucroBrutoPorProdutoVendido: Array.from(profitByProductMap.values()).sort((a, b) => b.profit - a.profit).slice(0, 8),
    totalProdutosCadastrados: store.products.length,
    produtosSemCustoAquisicao: pricing.rows.filter((r) => r.acquisitionCost <= 0).map((r) => r.name),
  };

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const systemInstruction = [
    'Você é o Assistente Financeiro da Lunéa Joias, uma loja de joias em prata 925 e prata 925 banhada a ouro 18k.',
    'Responda SEMPRE em português do Brasil, de forma clara, elegante, objetiva e direta.',
    'Use EXCLUSIVAMENTE os números reais fornecidos no JSON de contexto abaixo. Nunca invente vendas, custos ou valores fictícios.',
    'Se algum dado necessário estiver zerado ou não cadastrado (por exemplo, custo de aquisição de produtos = 0, nenhuma venda registrada ainda, ou nenhuma embalagem cadastrada), diga isso claramente e oriente o administrador a preenchê-lo no painel de Precificação ou Financeiro.',
    'Diferencie sempre faturamento bruto, dinheiro recebido em caixa, lucro líquido estimado e valores reservados/comprometidos.',
    'Evite tabelas complexas em Markdown; use frases curtas e listas simples com hífen.',
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: `Dados reais atuais da Lunéa Joias (JSON):\n${JSON.stringify(contextSnapshot)}\n\nPergunta da administradora:\n${question}`,
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const output = interaction.output_text?.trim();
  if (!output) {
    throw new Error('O assistente não retornou resposta para esta pergunta. Tente reformular.');
  }
  return output;
}

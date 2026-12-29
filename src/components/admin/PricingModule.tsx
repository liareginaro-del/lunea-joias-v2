import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Box,
  Calculator,
  Check,
  ExternalLink,
  History,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  CompetitorPriceRef,
  ComplexityLevel,
  FinishingTier,
  MaterialLabel,
  PackagingCategory,
  PackagingCostSummary,
  PackagingMaterial,
  PriceHistoryEntry,
  PricingDecisionStatus,
  PricingSettings,
  ProductCategory,
  ProductPricingRow,
} from '../../types';
import {
  CATEGORY_LABELS,
  COMPLEXITY_LEVEL_LABELS,
  FINISHING_TIER_LABELS,
  PRICING_DECISION_LABELS,
  PRODUCT_CATEGORY_LIST,
  REGIONAL_REFERENCE_STORES,
  apiRequest,
  formatBRL,
  safeImageUrl,
} from '../../lib/storefront';

interface PricingModuleProps {
  adminToken: string;
  onStoreChanged: () => void;
}

type SubTab = 'auto' | 'concorrencia' | 'custos' | 'embalagens' | 'simulador' | 'historico' | 'margens';

interface PricingOverview {
  pricingSettings: PricingSettings;
  packagingMaterials: PackagingMaterial[];
  packagingSummary: PackagingCostSummary;
  competitorPrices: CompetitorPriceRef[];
  productRows: ProductPricingRow[];
  priceHistory: PriceHistoryEntry[];
}

const PKG_CATEGORY_LABELS: Record<PackagingCategory, string> = {
  sacolinha: 'Sacolinhas personalizadas',
  caixinha_envio: 'Caixinhas de envio',
  saquinho_organza: 'Saquinhos de organza',
  tag: 'Tags',
  cartao_visita: 'Cartões de visita',
  brinde: 'Brindes',
  outros: 'Outros materiais',
};

const FINISHING_TIER_KEYS: FinishingTier[] = ['simples', 'pedrarias', 'cravejadas'];
const COMPLEXITY_LEVEL_KEYS: ComplexityLevel[] = ['basico', 'intermediario', 'elaborado', 'premium'];

function getDecisionStyle(status: PricingDecisionStatus): string {
  switch (status) {
    case 'equilibrado':
      return 'border-[#2A7E82]/30 bg-[#EAF3F3] text-[#21666A]';
    case 'acima_mercado':
      return 'border-[#E6D5B8] bg-[#FAF5E9] text-[#8A6D3B]';
    case 'oportunidade_margem':
      return 'border-[#2A7E82]/30 bg-[#F2F7F7] text-[#21666A]';
    case 'incompativel':
      return 'border-red-200 bg-red-50 text-red-700';
    default:
      return 'border-[#E5DFD5] bg-[#FAF8F4] text-[#4F4B45]';
  }
}

function getSafeExternalUrl(raw: string): string | null {
  const safe = safeImageUrl(raw);
  if (!safe) return null;
  if (safe.startsWith('http://') || safe.startsWith('https://')) return safe;
  return null;
}

interface SimulationResult {
  originalPrice: number;
  originalUnitPrice: number;
  promoPrice: number;
  promoUnitPrice: number;
  couponApplied: boolean;
  couponDiscount: number;
  totalDiscount: number;
  finalRevenue: number;
  feesAmount: number;
  totalCost: number;
  profitAfterDiscount: number;
  finalMarginPercent: number;
  breakEvenUnitPrice: number | null;
  recommendedUnitPrice: number | null;
  quantity: number;
  warning: string | null;
}

const emptyCompetitorForm = () => ({
  id: '',
  storeName: '',
  city: '',
  productName: '',
  category: 'aneis' as ProductCategory,
  material: 'Prata 925' as MaterialLabel,
  finishingTier: 'simples' as FinishingTier,
  complexityLevel: 'basico' as ComplexityLevel,
  hasStones: false,
  isPave: false,
  price: '',
  sourceUrl: '',
  notes: '',
  researchedAt: new Date().toISOString().slice(0, 10),
});

export function PricingModule({ adminToken, onStoreChanged }: PricingModuleProps) {
  const [subTab, setSubTab] = useState<SubTab>('auto');
  const [overview, setOverview] = useState<PricingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Selected product in auto pricing
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [applyPriceDraft, setApplyPriceDraft] = useState<string>('');
  const [applyReason, setApplyReason] = useState<string>('');

  // Store pricing settings draft
  const [settingsDraft, setSettingsDraft] = useState<PricingSettings | null>(null);

  // Product cost edit draft
  const [costDraft, setCostDraft] = useState({
    productId: '',
    sku: '',
    supplier: '',
    acquisitionCost: '0',
    purchaseShippingProportional: '0',
    purchaseDiscount: '0',
    additionalCosts: '0',
    useCustomPackagingCost: false,
    customPackagingCost: '0',
    finishingTier: 'simples' as FinishingTier,
    complexityLevel: 'basico' as ComplexityLevel,
    useStoreDefaultMargin: true,
    desiredMarginPercent: '55',
    customPaymentFeePercent: '',
    notes: '',
  });

  // Regional competitor benchmarking form & filters
  const [compForm, setCompForm] = useState(emptyCompetitorForm());
  const [compFilterCategory, setCompFilterCategory] = useState<string>('all');
  const [compFilterTier, setCompFilterTier] = useState<string>('all');
  const [compFilterQuery, setCompFilterQuery] = useState<string>('');

  // New packaging material form
  const [pkgForm, setPkgForm] = useState({
    name: '',
    category: 'sacolinha' as PackagingCategory,
    supplier: '',
    lastPurchaseTotal: '',
    lastPurchaseQty: '',
    lastPurchaseDate: new Date().toISOString().slice(0, 10),
    minStock: '10',
  });

  // Restock modal state (inline per material)
  const [restockTargetId, setRestockTargetId] = useState<string | null>(null);
  const [restockForm, setRestockForm] = useState({
    totalValue: '',
    quantity: '',
    supplier: '',
    date: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  // Simulator state
  const [simForm, setSimForm] = useState({
    productId: '',
    costComplete: '40',
    intendedPrice: '99.9',
    desiredMarginPercent: '55',
    promoDiscountPercent: '0',
    cardFeePercent: '0',
    otherTaxPercent: '0',
    couponType: 'none' as 'none' | 'percent' | 'fixed',
    couponValue: '10',
    couponMinSubtotal: '100',
    quantity: '1',
  });
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);

  const flash = (type: 'ok' | 'err', text: string) => {
    setMsg({ type, text });
    window.setTimeout(() => setMsg(null), 5000);
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<PricingOverview>('/api/admin/pricing/overview', {}, adminToken);
      setOverview(data);
      setSettingsDraft(data.pricingSettings);
      if (!selectedProductId && data.productRows.length > 0) {
        const first = data.productRows[0];
        setSelectedProductId(first.productId);
        setApplyPriceDraft(String(first.commercialSuggestedPrice ?? first.recommendedPrice ?? first.currentPrice));
      }
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao carregar dados de precificação.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, selectedProductId]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const selectedRow = overview?.productRows.find((r) => r.productId === selectedProductId) || null;

  useEffect(() => {
    if (selectedRow) {
      setCostDraft({
        productId: selectedRow.productId,
        sku: selectedRow.sku || '',
        supplier: selectedRow.supplier || '',
        acquisitionCost: String(selectedRow.acquisitionCost),
        purchaseShippingProportional: String(selectedRow.purchaseShippingProportional),
        purchaseDiscount: String(selectedRow.purchaseDiscount),
        additionalCosts: String(selectedRow.additionalCosts),
        useCustomPackagingCost: selectedRow.useCustomPackagingCost,
        customPackagingCost: String(selectedRow.customPackagingCost),
        finishingTier: selectedRow.finishingTier,
        complexityLevel: selectedRow.complexityLevel,
        useStoreDefaultMargin: selectedRow.useStoreDefaultMargin,
        desiredMarginPercent: String(selectedRow.desiredMarginPercent),
        customPaymentFeePercent: selectedRow.paymentFeePercent > 0 ? String(selectedRow.paymentFeePercent) : '',
        notes: selectedRow.notes || '',
      });
      setApplyPriceDraft(
        String(selectedRow.commercialSuggestedPrice ?? selectedRow.recommendedPrice ?? selectedRow.currentPrice),
      );
    }
  }, [selectedRow?.productId]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settingsDraft) return;
    try {
      await apiRequest('/api/admin/pricing/settings', { method: 'PUT', body: JSON.stringify(settingsDraft) }, adminToken);
      flash('ok', 'Regras de acabamento, complexidade, taxas e embalagens salvas.');
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    }
  };

  const handleSaveProductCost = async (e: FormEvent) => {
    e.preventDefault();
    if (!costDraft.productId) return;
    try {
      const res = await apiRequest<{ productRows: ProductPricingRow[] }>(
        `/api/admin/pricing/products/${costDraft.productId}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            supplier: costDraft.supplier,
            acquisitionCost: Number(costDraft.acquisitionCost) || 0,
            purchaseShippingProportional: Number(costDraft.purchaseShippingProportional) || 0,
            purchaseDiscount: Number(costDraft.purchaseDiscount) || 0,
            additionalCosts: Number(costDraft.additionalCosts) || 0,
            useCustomPackagingCost: costDraft.useCustomPackagingCost,
            customPackagingCost: Number(costDraft.customPackagingCost) || 0,
            finishingTier: costDraft.finishingTier,
            complexityLevel: costDraft.complexityLevel,
            useStoreDefaultMargin: costDraft.useStoreDefaultMargin,
            desiredMarginPercent: Number(costDraft.desiredMarginPercent) || 0,
            customPaymentFeePercent: costDraft.customPaymentFeePercent === '' ? null : Number(costDraft.customPaymentFeePercent),
            notes: costDraft.notes,
          }),
        },
        adminToken,
      );
      const updated = res.productRows.find((r) => r.productId === costDraft.productId);
      if (updated) {
        setApplyPriceDraft(String(updated.commercialSuggestedPrice ?? updated.recommendedPrice ?? updated.currentPrice));
      }
      flash('ok', 'Custos, acabamento e complexidade atualizados. O preço no site só muda após sua confirmação.');
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao salvar custos.');
    }
  };

  const handleApplyPrice = async () => {
    if (!selectedRow) return;
    const val = Number(applyPriceDraft);
    if (!Number.isFinite(val) || val <= 0) {
      flash('err', 'Informe um preço válido maior que zero.');
      return;
    }
    try {
      await apiRequest(
        `/api/admin/pricing/products/${selectedRow.productId}/apply-price`,
        {
          method: 'POST',
          body: JSON.stringify({ newPrice: val, reason: applyReason || 'Confirmado pela Precificação Inteligente' }),
        },
        adminToken,
      );
      setApplyReason('');
      flash('ok', `Preço de "${selectedRow.name}" publicado no site por ${formatBRL(val)} e registrado no histórico.`);
      await loadOverview();
      onStoreChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao aplicar novo preço.');
    }
  };

  const handleSaveCompetitor = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        storeName: compForm.storeName,
        city: compForm.city,
        productName: compForm.productName,
        category: compForm.category,
        material: compForm.material,
        finishingTier: compForm.finishingTier,
        complexityLevel: compForm.complexityLevel,
        hasStones: compForm.hasStones || compForm.finishingTier !== 'simples',
        isPave: compForm.isPave || compForm.finishingTier === 'cravejadas',
        price: Number(compForm.price) || 0,
        sourceUrl: compForm.sourceUrl,
        notes: compForm.notes,
        researchedAt: compForm.researchedAt,
      };
      if (compForm.id) {
        await apiRequest(`/api/admin/pricing/competitors/${compForm.id}`, { method: 'PUT', body: JSON.stringify(payload) }, adminToken);
        flash('ok', 'Referência regional atualizada.');
      } else {
        await apiRequest('/api/admin/pricing/competitors', { method: 'POST', body: JSON.stringify(payload) }, adminToken);
        flash('ok', 'Referência regional cadastrada e já integrada ao cálculo da mediana.');
      }
      setCompForm(emptyCompetitorForm());
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao salvar referência regional.');
    }
  };

  const handleEditCompetitor = (ref: CompetitorPriceRef) => {
    setCompForm({
      id: ref.id,
      storeName: ref.storeName,
      city: ref.city,
      productName: ref.productName,
      category: ref.category,
      material: ref.material,
      finishingTier: ref.finishingTier,
      complexityLevel: ref.complexityLevel,
      hasStones: ref.hasStones,
      isPave: ref.isPave,
      price: String(ref.price),
      sourceUrl: ref.sourceUrl,
      notes: ref.notes,
      researchedAt: ref.researchedAt,
    });
  };

  const handleDeleteCompetitor = async (id: string) => {
    try {
      await apiRequest(`/api/admin/pricing/competitors/${id}`, { method: 'DELETE' }, adminToken);
      if (compForm.id === id) setCompForm(emptyCompetitorForm());
      flash('ok', 'Referência regional removida.');
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao excluir referência.');
    }
  };

  const handleCreatePackaging = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(
        '/api/admin/packaging',
        {
          method: 'POST',
          body: JSON.stringify({
            name: pkgForm.name,
            category: pkgForm.category,
            supplier: pkgForm.supplier,
            lastPurchaseTotal: Number(pkgForm.lastPurchaseTotal) || 0,
            lastPurchaseQty: Number(pkgForm.lastPurchaseQty) || 0,
            lastPurchaseDate: pkgForm.lastPurchaseDate,
            minStock: Number(pkgForm.minStock) || 0,
          }),
        },
        adminToken,
      );
      setPkgForm({
        name: '',
        category: 'sacolinha',
        supplier: '',
        lastPurchaseTotal: '',
        lastPurchaseQty: '',
        lastPurchaseDate: new Date().toISOString().slice(0, 10),
        minStock: '10',
      });
      flash('ok', 'Material de embalagem cadastrado.');
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao cadastrar material.');
    }
  };

  const handleRestock = async (e: FormEvent) => {
    e.preventDefault();
    if (!restockTargetId) return;
    try {
      await apiRequest(
        `/api/admin/packaging/${restockTargetId}/restock`,
        {
          method: 'POST',
          body: JSON.stringify({
            totalValue: Number(restockForm.totalValue) || 0,
            quantity: Number(restockForm.quantity) || 0,
            supplier: restockForm.supplier,
            date: restockForm.date,
            notes: restockForm.notes,
          }),
        },
        adminToken,
      );
      setRestockTargetId(null);
      setRestockForm({ totalValue: '', quantity: '', supplier: '', date: new Date().toISOString().slice(0, 10), notes: '' });
      flash('ok', 'Reposição registrada e custo unitário atualizado preservando o histórico.');
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao registrar reposição.');
    }
  };

  const handleDeletePackaging = async (id: string) => {
    try {
      await apiRequest(`/api/admin/packaging/${id}`, { method: 'DELETE' }, adminToken);
      flash('ok', 'Material removido.');
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao excluir material.');
    }
  };

  const handleSimulate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ result: SimulationResult }>(
        '/api/admin/pricing/simulate',
        {
          method: 'POST',
          body: JSON.stringify({
            costComplete: Number(simForm.costComplete) || 0,
            intendedPrice: Number(simForm.intendedPrice) || 0,
            desiredMarginPercent: Number(simForm.desiredMarginPercent) || 0,
            promoDiscountPercent: Number(simForm.promoDiscountPercent) || 0,
            cardFeePercent: Number(simForm.cardFeePercent) || 0,
            otherTaxPercent: Number(simForm.otherTaxPercent) || 0,
            couponType: simForm.couponType,
            couponValue: Number(simForm.couponValue) || 0,
            couponMinSubtotal: Number(simForm.couponMinSubtotal) || 0,
            quantity: Number(simForm.quantity) || 1,
          }),
        },
        adminToken,
      );
      setSimResult(res.result);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro na simulação.');
    }
  };

  if (loading && !overview) {
    return <p className="text-sm text-[#68645D] py-10">Carregando módulo de precificação...</p>;
  }
  if (!overview || !settingsDraft) return null;

  const pkgSum = overview.packagingSummary;
  const competitorList = overview.competitorPrices || [];
  const filteredCompetitors = competitorList.filter((c) => {
    if (compFilterCategory !== 'all' && c.category !== compFilterCategory) return false;
    if (compFilterTier !== 'all' && c.finishingTier !== compFilterTier) return false;
    if (compFilterQuery.trim()) {
      const q = compFilterQuery.trim().toLowerCase();
      if (
        !c.storeName.toLowerCase().includes(q) &&
        !c.productName.toLowerCase().includes(q) &&
        !c.city.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5DFD5] pb-4">
        {[
          { id: 'auto', label: 'Precificação inteligente', icon: Tag },
          { id: 'concorrencia', label: `Concorrência regional (${competitorList.length})`, icon: Scale },
          { id: 'custos', label: 'Regras & custos', icon: Layers },
          { id: 'embalagens', label: 'Embalagens', icon: Box },
          { id: 'simulador', label: 'Simulador', icon: Calculator },
          { id: 'historico', label: 'Histórico', icon: History },
          { id: 'margens', label: 'Margens', icon: BarChart3 },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id as SubTab)}
              className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors ${
                subTab === item.id
                  ? 'border-[#2A7E82] bg-[#EAF3F3] text-[#21666A]'
                  : 'border-[#E5DFD5] bg-white text-[#68645D] hover:text-[#242321]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {msg && (
        <div
          className={`border px-4 py-2.5 text-xs font-medium ${
            msg.type === 'ok'
              ? 'border-[#2A7E82]/30 bg-[#EAF3F3] text-[#21666A]'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* ---------------- PRECIFICAÇÃO INTELIGENTE ---------------- */}
      {subTab === 'auto' && (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6">
          <div className="border border-[#E5DFD5] bg-white divide-y divide-[#E5DFD5] self-start max-h-[780px] overflow-y-auto">
            <div className="p-3 bg-[#F3EFE8] text-xs font-medium text-[#4F4B45]">
              Selecione um produto ({overview.productRows.length})
            </div>
            {overview.productRows.map((row) => (
              <button
                key={row.productId}
                type="button"
                onClick={() => setSelectedProductId(row.productId)}
                className={`w-full text-left p-3.5 text-xs transition-colors ${
                  selectedProductId === row.productId ? 'bg-[#EAF3F3]/60 border-l-2 border-l-[#2A7E82]' : 'hover:bg-[#FAF8F4]'
                }`}
              >
                <div className="flex justify-between gap-2">
                  <span className="font-medium text-[#242321]">{row.name}</span>
                  <span className="tabular-nums shrink-0 font-medium">{formatBRL(row.effectivePrice)}</span>
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-[#68645D]">
                  <span>
                    {row.sku || CATEGORY_LABELS[row.category]} · {FINISHING_TIER_LABELS[row.finishingTier]}
                  </span>
                </div>
                <div className="mt-1 flex justify-between text-[11px]">
                  <span className="text-[#68645D]">{COMPLEXITY_LEVEL_LABELS[row.complexityLevel]}</span>
                  {row.decisionStatus === 'incompativel' ? (
                    <span className="text-red-700 font-medium">Custo x mercado</span>
                  ) : row.decisionStatus === 'acima_mercado' ? (
                    <span className="text-[#A68B5B] font-medium">Acima mediana</span>
                  ) : row.decisionStatus === 'oportunidade_margem' ? (
                    <span className="text-[#21666A] font-medium">Oportunidade</span>
                  ) : row.decisionStatus === 'equilibrado' ? (
                    <span className="text-[#21666A]">Equilibrado</span>
                  ) : row.acquisitionCost <= 0 ? (
                    <span className="text-[#68645D]">Custo pendente</span>
                  ) : (
                    <span className="text-[#4F4B45] tabular-nums">
                      Sug: {row.commercialSuggestedPrice !== null ? formatBRL(row.commercialSuggestedPrice) : '—'}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>

          {selectedRow && (
            <div className="space-y-6">
              {/* Smart Pricing Results Panel */}
              <div className="border border-[#E5DFD5] bg-white p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5DFD5] pb-4">
                  <div className="space-y-1">
                    <p className="text-[11px] text-[#A68B5B] font-medium tracking-wider uppercase">
                      {CATEGORY_LABELS[selectedRow.category]} · {selectedRow.sku || `ID: ${selectedRow.productId.slice(0, 12)}`}
                    </p>
                    <h3 className="font-serif text-3xl font-medium text-[#242321]">{selectedRow.name}</h3>
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                      <span className="border border-[#E5DFD5] bg-[#FAF8F4] px-2.5 py-0.5 text-[#242321] font-medium">
                        {FINISHING_TIER_LABELS[selectedRow.finishingTier]} ({selectedRow.tierReferenceMarginPercent}%)
                      </span>
                      <span className="border border-[#E5DFD5] bg-[#FAF8F4] px-2.5 py-0.5 text-[#4F4B45]">
                        {COMPLEXITY_LEVEL_LABELS[selectedRow.complexityLevel]} (+{selectedRow.complexityAdjustmentPercent}%)
                      </span>
                      <span className="text-[#68645D]">
                        Fornecedor: {selectedRow.supplier || 'Não informado'} · Estoque: {selectedRow.stock} un.
                      </span>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-[11px] text-[#68645D]">Preço publicado no site</p>
                    <p className="font-serif text-3xl font-medium text-[#242321]">{formatBRL(selectedRow.effectivePrice)}</p>
                    {selectedRow.currentPromoPrice && (
                      <p className="text-[11px] text-[#68645D]">De {formatBRL(selectedRow.currentPrice)} (promoção ativa)</p>
                    )}
                  </div>
                </div>

                {/* Decision Banner */}
                <div className={`border p-3.5 text-xs space-y-1.5 ${getDecisionStyle(selectedRow.decisionStatus)}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium flex items-center gap-2">
                      {(selectedRow.decisionStatus === 'incompativel' || selectedRow.decisionStatus === 'acima_mercado') && (
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                      )}
                      {PRICING_DECISION_LABELS[selectedRow.decisionStatus]} — {selectedRow.decisionTitle}
                    </p>
                    {selectedRow.diffFromMedianPercent !== null && (
                      <span className="tabular-nums font-medium">
                        {selectedRow.diffFromMedianPercent > 0 ? '+' : ''}
                        {selectedRow.diffFromMedianPercent.toFixed(1)}% vs mediana regional
                      </span>
                    )}
                  </div>
                  {selectedRow.decisionAlerts.map((alert, idx) => (
                    <p key={idx} className="text-[11px] leading-relaxed">
                      {alert}
                    </p>
                  ))}
                  {selectedRow.competitiveAlternativePrice !== null && (
                    <div className="pt-1 flex flex-wrap items-center gap-3">
                      <span className="text-[11px] tabular-nums">
                        Alternativa {selectedRow.decisionStatus === 'oportunidade_margem' ? 'intermediária' : 'competitiva (respeitando piso)'}:{' '}
                        <strong>{formatBRL(selectedRow.competitiveAlternativePrice)}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setApplyPriceDraft(String(selectedRow.competitiveAlternativePrice))}
                        className="border border-current px-2.5 py-1 text-[11px] font-medium hover:opacity-80"
                      >
                        Carregar no campo de confirmação
                      </button>
                    </div>
                  )}
                </div>

                {/* Main Price Result Indicators */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div className="bg-[#FAF8F4] border border-[#E5DFD5] p-3.5">
                    <p className="text-[11px] text-[#68645D]">Custo total unitário</p>
                    <p className="font-serif text-2xl font-medium text-[#242321] mt-0.5">{formatBRL(selectedRow.costComplete)}</p>
                    <p className="text-[10px] text-[#68645D] mt-0.5">
                      {selectedRow.useCustomPackagingCost ? 'Embalagem personalizada' : 'Embalagem média pond.'}
                    </p>
                  </div>
                  <div className="bg-[#FAF8F4] border border-[#E5DFD5] p-3.5">
                    <p className="text-[11px] text-[#68645D]">Preço calculado (base)</p>
                    <p className="font-serif text-2xl font-medium text-[#242321] mt-0.5">
                      {selectedRow.baseCalculatedPrice !== null ? formatBRL(selectedRow.baseCalculatedPrice) : '—'}
                    </p>
                    <p className="text-[10px] text-[#68645D] mt-0.5">
                      Margem meta: {selectedRow.desiredMarginPercent.toFixed(1)}%
                    </p>
                  </div>
                  <div className="bg-[#EAF3F3] border border-[#2A7E82]/40 p-3.5">
                    <p className="text-[11px] text-[#21666A] font-medium">Sugerido comercial (.90)</p>
                    <p className="font-serif text-2xl font-medium text-[#21666A] mt-0.5">
                      {selectedRow.commercialSuggestedPrice !== null ? formatBRL(selectedRow.commercialSuggestedPrice) : '—'}
                    </p>
                    <p className="text-[10px] text-[#21666A] mt-0.5">
                      Piso mín.: {selectedRow.minAllowedPrice !== null ? formatBRL(selectedRow.minAllowedPrice) : '—'}
                    </p>
                  </div>
                  <div className="bg-[#F3EFE8] border border-[#E5DFD5] p-3.5">
                    <p className="text-[11px] text-[#4F4B45] font-medium">Mediana regional</p>
                    <p className="font-serif text-2xl font-medium text-[#242321] mt-0.5">
                      {selectedRow.regionalBenchmark.medianPrice !== null
                        ? formatBRL(selectedRow.regionalBenchmark.medianPrice)
                        : 'Sem dados'}
                    </p>
                    <p className="text-[10px] text-[#68645D] mt-0.5">
                      {selectedRow.regionalBenchmark.comparableCount} ref. equivalentes
                    </p>
                  </div>
                </div>

                {/* Cost & Margin Breakdown */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs tabular-nums">
                  <div className="bg-[#FAF8F4] border border-[#E5DFD5] p-2.5">
                    <p className="text-[10px] text-[#68645D]">Aquisição</p>
                    <p className="font-medium">{formatBRL(selectedRow.acquisitionCost)}</p>
                  </div>
                  <div className="bg-[#FAF8F4] border border-[#E5DFD5] p-2.5">
                    <p className="text-[10px] text-[#68645D]">Frete compra prop.</p>
                    <p className="font-medium">{formatBRL(selectedRow.purchaseShippingProportional)}</p>
                  </div>
                  <div className="bg-[#FAF8F4] border border-[#E5DFD5] p-2.5">
                    <p className="text-[10px] text-[#68645D]">Desconto compra</p>
                    <p className="font-medium text-[#21666A]">-{formatBRL(selectedRow.purchaseDiscount)}</p>
                  </div>
                  <div className="bg-[#FAF8F4] border border-[#E5DFD5] p-2.5">
                    <p className="text-[10px] text-[#68645D]">Adicionais</p>
                    <p className="font-medium">{formatBRL(selectedRow.additionalCosts)}</p>
                  </div>
                  <div className="bg-[#FAF8F4] border border-[#E5DFD5] p-2.5">
                    <p className="text-[10px] text-[#68645D]">Embalagem un.</p>
                    <p className="font-medium">{formatBRL(selectedRow.packagingEmbeddedCost)}</p>
                  </div>
                </div>

                {/* Profit & Margin Indicators at Suggested Price */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-[#E5DFD5] pt-4 text-xs tabular-nums">
                  <div>
                    <p className="text-[#68645D]">Margem bruta (no sugerido)</p>
                    <p className="text-base font-medium text-[#242321]">{selectedRow.suggestedGrossMarginPercent.toFixed(1)}%</p>
                  </div>
                  <div>
                    <p className="text-[#68645D]">Lucro bruto unit. (sugerido)</p>
                    <p className="text-base font-medium text-[#242321]">{formatBRL(selectedRow.suggestedUnitProfitGross)}</p>
                  </div>
                  <div>
                    <p className="text-[#68645D]">Margem líquida (após {selectedRow.totalFeePercent.toFixed(1)}% taxas)</p>
                    <p className={`text-base font-medium ${selectedRow.suggestedNetMarginPercent < 0 ? 'text-red-700' : 'text-[#21666A]'}`}>
                      {selectedRow.suggestedNetMarginPercent.toFixed(1)}%
                    </p>
                  </div>
                  <div>
                    <p className="text-[#68645D]">Lucro líquido unit. (sugerido)</p>
                    <p className={`text-base font-medium ${selectedRow.suggestedUnitProfitNet < 0 ? 'text-red-700' : 'text-[#21666A]'}`}>
                      {formatBRL(selectedRow.suggestedUnitProfitNet)}
                    </p>
                  </div>
                </div>

                {/* Regional Benchmark Details */}
                <div className="border-t border-[#E5DFD5] pt-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-[#242321]">Comparativo regional equivalente</p>
                    <button
                      type="button"
                      onClick={() => {
                        setCompForm({
                          ...emptyCompetitorForm(),
                          category: selectedRow.category,
                          material: selectedRow.material,
                          finishingTier: selectedRow.finishingTier,
                          complexityLevel: selectedRow.complexityLevel,
                          hasStones: selectedRow.finishingTier !== 'simples',
                          isPave: selectedRow.finishingTier === 'cravejadas',
                        });
                        setSubTab('concorrencia');
                      }}
                      className="text-[11px] text-[#2A7E82] underline hover:text-[#21666A]"
                    >
                      Cadastrar referência regional para este perfil
                    </button>
                  </div>
                  {selectedRow.regionalBenchmark.comparableCount === 0 ? (
                    <p className="text-[11px] text-[#68645D] bg-[#FAF8F4] border border-[#E5DFD5] p-3">
                      Nenhuma loja concorrente cadastrada para <strong>{CATEGORY_LABELS[selectedRow.category]}</strong> +{' '}
                      <strong>{FINISHING_TIER_LABELS[selectedRow.finishingTier]}</strong>. Cadastre preços reais (ex.: La Rosa Prata ou Delicada Prata) na aba{' '}
                      <strong>Concorrência regional</strong>.
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums text-[11px]">
                        <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-2">
                          <span className="text-[#68645D] block">Menor preço</span>
                          <strong>{selectedRow.regionalBenchmark.minPrice !== null ? formatBRL(selectedRow.regionalBenchmark.minPrice) : '—'}</strong>
                        </div>
                        <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-2">
                          <span className="text-[#68645D] block">Maior preço</span>
                          <strong>{selectedRow.regionalBenchmark.maxPrice !== null ? formatBRL(selectedRow.regionalBenchmark.maxPrice) : '—'}</strong>
                        </div>
                        <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-2">
                          <span className="text-[#68645D] block">Média</span>
                          <strong>{selectedRow.regionalBenchmark.averagePrice !== null ? formatBRL(selectedRow.regionalBenchmark.averagePrice) : '—'}</strong>
                        </div>
                        <div className="border border-[#2A7E82]/30 bg-[#EAF3F3] p-2 text-[#21666A]">
                          <span className="block">Mediana (referência)</span>
                          <strong>{selectedRow.regionalBenchmark.medianPrice !== null ? formatBRL(selectedRow.regionalBenchmark.medianPrice) : '—'}</strong>
                        </div>
                      </div>
                      <ul className="divide-y divide-[#E5DFD5] border border-[#E5DFD5] text-[11px]">
                        {selectedRow.regionalBenchmark.references.map((ref) => {
                          const extUrl = getSafeExternalUrl(ref.sourceUrl);
                          return (
                            <li key={ref.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2 bg-white">
                              <div>
                                <span className="font-medium text-[#242321]">{ref.storeName}</span>
                                {ref.city && <span className="text-[#68645D]"> ({ref.city})</span>}
                                <span className="text-[#68645D]"> · {ref.productName} · {COMPLEXITY_LEVEL_LABELS[ref.complexityLevel]}</span>
                              </div>
                              <div className="flex items-center gap-3 tabular-nums">
                                <span className="text-[#68645D]">{ref.researchedAt}</span>
                                <span className="font-medium text-[#242321]">{formatBRL(ref.price)}</span>
                                {extUrl && (
                                  <a
                                    href={extUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#2A7E82] hover:text-[#21666A]"
                                    title="Abrir fonte pesquisada"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                </div>

                {/* Explicit Confirmation to update storefront price */}
                <div className="border-t border-[#E5DFD5] pt-4 space-y-3">
                  <p className="text-xs font-medium text-[#242321]">
                    Publicar novo preço no site (somente mediante sua confirmação)
                  </p>
                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <label className="block text-[11px] text-[#68645D] mb-1">Novo preço (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={applyPriceDraft}
                        onChange={(e) => setApplyPriceDraft(e.target.value)}
                        className="w-36 border border-[#E5DFD5] px-3 py-2 text-xs tabular-nums"
                      />
                    </div>
                    <div className="flex-1 min-w-[200px]">
                      <label className="block text-[11px] text-[#68645D] mb-1">Motivo da alteração (opcional)</label>
                      <input
                        value={applyReason}
                        onChange={(e) => setApplyReason(e.target.value)}
                        placeholder="Ex: posicionamento regional + acabamento cravejado"
                        className="w-full border border-[#E5DFD5] px-3 py-2 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyPrice}
                      className="inline-flex items-center gap-1.5 bg-[#2A7E82] px-4 py-2 text-xs font-medium text-white hover:bg-[#21666A]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Confirmar e aplicar no site
                    </button>
                  </div>
                </div>
              </div>

              {/* Edit Cost, Finishing Tier & Complexity Form */}
              <form onSubmit={handleSaveProductCost} className="border border-[#E5DFD5] bg-white p-6 space-y-4">
                <h4 className="font-serif text-xl font-medium text-[#242321]">
                  Custos, acabamento e complexidade desta peça
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block mb-1 font-medium">Código SKU (fixo e imutável)</label>
                    <input
                      value={costDraft.sku}
                      readOnly
                      title="O código SKU é gerado automaticamente no cadastro do produto e não pode ser alterado."
                      className="w-full border border-[#E5DFD5] bg-[#F3EFE8] px-3 py-2 font-mono text-[#21666A] cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Categoria de acabamento</label>
                    <select
                      value={costDraft.finishingTier}
                      onChange={(e) => setCostDraft({ ...costDraft, finishingTier: e.target.value as FinishingTier })}
                      className="w-full border border-[#E5DFD5] bg-white px-3 py-2"
                    >
                      {FINISHING_TIER_KEYS.map((tier) => (
                        <option key={tier} value={tier}>
                          {FINISHING_TIER_LABELS[tier]} ({overview.pricingSettings.finishingTiers[tier].referenceMarginPercent}%)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Nível de complexidade</label>
                    <select
                      value={costDraft.complexityLevel}
                      onChange={(e) => setCostDraft({ ...costDraft, complexityLevel: e.target.value as ComplexityLevel })}
                      className="w-full border border-[#E5DFD5] bg-white px-3 py-2"
                    >
                      {COMPLEXITY_LEVEL_KEYS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {COMPLEXITY_LEVEL_LABELS[lvl]} (+{overview.pricingSettings.complexityLevels[lvl].marginAdjustmentPercent}%)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-medium">Fornecedor</label>
                    <input value={costDraft.supplier} onChange={(e) => setCostDraft({ ...costDraft, supplier: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Custo de aquisição (R$)</label>
                    <input type="number" step="0.01" min="0" value={costDraft.acquisitionCost} onChange={(e) => setCostDraft({ ...costDraft, acquisitionCost: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Frete proporcional (R$)</label>
                    <input type="number" step="0.01" min="0" value={costDraft.purchaseShippingProportional} onChange={(e) => setCostDraft({ ...costDraft, purchaseShippingProportional: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Desconto na compra (R$)</label>
                    <input type="number" step="0.01" min="0" value={costDraft.purchaseDiscount} onChange={(e) => setCostDraft({ ...costDraft, purchaseDiscount: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Custos adicionais (R$)</label>
                    <input type="number" step="0.01" min="0" value={costDraft.additionalCosts} onChange={(e) => setCostDraft({ ...costDraft, additionalCosts: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Embalagem personalizada (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={!costDraft.useCustomPackagingCost}
                      value={costDraft.customPackagingCost}
                      onChange={(e) => setCostDraft({ ...costDraft, customPackagingCost: e.target.value })}
                      className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums disabled:bg-[#F3EFE8]"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Taxa pagto. personalizada (%)</label>
                    <input type="number" step="0.01" min="0" max="59" placeholder="Usar padrão da loja" value={costDraft.customPaymentFeePercent} onChange={(e) => setCostDraft({ ...costDraft, customPaymentFeePercent: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Margem personalizada (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="95"
                      disabled={costDraft.useStoreDefaultMargin}
                      value={costDraft.desiredMarginPercent}
                      onChange={(e) => setCostDraft({ ...costDraft, desiredMarginPercent: e.target.value })}
                      className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums disabled:bg-[#F3EFE8]"
                    />
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={costDraft.useCustomPackagingCost}
                      onChange={(e) => setCostDraft({ ...costDraft, useCustomPackagingCost: e.target.checked })}
                      className="accent-[#2A7E82]"
                    />
                    Usar custo de embalagem específico (substitui média {formatBRL(pkgSum.weightedAveragePerPiece)})
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={costDraft.useStoreDefaultMargin}
                      onChange={(e) => setCostDraft({ ...costDraft, useStoreDefaultMargin: e.target.checked })}
                      className="accent-[#2A7E82]"
                    />
                    Usar margem automática da categoria + complexidade
                  </label>
                </div>
                <button type="submit" className="bg-[#242321] px-5 py-2 text-xs font-medium text-white hover:bg-[#2A7E82]">
                  Salvar custos e recalcular sugestão
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ---------------- CONCORRÊNCIA REGIONAL ---------------- */}
      {subTab === 'concorrencia' && (
        <div className="space-y-6">
          <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-5 text-xs space-y-2">
            <h3 className="font-serif text-2xl font-medium text-[#242321]">
              Pesquisa de preços regionais (Espigão d&apos;Oeste e Pimenta Bueno — RO)
            </h3>
            <p className="text-[#68645D] leading-relaxed">
              Nenhum preço concorrente é inventado pelo sistema. Cadastre aqui os preços reais pesquisados em lojas da região (como{' '}
              <strong>La Rosa Prata</strong> e <strong>Delicada Prata</strong>). A precificação inteligente compara cada joia apenas com peças equivalentes da mesma categoria e acabamento — nunca compara peças simples com cravejadas.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {REGIONAL_REFERENCE_STORES.map((st) => (
                <button
                  key={st.storeName}
                  type="button"
                  onClick={() => setCompForm((prev) => ({ ...prev, storeName: st.storeName, city: st.city }))}
                  className="border border-[#2A7E82]/40 bg-white px-3 py-1 text-[11px] font-medium text-[#21666A] hover:bg-[#EAF3F3]"
                >
                  Preencher: {st.storeName} ({st.city})
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSaveCompetitor} className="border border-[#E5DFD5] bg-white p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-xl font-medium text-[#242321] flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#2A7E82]" />
                {compForm.id ? 'Editar referência regional' : 'Cadastrar referência de preço concorrente'}
              </h4>
              {compForm.id && (
                <button
                  type="button"
                  onClick={() => setCompForm(emptyCompetitorForm())}
                  className="text-[#68645D] underline hover:text-[#242321]"
                >
                  Cancelar edição
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block mb-1 font-medium">Loja concorrente *</label>
                <input
                  required
                  value={compForm.storeName}
                  onChange={(e) => setCompForm({ ...compForm, storeName: e.target.value })}
                  placeholder="Ex: La Rosa Prata"
                  className="w-full border border-[#E5DFD5] px-3 py-2"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Cidade / UF</label>
                <input
                  value={compForm.city}
                  onChange={(e) => setCompForm({ ...compForm, city: e.target.value })}
                  placeholder="Ex: Espigão d'Oeste - RO"
                  className="w-full border border-[#E5DFD5] px-3 py-2"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block mb-1 font-medium">Nome / descrição da peça pesquisada *</label>
                <input
                  required
                  value={compForm.productName}
                  onChange={(e) => setCompForm({ ...compForm, productName: e.target.value })}
                  placeholder="Ex: Anel solitário prata 925 cravejado"
                  className="w-full border border-[#E5DFD5] px-3 py-2"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Categoria</label>
                <select
                  value={compForm.category}
                  onChange={(e) => setCompForm({ ...compForm, category: e.target.value as ProductCategory })}
                  className="w-full border border-[#E5DFD5] bg-white px-3 py-2"
                >
                  {PRODUCT_CATEGORY_LIST.map((cat) => (
                    <option key={cat.slug} value={cat.slug}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Material</label>
                <select
                  value={compForm.material}
                  onChange={(e) => setCompForm({ ...compForm, material: e.target.value as MaterialLabel })}
                  className="w-full border border-[#E5DFD5] bg-white px-3 py-2"
                >
                  <option value="Prata 925">Prata 925</option>
                  <option value="Prata 925 banhada a ouro 18k">Prata 925 banhada a ouro 18k</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Acabamento</label>
                <select
                  value={compForm.finishingTier}
                  onChange={(e) => {
                    const tier = e.target.value as FinishingTier;
                    setCompForm({
                      ...compForm,
                      finishingTier: tier,
                      hasStones: tier === 'pedrarias' || tier === 'cravejadas',
                      isPave: tier === 'cravejadas',
                    });
                  }}
                  className="w-full border border-[#E5DFD5] bg-white px-3 py-2"
                >
                  {FINISHING_TIER_KEYS.map((tier) => (
                    <option key={tier} value={tier}>
                      {FINISHING_TIER_LABELS[tier]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Complexidade</label>
                <select
                  value={compForm.complexityLevel}
                  onChange={(e) => setCompForm({ ...compForm, complexityLevel: e.target.value as ComplexityLevel })}
                  className="w-full border border-[#E5DFD5] bg-white px-3 py-2"
                >
                  {COMPLEXITY_LEVEL_KEYS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {COMPLEXITY_LEVEL_LABELS[lvl]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Preço praticado (R$) *</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={compForm.price}
                  onChange={(e) => setCompForm({ ...compForm, price: e.target.value })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Data da pesquisa</label>
                <input
                  type="date"
                  value={compForm.researchedAt}
                  onChange={(e) => setCompForm({ ...compForm, researchedAt: e.target.value })}
                  className="w-full border border-[#E5DFD5] px-3 py-2"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block mb-1 font-medium">Link da fonte (opcional, https://)</label>
                <input
                  type="url"
                  value={compForm.sourceUrl}
                  onChange={(e) => setCompForm({ ...compForm, sourceUrl: e.target.value })}
                  placeholder="https://instagram.com/..."
                  className="w-full border border-[#E5DFD5] px-3 py-2"
                />
              </div>
              <div className="lg:col-span-4">
                <label className="block mb-1 font-medium">Observações (opcional)</label>
                <input
                  value={compForm.notes}
                  onChange={(e) => setCompForm({ ...compForm, notes: e.target.value })}
                  placeholder="Ex: preço à vista no balcão, embalagem simples..."
                  className="w-full border border-[#E5DFD5] px-3 py-2"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={compForm.hasStones}
                  onChange={(e) => setCompForm({ ...compForm, hasStones: e.target.checked })}
                  className="accent-[#2A7E82]"
                />
                Possui pedrarias
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={compForm.isPave}
                  onChange={(e) => setCompForm({ ...compForm, isPave: e.target.checked })}
                  className="accent-[#2A7E82]"
                />
                Peça cravejada
              </label>
            </div>
            <button type="submit" className="bg-[#2A7E82] px-5 py-2 text-xs font-medium text-white hover:bg-[#21666A]">
              {compForm.id ? 'Salvar alterações' : 'Adicionar referência regional'}
            </button>
          </form>

          {/* Filters */}
          <div className="flex flex-wrap gap-3 items-center text-xs">
            <input
              value={compFilterQuery}
              onChange={(e) => setCompFilterQuery(e.target.value)}
              placeholder="Buscar por loja, peça ou cidade..."
              className="border border-[#E5DFD5] bg-white px-3 py-2 min-w-[220px]"
            />
            <select
              value={compFilterCategory}
              onChange={(e) => setCompFilterCategory(e.target.value)}
              className="border border-[#E5DFD5] bg-white px-3 py-2"
            >
              <option value="all">Todas as categorias</option>
              {PRODUCT_CATEGORY_LIST.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.label}
                </option>
              ))}
            </select>
            <select
              value={compFilterTier}
              onChange={(e) => setCompFilterTier(e.target.value)}
              className="border border-[#E5DFD5] bg-white px-3 py-2"
            >
              <option value="all">Todos os acabamentos</option>
              {FINISHING_TIER_KEYS.map((tier) => (
                <option key={tier} value={tier}>
                  {FINISHING_TIER_LABELS[tier]}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto border border-[#E5DFD5] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F3EFE8] border-b border-[#E5DFD5] text-[#4F4B45]">
                <tr>
                  <th className="p-3 font-medium">Loja / Cidade</th>
                  <th className="p-3 font-medium">Peça</th>
                  <th className="p-3 font-medium">Categoria</th>
                  <th className="p-3 font-medium">Acabamento / Complexidade</th>
                  <th className="p-3 font-medium text-right">Preço</th>
                  <th className="p-3 font-medium">Data</th>
                  <th className="p-3 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {filteredCompetitors.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-[#68645D]">
                      Nenhuma referência regional cadastrada para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  filteredCompetitors.map((ref) => {
                    const extUrl = getSafeExternalUrl(ref.sourceUrl);
                    return (
                      <tr key={ref.id}>
                        <td className="p-3">
                          <p className="font-medium text-[#242321]">{ref.storeName}</p>
                          <p className="text-[11px] text-[#68645D]">{ref.city || '—'}</p>
                        </td>
                        <td className="p-3">
                          <p className="text-[#242321]">{ref.productName}</p>
                          <p className="text-[11px] text-[#68645D]">{ref.material}</p>
                        </td>
                        <td className="p-3 text-[#4F4B45]">{CATEGORY_LABELS[ref.category]}</td>
                        <td className="p-3">
                          <p className="text-[#242321]">{FINISHING_TIER_LABELS[ref.finishingTier]}</p>
                          <p className="text-[11px] text-[#68645D]">{COMPLEXITY_LEVEL_LABELS[ref.complexityLevel]}</p>
                        </td>
                        <td className="p-3 text-right font-medium tabular-nums text-[#21666A]">{formatBRL(ref.price)}</td>
                        <td className="p-3 text-[#68645D] tabular-nums">{ref.researchedAt}</td>
                        <td className="p-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {extUrl && (
                              <a href={extUrl} target="_blank" rel="noopener noreferrer" className="text-[#2A7E82] hover:text-[#21666A]" title="Abrir fonte">
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                            <button type="button" onClick={() => handleEditCompetitor(ref)} className="text-[#68645D] hover:text-[#242321]" title="Editar">
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" onClick={() => handleDeleteCompetitor(ref.id)} className="text-[#68645D] hover:text-red-700" title="Excluir">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- REGRAS & CADASTRO DE CUSTOS ---------------- */}
      {subTab === 'custos' && (
        <div className="space-y-6">
          <form onSubmit={handleSaveSettings} className="border border-[#E5DFD5] bg-white p-6 space-y-6">
            <div>
              <h3 className="font-serif text-2xl font-medium text-[#242321]">Categorias de acabamento & margens de referência</h3>
              <p className="text-xs text-[#68645D] mt-1">
                Fórmula oficial: <strong>Preço base = Custo total ÷ (1 − margem desejada)</strong>. A margem mínima protege o negócio quando há comparação com concorrentes.
              </p>
              <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                {FINISHING_TIER_KEYS.map((tier) => {
                  const rule = settingsDraft.finishingTiers[tier];
                  return (
                    <div key={tier} className="border border-[#E5DFD5] bg-[#FAF8F4] p-4 space-y-3">
                      <div>
                        <p className="font-medium text-[#242321]">{FINISHING_TIER_LABELS[tier]}</p>
                        <p className="text-[11px] text-[#68645D] mt-0.5">{rule.description}</p>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block mb-1 text-[11px] font-medium">Referência (%)</label>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max="95"
                            value={rule.referenceMarginPercent}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                finishingTiers: {
                                  ...settingsDraft.finishingTiers,
                                  [tier]: { ...rule, referenceMarginPercent: Number(e.target.value) },
                                },
                              })
                            }
                            className="w-full border border-[#E5DFD5] bg-white px-2.5 py-1.5 tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block mb-1 text-[11px] font-medium">Mínima piso (%)</label>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max="95"
                            value={rule.minMarginPercent}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                finishingTiers: {
                                  ...settingsDraft.finishingTiers,
                                  [tier]: { ...rule, minMarginPercent: Number(e.target.value) },
                                },
                              })
                            }
                            className="w-full border border-[#E5DFD5] bg-white px-2.5 py-1.5 tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[#E5DFD5] pt-5">
              <h4 className="font-serif text-xl font-medium text-[#242321]">Adicional sutil por nível de complexidade</h4>
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {COMPLEXITY_LEVEL_KEYS.map((lvl) => {
                  const rule = settingsDraft.complexityLevels[lvl];
                  return (
                    <div key={lvl} className="border border-[#E5DFD5] bg-[#FAF8F4] p-3">
                      <label className="block mb-1 font-medium text-[#242321]">{COMPLEXITY_LEVEL_LABELS[lvl]} (+%)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="30"
                        value={rule.marginAdjustmentPercent}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            complexityLevels: {
                              ...settingsDraft.complexityLevels,
                              [lvl]: { ...rule, marginAdjustmentPercent: Number(e.target.value) },
                            },
                          })
                        }
                        className="w-full border border-[#E5DFD5] bg-white px-2.5 py-1.5 tabular-nums"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[#E5DFD5] pt-5">
              <h4 className="font-serif text-xl font-medium text-[#242321]">Taxas operacionais sobre venda</h4>
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div>
                  <label className="block mb-1 font-medium">Margem padrão geral (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="95"
                    value={settingsDraft.defaultMarginPercent}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, defaultMarginPercent: Number(e.target.value) })}
                    className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Taxa PIX (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={settingsDraft.defaultPixFeePercent}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, defaultPixFeePercent: Number(e.target.value) })}
                    className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Taxa Cartão (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={settingsDraft.defaultCardFeePercent}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, defaultCardFeePercent: Number(e.target.value) })}
                    className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Taxa Dinheiro (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={settingsDraft.defaultCashFeePercent}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, defaultCashFeePercent: Number(e.target.value) })}
                    className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Outras taxas/impostos (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={settingsDraft.defaultOtherTaxPercent}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, defaultOtherTaxPercent: Number(e.target.value) })}
                    className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                  />
                </div>
              </div>
            </div>

            <button type="submit" className="bg-[#2A7E82] px-5 py-2 text-xs font-medium text-white hover:bg-[#21666A]">
              Salvar regras e parâmetros
            </button>
          </form>

          <div className="overflow-x-auto border border-[#E5DFD5] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F3EFE8] border-b border-[#E5DFD5] text-[#4F4B45]">
                <tr>
                  <th className="p-3 font-medium">Peça</th>
                  <th className="p-3 font-medium">Acabamento</th>
                  <th className="p-3 font-medium text-right">Custo total</th>
                  <th className="p-3 font-medium text-right">Base calc.</th>
                  <th className="p-3 font-medium text-right">Mediana reg.</th>
                  <th className="p-3 font-medium text-right">Sugerido (.90)</th>
                  <th className="p-3 font-medium text-right">No site</th>
                  <th className="p-3 font-medium text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5] tabular-nums">
                {overview.productRows.map((row) => (
                  <tr key={row.productId}>
                    <td className="p-3">
                      <p className="font-medium text-[#242321]">{row.name}</p>
                      <p className="text-[11px] text-[#68645D] font-mono">{row.sku || '—'}</p>
                    </td>
                    <td className="p-3">
                      <p className="text-[#242321]">{FINISHING_TIER_LABELS[row.finishingTier]}</p>
                      <p className="text-[11px] text-[#68645D]">{COMPLEXITY_LEVEL_LABELS[row.complexityLevel]}</p>
                    </td>
                    <td className="p-3 text-right">{formatBRL(row.costComplete)}</td>
                    <td className="p-3 text-right">{row.baseCalculatedPrice !== null ? formatBRL(row.baseCalculatedPrice) : '—'}</td>
                    <td className="p-3 text-right text-[#68645D]">
                      {row.regionalBenchmark.medianPrice !== null ? formatBRL(row.regionalBenchmark.medianPrice) : '—'}
                    </td>
                    <td className="p-3 text-right text-[#21666A] font-medium">
                      {row.commercialSuggestedPrice !== null ? formatBRL(row.commercialSuggestedPrice) : '—'}
                    </td>
                    <td className="p-3 text-right">{formatBRL(row.effectivePrice)}</td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProductId(row.productId);
                          setSubTab('auto');
                        }}
                        className="text-[#2A7E82] underline"
                      >
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- MATERIAIS DE EMBALAGEM ---------------- */}
      {subTab === 'embalagens' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="border border-[#E5DFD5] bg-white p-5">
              <p className="text-xs text-[#68645D]">Retirada no local ({pkgSum.pickupMixPercent}%)</p>
              <p className="font-serif text-3xl text-[#242321] mt-1 tabular-nums">{formatBRL(pkgSum.pickupPerOrder)}</p>
              <p className="text-[11px] text-[#68645D] mt-1 tabular-nums">
                {formatBRL(pkgSum.pickupPerPiece)} por peça (média {pkgSum.avgItemsPerOrder} un./pedido)
              </p>
            </div>
            <div className="border border-[#E5DFD5] bg-white p-5">
              <p className="text-xs text-[#68645D]">Envio outras cidades ({pkgSum.shippingMixPercent}%)</p>
              <p className="font-serif text-3xl text-[#242321] mt-1 tabular-nums">{formatBRL(pkgSum.shippingPerOrder)}</p>
              <p className="text-[11px] text-[#68645D] mt-1 tabular-nums">
                {formatBRL(pkgSum.shippingPerPiece)} por peça (média {pkgSum.avgItemsPerOrder} un./pedido)
              </p>
            </div>
            <div className="border border-[#2A7E82]/40 bg-[#EAF3F3] p-5">
              <p className="text-xs text-[#21666A] font-medium">Média ponderada incorporada</p>
              <p className="font-serif text-3xl text-[#21666A] mt-1 tabular-nums">
                {formatBRL(pkgSum.weightedAveragePerPiece)}
              </p>
              <p className="text-[11px] text-[#21666A] mt-1">
                Usada automaticamente (ou substituível por peça)
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveSettings} className="border border-[#E5DFD5] bg-white p-6 space-y-5">
            <h3 className="font-serif text-2xl font-medium text-[#242321]">
              Composição das embalagens e proporção de pedidos
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block mb-1 font-medium">% Retirada no local</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={settingsDraft.packaging.pickupMixPercent}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setSettingsDraft({
                      ...settingsDraft,
                      packaging: {
                        ...settingsDraft.packaging,
                        pickupMixPercent: v,
                        shippingMixPercent: Math.max(0, 100 - v),
                      },
                    });
                  }}
                  className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">% Envios (Correios/transp.)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={settingsDraft.packaging.shippingMixPercent}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setSettingsDraft({
                      ...settingsDraft,
                      packaging: {
                        ...settingsDraft.packaging,
                        shippingMixPercent: v,
                        pickupMixPercent: Math.max(0, 100 - v),
                      },
                    });
                  }}
                  className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Média de peças por pedido</label>
                <input
                  type="number"
                  step="0.1"
                  min="1"
                  max="50"
                  value={settingsDraft.packaging.avgItemsPerOrder}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      packaging: { ...settingsDraft.packaging, avgItemsPerOrder: Number(e.target.value) },
                    })
                  }
                  className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs border-t border-[#E5DFD5] pt-4">
              {[
                { key: 'pickupBagMaterialId', label: 'Sacolinha personalizada (retirada)' },
                { key: 'shippingBoxMaterialId', label: 'Caixinha de envio (envios)' },
                { key: 'organzaMaterialId', label: 'Saquinho de organza (por peça)' },
                { key: 'tagMaterialId', label: 'Tag personalizada (por peça)' },
                { key: 'cardMaterialId', label: 'Cartão de visita' },
                { key: 'giftMaterialId', label: 'Brinde (envios)' },
              ].map((field) => (
                <div key={field.key}>
                  <label className="block mb-1 font-medium">{field.label}</label>
                  <select
                    value={settingsDraft.packaging[field.key as keyof typeof settingsDraft.packaging] as string}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        packaging: { ...settingsDraft.packaging, [field.key]: e.target.value },
                      })
                    }
                    className="w-full border border-[#E5DFD5] bg-white px-3 py-2"
                  >
                    <option value="">Não vinculado (R$ 0,00)</option>
                    {overview.packagingMaterials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({formatBRL(m.unitCost)}/un.)
                      </option>
                    ))}
                  </select>
                </div>
              ))}
              <div>
                <label className="block mb-1 font-medium">Cartões por pedido (Retirada)</label>
                <input
                  type="number"
                  min="0"
                  value={settingsDraft.packaging.pickupCardsPerOrder}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      packaging: { ...settingsDraft.packaging, pickupCardsPerOrder: Number(e.target.value) },
                    })
                  }
                  className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Cartões por pedido (Envio)</label>
                <input
                  type="number"
                  min="0"
                  value={settingsDraft.packaging.shippingCardsPerOrder}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      packaging: { ...settingsDraft.packaging, shippingCardsPerOrder: Number(e.target.value) },
                    })
                  }
                  className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Brindes por pedido (Envio)</label>
                <input
                  type="number"
                  min="0"
                  value={settingsDraft.packaging.shippingGiftsPerOrder}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      packaging: { ...settingsDraft.packaging, shippingGiftsPerOrder: Number(e.target.value) },
                    })
                  }
                  className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                />
              </div>
            </div>

            <button type="submit" className="bg-[#2A7E82] px-5 py-2 text-xs font-medium text-white hover:bg-[#21666A]">
              Salvar composição e recalcular média
            </button>
          </form>

          <form onSubmit={handleCreatePackaging} className="border border-[#E5DFD5] bg-white p-6 space-y-4">
            <h3 className="font-serif text-xl font-medium text-[#242321] flex items-center gap-2">
              <Plus className="h-4 w-4 text-[#2A7E82]" />
              Cadastrar novo material de embalagem
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="lg:col-span-2">
                <label className="block mb-1 font-medium">Nome do material *</label>
                <input required value={pkgForm.name} onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })} placeholder="Ex: Sacolinha kraft Lunéa P" className="w-full border border-[#E5DFD5] px-3 py-2" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Categoria</label>
                <select value={pkgForm.category} onChange={(e) => setPkgForm({ ...pkgForm, category: e.target.value as PackagingCategory })} className="w-full border border-[#E5DFD5] bg-white px-3 py-2">
                  {Object.entries(PKG_CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Fornecedor</label>
                <input value={pkgForm.supplier} onChange={(e) => setPkgForm({ ...pkgForm, supplier: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Valor total (R$) *</label>
                <input required type="number" step="0.01" min="0" value={pkgForm.lastPurchaseTotal} onChange={(e) => setPkgForm({ ...pkgForm, lastPurchaseTotal: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Quantidade *</label>
                <input required type="number" min="1" value={pkgForm.lastPurchaseQty} onChange={(e) => setPkgForm({ ...pkgForm, lastPurchaseQty: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Data da compra</label>
                <input type="date" value={pkgForm.lastPurchaseDate} onChange={(e) => setPkgForm({ ...pkgForm, lastPurchaseDate: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Estoque mínimo</label>
                <input type="number" min="0" value={pkgForm.minStock} onChange={(e) => setPkgForm({ ...pkgForm, minStock: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
              </div>
            </div>
            <button type="submit" className="bg-[#242321] px-5 py-2 text-xs font-medium text-white hover:bg-[#2A7E82]">
              Cadastrar material
            </button>
          </form>

          <div className="space-y-3">
            {overview.packagingMaterials.length === 0 ? (
              <p className="border border-[#E5DFD5] bg-white p-6 text-xs text-[#68645D]">
                Nenhum material cadastrado ainda. Cadastre sacolinhas, caixinhas, saquinhos de organza, tags, cartões e brindes acima para calcular o custo real automático.
              </p>
            ) : (
              overview.packagingMaterials.map((m) => (
                <div key={m.id} className="border border-[#E5DFD5] bg-white p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-sm text-[#242321]">{m.name}</p>
                      <p className="text-[#68645D]">
                        {PKG_CATEGORY_LABELS[m.category]} · Fornecedor: {m.supplier || '—'} · Última compra: {m.lastPurchaseDate}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-medium text-sm text-[#21666A]">{formatBRL(m.unitCost)} / un.</p>
                      <p className={m.stockQty <= m.minStock ? 'text-[#A68B5B] font-medium' : 'text-[#68645D]'}>
                        Disponível: {m.stockQty} (mín. {m.minStock})
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 pt-2 border-t border-[#E5DFD5]">
                    <button
                      type="button"
                      onClick={() => {
                        setRestockTargetId(restockTargetId === m.id ? null : m.id);
                        setRestockForm({
                          totalValue: '',
                          quantity: '',
                          supplier: m.supplier,
                          date: new Date().toISOString().slice(0, 10),
                          notes: '',
                        });
                      }}
                      className="inline-flex items-center gap-1 border border-[#2A7E82] px-3 py-1.5 text-[#21666A] font-medium hover:bg-[#EAF3F3]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Registrar reposição
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePackaging(m.id)}
                      className="inline-flex items-center gap-1 text-[#68645D] hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Excluir
                    </button>
                  </div>

                  {restockTargetId === m.id && (
                    <form onSubmit={handleRestock} className="bg-[#FAF8F4] border border-[#E5DFD5] p-4 grid grid-cols-1 sm:grid-cols-5 gap-2">
                      <input required type="number" step="0.01" min="0" placeholder="Valor total (R$)" value={restockForm.totalValue} onChange={(e) => setRestockForm({ ...restockForm, totalValue: e.target.value })} className="border border-[#E5DFD5] bg-white px-2.5 py-1.5 tabular-nums" />
                      <input required type="number" min="1" placeholder="Quantidade" value={restockForm.quantity} onChange={(e) => setRestockForm({ ...restockForm, quantity: e.target.value })} className="border border-[#E5DFD5] bg-white px-2.5 py-1.5 tabular-nums" />
                      <input placeholder="Fornecedor" value={restockForm.supplier} onChange={(e) => setRestockForm({ ...restockForm, supplier: e.target.value })} className="border border-[#E5DFD5] bg-white px-2.5 py-1.5" />
                      <input type="date" value={restockForm.date} onChange={(e) => setRestockForm({ ...restockForm, date: e.target.value })} className="border border-[#E5DFD5] bg-white px-2.5 py-1.5" />
                      <button type="submit" className="bg-[#2A7E82] text-white font-medium px-3 py-1.5 hover:bg-[#21666A]">
                        Salvar reposição
                      </button>
                    </form>
                  )}

                  {m.history.length > 0 && (
                    <details className="text-[11px] text-[#68645D]">
                      <summary className="cursor-pointer hover:text-[#242321]">
                        Ver histórico de compras ({m.history.length})
                      </summary>
                      <ul className="mt-2 space-y-1 pl-3 border-l border-[#E5DFD5] tabular-nums">
                        {m.history.map((h) => (
                          <li key={h.id}>
                            {h.date} — {h.quantity} un. por {formatBRL(h.totalValue)} ({formatBRL(h.unitCost)}/un.) {h.supplier ? `· ${h.supplier}` : ''}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ---------------- SIMULADOR DE PREÇOS ---------------- */}
      {subTab === 'simulador' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-6">
          <form onSubmit={handleSimulate} className="border border-[#E5DFD5] bg-white p-6 space-y-4 text-xs">
            <h3 className="font-serif text-2xl font-medium text-[#242321]">Simulador de preços e descontos</h3>
            <div>
              <label className="block mb-1 font-medium">Carregar dados de um produto (opcional)</label>
              <select
                value={simForm.productId}
                onChange={(e) => {
                  const p = overview.productRows.find((r) => r.productId === e.target.value);
                  setSimForm({
                    ...simForm,
                    productId: e.target.value,
                    costComplete: p ? String(p.costComplete) : simForm.costComplete,
                    intendedPrice: p ? String(p.commercialSuggestedPrice ?? p.currentPrice) : simForm.intendedPrice,
                    desiredMarginPercent: p ? String(p.desiredMarginPercent) : simForm.desiredMarginPercent,
                    cardFeePercent: p ? String(p.paymentFeePercent) : simForm.cardFeePercent,
                    otherTaxPercent: p ? String(p.otherTaxPercent) : simForm.otherTaxPercent,
                  });
                }}
                className="w-full border border-[#E5DFD5] bg-white px-3 py-2"
              >
                <option value="">Preencher manualmente</option>
                {overview.productRows.map((r) => (
                  <option key={r.productId} value={r.productId}>
                    {r.name} (custo {formatBRL(r.costComplete)} · preço {formatBRL(r.currentPrice)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block mb-1 font-medium">Custo completo unit. (R$)</label>
                <input type="number" step="0.01" min="0" value={simForm.costComplete} onChange={(e) => setSimForm({ ...simForm, costComplete: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Preço pretendido (R$)</label>
                <input type="number" step="0.01" min="0" value={simForm.intendedPrice} onChange={(e) => setSimForm({ ...simForm, intendedPrice: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Margem desejada (%)</label>
                <input type="number" step="0.1" min="0" max="95" value={simForm.desiredMarginPercent} onChange={(e) => setSimForm({ ...simForm, desiredMarginPercent: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Desconto promocional (%)</label>
                <input type="number" step="0.1" min="0" max="95" value={simForm.promoDiscountPercent} onChange={(e) => setSimForm({ ...simForm, promoDiscountPercent: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Taxa do cartão (%)</label>
                <input type="number" step="0.01" min="0" value={simForm.cardFeePercent} onChange={(e) => setSimForm({ ...simForm, cardFeePercent: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Quantidade vendida</label>
                <input type="number" min="1" value={simForm.quantity} onChange={(e) => setSimForm({ ...simForm, quantity: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Tipo de cupom</label>
                <select value={simForm.couponType} onChange={(e) => setSimForm({ ...simForm, couponType: e.target.value as 'none' | 'percent' | 'fixed' })} className="w-full border border-[#E5DFD5] bg-white px-3 py-2">
                  <option value="none">Sem cupom</option>
                  <option value="percent">Percentual (%)</option>
                  <option value="fixed">Valor fixo (R$)</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Valor do cupom</label>
                <input type="number" step="0.01" min="0" disabled={simForm.couponType === 'none'} value={simForm.couponValue} onChange={(e) => setSimForm({ ...simForm, couponValue: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums disabled:bg-[#F3EFE8]" />
              </div>
              <div className="col-span-2">
                <label className="block mb-1 font-medium">Compra mínima do cupom (R$)</label>
                <input type="number" step="0.01" min="0" disabled={simForm.couponType === 'none'} value={simForm.couponMinSubtotal} onChange={(e) => setSimForm({ ...simForm, couponMinSubtotal: e.target.value })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums disabled:bg-[#F3EFE8]" />
              </div>
            </div>

            <button type="submit" className="w-full bg-[#2A7E82] py-2.5 text-xs font-medium text-white hover:bg-[#21666A]">
              Calcular cenário
            </button>
          </form>

          <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-6 space-y-4 self-start text-xs">
            <h3 className="font-serif text-2xl font-medium text-[#242321]">Resultado da simulação</h3>
            {!simResult ? (
              <p className="text-[#68645D]">Preencha os parâmetros ao lado e clique em &ldquo;Calcular cenário&rdquo; para avaliar o impacto de descontos e cupons.</p>
            ) : (
              <div className="space-y-3 tabular-nums">
                {simResult.warning && (
                  <p className="text-[#8A6D3B] bg-[#FAF5E9] border border-[#E6D5B8] p-3 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{simResult.warning}</span>
                  </p>
                )}
                <div className="divide-y divide-[#E5DFD5]">
                  <div className="flex justify-between py-2">
                    <span className="text-[#68645D]">Preço original ({simResult.quantity} un.)</span>
                    <span>{formatBRL(simResult.originalPrice)}</span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-[#68645D]">Preço promocional</span>
                    <span>{formatBRL(simResult.promoPrice)}</span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-[#68645D]">Total descontado {simResult.couponApplied ? '(inclui cupom)' : ''}</span>
                    <span className="text-[#A68B5B]">-{formatBRL(simResult.totalDiscount)}</span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-[#68645D]">Taxas sobre venda</span>
                    <span>-{formatBRL(simResult.feesAmount)}</span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-[#68645D]">Custo total das peças</span>
                    <span>-{formatBRL(simResult.totalCost)}</span>
                  </div>
                  <div className="flex justify-between py-2.5 text-sm font-medium">
                    <span>Lucro após desconto</span>
                    <span className={simResult.profitAfterDiscount < 0 ? 'text-red-700' : 'text-[#21666A]'}>
                      {formatBRL(simResult.profitAfterDiscount)}
                    </span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-[#68645D]">Margem final</span>
                    <span className="font-medium">{simResult.finalMarginPercent.toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-[#68645D]">Preço mínimo sem prejuízo (por peça)</span>
                    <span className="font-medium">
                      {simResult.breakEvenUnitPrice !== null ? formatBRL(simResult.breakEvenUnitPrice) : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-[#68645D]">Preço recomendado para meta (por peça)</span>
                    <span className="font-medium text-[#21666A]">
                      {simResult.recommendedUnitPrice !== null ? formatBRL(simResult.recommendedUnitPrice) : '—'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- HISTÓRICO DE PREÇOS ---------------- */}
      {subTab === 'historico' && (
        <div className="overflow-x-auto border border-[#E5DFD5] bg-white">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F3EFE8] border-b border-[#E5DFD5]">
              <tr>
                <th className="p-3 font-medium">Data</th>
                <th className="p-3 font-medium">Produto</th>
                <th className="p-3 font-medium text-right">Anterior</th>
                <th className="p-3 font-medium text-right">Novo preço</th>
                <th className="p-3 font-medium text-right">Custo</th>
                <th className="p-3 font-medium text-right">Margem</th>
                <th className="p-3 font-medium">Motivo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5DFD5] tabular-nums">
              {overview.priceHistory.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-[#68645D]">
                    Nenhuma alteração de preço registrada pela Precificação ainda.
                  </td>
                </tr>
              ) : (
                overview.priceHistory.map((h) => (
                  <tr key={h.id}>
                    <td className="p-3 text-[#68645D]">{new Date(h.changedAt).toLocaleString('pt-BR')}</td>
                    <td className="p-3 font-medium">{h.productName}</td>
                    <td className="p-3 text-right">{formatBRL(h.previousPrice)}</td>
                    <td className="p-3 text-right font-medium text-[#21666A]">{formatBRL(h.newPrice)}</td>
                    <td className="p-3 text-right">{formatBRL(h.costComplete)}</td>
                    <td className="p-3 text-right">{h.marginPercent.toFixed(1)}%</td>
                    <td className="p-3 text-[#68645D]">{h.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ---------------- MARGENS E LUCRATIVIDADE ---------------- */}
      {subTab === 'margens' && (
        <div className="space-y-6">
          <div className="border border-[#E5DFD5] bg-white p-6">
            <h3 className="font-serif text-2xl font-medium text-[#242321] mb-4">Comparativo de lucro líquido unitário (R$)</h3>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.productRows.map((r) => ({ name: r.name.slice(0, 18), lucro: r.netProfitEstimated, custo: r.costComplete }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD5" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#68645D' }} interval={0} angle={-15} textAnchor="end" height={60} />
                  <YAxis tick={{ fontSize: 11, fill: '#68645D' }} />
                  <Tooltip formatter={(value) => formatBRL(Number(value ?? 0))} />
                  <Bar dataKey="lucro" name="Lucro líq. est." fill="#2A7E82" />
                  <Bar dataKey="custo" name="Custo completo" fill="#A68B5B" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto border border-[#E5DFD5] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F3EFE8] border-b border-[#E5DFD5]">
                <tr>
                  <th className="p-3 font-medium">Peça</th>
                  <th className="p-3 font-medium">Acabamento</th>
                  <th className="p-3 font-medium text-right">Custo total</th>
                  <th className="p-3 font-medium text-right">Preço venda</th>
                  <th className="p-3 font-medium text-right">Lucro bruto</th>
                  <th className="p-3 font-medium text-right">Lucro líq. est.</th>
                  <th className="p-3 font-medium text-right">Margem %</th>
                  <th className="p-3 font-medium text-right">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5] tabular-nums">
                {[...overview.productRows]
                  .sort((a, b) => b.netProfitEstimated - a.netProfitEstimated)
                  .map((r) => (
                    <tr key={r.productId}>
                      <td className="p-3 font-medium">{r.name}</td>
                      <td className="p-3 text-[#68645D]">{FINISHING_TIER_LABELS[r.finishingTier]}</td>
                      <td className="p-3 text-right">{formatBRL(r.costComplete)}</td>
                      <td className="p-3 text-right">{formatBRL(r.effectivePrice)}</td>
                      <td className="p-3 text-right">{formatBRL(r.grossProfit)}</td>
                      <td className={`p-3 text-right font-medium ${r.netProfitEstimated < 0 ? 'text-red-700' : 'text-[#21666A]'}`}>
                        {formatBRL(r.netProfitEstimated)}
                      </td>
                      <td className="p-3 text-right">{r.marginPercentActual.toFixed(1)}%</td>
                      <td className="p-3 text-right">
                        <span className="text-[11px] font-medium text-[#4F4B45]">
                          {PRICING_DECISION_LABELS[r.decisionStatus]}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

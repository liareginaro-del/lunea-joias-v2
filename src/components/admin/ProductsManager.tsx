import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Download,
  Edit3,
  History,
  Lock,
  PackagePlus,
  Plus,
  Power,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  MaterialLabel,
  PackagingCostSummary,
  Product,
  ProductCategory,
  ProductCostConfig,
  ProductPricingRow,
  ProductStatus,
  ProductVariation,
  StockMovement,
  StockMovementType,
} from '../../types';
import {
  CATEGORY_LABELS,
  PRODUCT_CATEGORY_LIST,
  PRODUCT_STATUS_LABELS,
  SKU_PREFIX_MAP,
  STOCK_MOVEMENT_LABELS,
  STUDIO_IMAGE_PATHS,
  apiRequest,
  formatBRL,
  getEffectivePrice,
} from '../../lib/storefront';
import { SafeImage } from '../BrandMark';

interface ProductsManagerProps {
  adminToken: string;
  products: Product[];
  productCosts: Record<string, ProductCostConfig>;
  packagingSummary: PackagingCostSummary | null;
  pricingRows: ProductPricingRow[];
  stockMovements: StockMovement[];
  onRefresh: () => Promise<void>;
  onStoreChanged: () => void;
  flash: (type: 'ok' | 'err', text: string) => void;
}

interface VariationDraft {
  id?: string;
  sku?: string;
  label: string;
  color: string;
  size: string;
  finish: string;
  stock: string;
  minStock: string;
  costOverride: string;
  priceOverride: string;
  active: boolean;
}

interface ProductFormState {
  id: string;
  sku: string;
  name: string;
  shortDescription: string;
  description: string;
  category: ProductCategory;
  material: MaterialLabel;
  color: string;
  size: string;
  supplier: string;
  status: ProductStatus;
  price: string;
  promoPrice: string;
  stock: string;
  minStock: string;
  weightGrams: string;
  careNotes: string;
  acquisitionCost: string;
  purchaseShippingProportional: string;
  purchaseDiscount: string;
  additionalCosts: string;
  desiredMarginPercent: string;
  images: string[];
  variations: VariationDraft[];
  isNew: boolean;
  isBestSeller: boolean;
  isFeatured: boolean;
}

const EMPTY_FORM: ProductFormState = {
  id: '',
  sku: '',
  name: '',
  shortDescription: '',
  description: '',
  category: 'colares',
  material: 'Prata 925',
  color: '',
  size: '',
  supplier: '',
  status: 'active',
  price: '',
  promoPrice: '',
  stock: '5',
  minStock: '3',
  weightGrams: '3',
  careNotes: '',
  acquisitionCost: '',
  purchaseShippingProportional: '',
  purchaseDiscount: '',
  additionalCosts: '',
  desiredMarginPercent: '',
  images: [STUDIO_IMAGE_PATHS.necklaces],
  variations: [],
  isNew: true,
  isBestSeller: false,
  isFeatured: true,
};

function isLowStockProduct(p: Product): boolean {
  const min = typeof p.minStock === 'number' ? p.minStock : 3;
  if (Array.isArray(p.variations) && p.variations.some((v) => v.active !== false)) {
    return p.variations
      .filter((v) => v.active !== false)
      .some((v) => v.stock <= (typeof v.minStock === 'number' ? v.minStock : min));
  }
  return p.stock <= min;
}

function formatDateTimeBR(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function ProductsManager({
  adminToken,
  products,
  productCosts,
  packagingSummary,
  pricingRows,
  stockMovements,
  onRefresh,
  onStoreChanged,
  flash,
}: ProductsManagerProps) {
  const [subView, setSubView] = useState<'catalogo' | 'movimentacoes'>('catalogo');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [nextSkuPreview, setNextSkuPreview] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'in_stock' | 'out_of_stock'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [minPriceFilter, setMinPriceFilter] = useState('');
  const [maxPriceFilter, setMaxPriceFilter] = useState('');
  const [sortBy, setSortBy] = useState<'sku' | 'name' | 'category' | 'price_asc' | 'price_desc' | 'stock_asc' | 'stock_desc'>('sku');

  // Stock movement modal
  const [movementTarget, setMovementTarget] = useState<Product | null>(null);
  const [movType, setMovType] = useState<'entrada' | 'reposicao' | 'ajuste' | 'devolucao'>('reposicao');
  const [movVariationId, setMovVariationId] = useState<string>('');
  const [movQty, setMovQty] = useState('1');
  const [movUnitCost, setMovUnitCost] = useState('');
  const [movReason, setMovReason] = useState('');
  const [movSaving, setMovSaving] = useState(false);

  // Movement history filters
  const [movList, setMovList] = useState<StockMovement[]>(stockMovements);
  const [movSearch, setMovSearch] = useState('');
  const [movFilterType, setMovFilterType] = useState<string>('all');
  const [movLoading, setMovLoading] = useState(false);

  useEffect(() => {
    setMovList(stockMovements);
  }, [stockMovements]);

  const loadNextSkuPreview = useCallback(
    async (category: ProductCategory) => {
      try {
        const res = await apiRequest<{ nextSku: string }>(
          `/api/admin/products/next-sku/${category}`,
          {},
          adminToken,
        );
        setNextSkuPreview(res.nextSku);
      } catch {
        setNextSkuPreview('');
      }
    },
    [adminToken],
  );

  useEffect(() => {
    if (showForm && !form.id) {
      void loadNextSkuPreview(form.category);
    }
  }, [showForm, form.id, form.category, loadNextSkuPreview]);

  const pricingMap = useMemo(() => {
    const map = new Map<string, ProductPricingRow>();
    for (const r of pricingRows) map.set(r.productId, r);
    return map;
  }, [pricingRows]);

  const suppliers = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      const s = (pricingMap.get(p.id)?.supplier || p.supplier || '').trim();
      if (s) set.add(s);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [products, pricingMap]);

  const activeCount = products.filter((p) => p.status !== 'inactive').length;
  const inactiveCount = products.length - activeCount;
  const lowStockCount = products.filter((p) => p.status !== 'inactive' && isLowStockProduct(p)).length;
  const totalVariationsCount = products.reduce(
    (acc, p) => acc + (Array.isArray(p.variations) ? p.variations.filter((v) => v.active !== false).length : 0),
    0,
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minP = minPriceFilter ? Number(minPriceFilter) : NaN;
    const maxP = maxPriceFilter ? Number(maxPriceFilter) : NaN;

    const list = products.filter((p) => {
      const status = p.status || 'active';
      const supplier = (pricingMap.get(p.id)?.supplier || p.supplier || '').trim();
      const effPrice = getEffectivePrice(p);

      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (supplierFilter !== 'all' && supplier !== supplierFilter) return false;
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (availabilityFilter === 'in_stock' && p.stock <= 0) return false;
      if (availabilityFilter === 'out_of_stock' && p.stock > 0) return false;
      if (lowStockOnly && !isLowStockProduct(p)) return false;
      if (!Number.isNaN(minP) && minP > 0 && effPrice < minP) return false;
      if (!Number.isNaN(maxP) && maxP > 0 && effPrice > maxP) return false;

      if (q) {
        const hitBase =
          p.name.toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          supplier.toLowerCase().includes(q) ||
          (p.material || '').toLowerCase().includes(q);
        const hitVar =
          Array.isArray(p.variations) &&
          p.variations.some(
            (v) =>
              (v.sku || '').toLowerCase().includes(q) ||
              (v.label || '').toLowerCase().includes(q),
          );
        if (!hitBase && !hitVar) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name, 'pt-BR');
      if (sortBy === 'category') {
        const cmp = (CATEGORY_LABELS[a.category] || a.category).localeCompare(
          CATEGORY_LABELS[b.category] || b.category,
          'pt-BR',
        );
        return cmp !== 0 ? cmp : (a.sku || '').localeCompare(b.sku || '');
      }
      if (sortBy === 'price_asc') return getEffectivePrice(a) - getEffectivePrice(b);
      if (sortBy === 'price_desc') return getEffectivePrice(b) - getEffectivePrice(a);
      if (sortBy === 'stock_asc') return a.stock - b.stock;
      if (sortBy === 'stock_desc') return b.stock - a.stock;
      return (a.sku || '').localeCompare(b.sku || '');
    });

    return list;
  }, [
    products,
    pricingMap,
    search,
    categoryFilter,
    supplierFilter,
    availabilityFilter,
    statusFilter,
    lowStockOnly,
    minPriceFilter,
    maxPriceFilter,
    sortBy,
  ]);

  // Live financial preview inside product form
  const embeddedPkgCost = packagingSummary?.weightedAveragePerPiece ?? 0;
  const formAcq = Math.max(0, Number(form.acquisitionCost) || 0);
  const formShip = Math.max(0, Number(form.purchaseShippingProportional) || 0);
  const formDisc = Math.max(0, Number(form.purchaseDiscount) || 0);
  const formAdd = Math.max(0, Number(form.additionalCosts) || 0);
  const formCompleteCost = Math.max(0, formAcq + formShip - formDisc + formAdd) + embeddedPkgCost;
  const formEffSalePrice =
    form.promoPrice && Number(form.promoPrice) > 0 && Number(form.promoPrice) < Number(form.price)
      ? Number(form.promoPrice)
      : Number(form.price) || 0;
  const formMarginPreview =
    formEffSalePrice > 0 ? ((formEffSalePrice - formCompleteCost) / formEffSalePrice) * 100 : 0;

  const openNewProduct = () => {
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEditProduct = (p: Product) => {
    const cost = productCosts[p.id];
    const pr = pricingMap.get(p.id);
    setForm({
      id: p.id,
      sku: p.sku || '',
      name: p.name,
      shortDescription: p.shortDescription,
      description: p.description,
      category: p.category,
      material: p.material,
      color: p.color || '',
      size: p.size || '',
      supplier: cost?.supplier || p.supplier || '',
      status: p.status || 'active',
      price: String(p.price),
      promoPrice: p.promoPrice ? String(p.promoPrice) : '',
      stock: String(p.stock),
      minStock: String(typeof p.minStock === 'number' ? p.minStock : 3),
      weightGrams: p.weightGrams ? String(p.weightGrams) : '',
      careNotes: p.careNotes || '',
      acquisitionCost: cost?.acquisitionCost ? String(cost.acquisitionCost) : '',
      purchaseShippingProportional: cost?.purchaseShippingProportional ? String(cost.purchaseShippingProportional) : '',
      purchaseDiscount: cost?.purchaseDiscount ? String(cost.purchaseDiscount) : '',
      additionalCosts: cost?.additionalCosts ? String(cost.additionalCosts) : '',
      desiredMarginPercent:
        cost && !cost.useStoreDefaultMargin
          ? String(cost.desiredMarginPercent)
          : pr
            ? String(pr.desiredMarginPercent)
            : '',
      images: p.images.length > 0 ? p.images : [STUDIO_IMAGE_PATHS.necklaces],
      variations: Array.isArray(p.variations)
        ? p.variations.map((v: ProductVariation) => ({
            id: v.id,
            sku: v.sku,
            label: v.label,
            color: v.color || '',
            size: v.size || '',
            finish: v.finish || '',
            stock: String(v.stock),
            minStock: v.minStock !== null && v.minStock !== undefined ? String(v.minStock) : '',
            costOverride: v.costOverride !== null && v.costOverride !== undefined ? String(v.costOverride) : '',
            priceOverride: v.priceOverride !== null && v.priceOverride !== undefined ? String(v.priceOverride) : '',
            active: v.active !== false,
          }))
        : [],
      isNew: p.isNew,
      isBestSeller: p.isBestSeller,
      isFeatured: p.isFeatured,
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUploadImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiRequest<{ url: string }>(
          '/api/admin/upload',
          { method: 'POST', body: JSON.stringify({ dataUrl: String(reader.result) }) },
          adminToken,
        );
        setForm((prev) => ({ ...prev, images: [...prev.images, res.url].slice(0, 8) }));
        flash('ok', 'Imagem enviada com sucesso.');
      } catch (err) {
        flash('err', err instanceof Error ? err.message : 'Falha ao enviar imagem.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddVariationRow = () => {
    setForm((prev) => ({
      ...prev,
      variations: [
        ...prev.variations,
        {
          label: '',
          color: '',
          size: '',
          finish: '',
          stock: '1',
          minStock: prev.minStock || '2',
          costOverride: '',
          priceOverride: '',
          active: true,
        },
      ],
    }));
  };

  const updateVariationRow = (idx: number, patch: Partial<VariationDraft>) => {
    setForm((prev) => ({
      ...prev,
      variations: prev.variations.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    }));
  };

  const removeVariationRow = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      variations: prev.variations.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        shortDescription: form.shortDescription,
        description: form.description,
        category: form.category,
        material: form.material,
        color: form.color,
        size: form.size,
        supplier: form.supplier,
        status: form.status,
        price: Number(form.price),
        promoPrice: form.promoPrice ? Number(form.promoPrice) : null,
        stock: Number(form.stock) || 0,
        minStock: form.minStock === '' ? 3 : Math.max(0, Math.floor(Number(form.minStock) || 0)),
        weightGrams: form.weightGrams ? Number(form.weightGrams) : null,
        careNotes: form.careNotes,
        images: form.images,
        isNew: form.isNew,
        isBestSeller: form.isBestSeller,
        isFeatured: form.isFeatured,
        acquisitionCost: form.acquisitionCost === '' ? undefined : Number(form.acquisitionCost),
        purchaseShippingProportional:
          form.purchaseShippingProportional === '' ? undefined : Number(form.purchaseShippingProportional),
        purchaseDiscount: form.purchaseDiscount === '' ? undefined : Number(form.purchaseDiscount),
        additionalCosts: form.additionalCosts === '' ? undefined : Number(form.additionalCosts),
        desiredMarginPercent:
          form.desiredMarginPercent === '' ? undefined : Number(form.desiredMarginPercent),
        useStoreDefaultMargin: form.desiredMarginPercent === '',
        variations: form.variations.map((v) => ({
          id: v.id,
          label: v.label.trim() || [v.color, v.size, v.finish].filter(Boolean).join(' · ') || 'Variação',
          color: v.color,
          size: v.size,
          finish: v.finish,
          stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
          minStock: v.minStock === '' ? null : Math.max(0, Math.floor(Number(v.minStock) || 0)),
          costOverride: v.costOverride === '' ? null : Number(v.costOverride),
          priceOverride: v.priceOverride === '' ? null : Number(v.priceOverride),
          active: v.active,
        })),
      };

      if (form.id) {
        await apiRequest(`/api/admin/products/${form.id}`, { method: 'PUT', body: JSON.stringify(payload) }, adminToken);
        flash('ok', `Produto ${form.sku} atualizado e integrado à precificação.`);
      } else {
        const res = await apiRequest<{ product: Product }>(
          '/api/admin/products',
          { method: 'POST', body: JSON.stringify(payload) },
          adminToken,
        );
        flash('ok', `Produto cadastrado com SKU automático ${res.product.sku}.`);
      }

      setShowForm(false);
      setForm(EMPTY_FORM);
      await onRefresh();
      onStoreChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao salvar produto.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (p: Product) => {
    try {
      const res = await apiRequest<{ product: Product }>(
        `/api/admin/products/${p.id}/toggle-status`,
        { method: 'POST' },
        adminToken,
      );
      flash(
        'ok',
        `SKU ${res.product.sku} marcado como ${PRODUCT_STATUS_LABELS[res.product.status || 'active']}.`,
      );
      await onRefresh();
      onStoreChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao alterar status.');
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    try {
      const res = await apiRequest<{ ok: boolean; inactivated?: boolean; message?: string }>(
        `/api/admin/products/${p.id}`,
        { method: 'DELETE' },
        adminToken,
      );
      if (res.inactivated && res.message) {
        flash('ok', res.message);
      } else {
        flash('ok', `Produto ${p.sku || p.name} removido. O código SKU permanece reservado e não será reutilizado.`);
      }
      await onRefresh();
      onStoreChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao excluir produto.');
    }
  };

  const handleExportCsv = async () => {
    try {
      const response = await fetch('/api/admin/products/export-csv', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!response.ok) {
        throw new Error('Não foi possível exportar o relatório.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'lunea-produtos-sku.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash('ok', 'Relatório CSV exportado com sucesso.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao exportar CSV.');
    }
  };

  const openMovementModal = (p: Product) => {
    setMovementTarget(p);
    setMovType('reposicao');
    setMovVariationId(p.variations && p.variations.length > 0 ? p.variations[0].id : '');
    setMovQty('1');
    setMovUnitCost('');
    setMovReason('');
  };

  const handleSubmitMovement = async (e: FormEvent) => {
    e.preventDefault();
    if (!movementTarget) return;
    setMovSaving(true);
    try {
      await apiRequest(
        `/api/admin/products/${movementTarget.id}/stock-movement`,
        {
          method: 'POST',
          body: JSON.stringify({
            type: movType,
            quantity: Number(movQty),
            variationId: movVariationId || undefined,
            unitCost: movUnitCost === '' ? undefined : Number(movUnitCost),
            reason: movReason,
          }),
        },
        adminToken,
      );
      flash('ok', `Movimentação registrada no SKU ${movementTarget.sku}.`);
      setMovementTarget(null);
      await onRefresh();
      onStoreChanged();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao movimentar estoque.');
    } finally {
      setMovSaving(false);
    }
  };

  const fetchFilteredMovements = async () => {
    setMovLoading(true);
    try {
      const qs = new URLSearchParams();
      if (movSearch.trim()) qs.set('q', movSearch.trim());
      if (movFilterType !== 'all') qs.set('type', movFilterType);
      const res = await apiRequest<{ movements: StockMovement[] }>(
        `/api/admin/stock-movements?${qs.toString()}`,
        {},
        adminToken,
      );
      setMovList(res.movements);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao carregar movimentações.');
    } finally {
      setMovLoading(false);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setCategoryFilter('all');
    setSupplierFilter('all');
    setAvailabilityFilter('all');
    setStatusFilter('all');
    setLowStockOnly(false);
    setMinPriceFilter('');
    setMaxPriceFilter('');
    setSortBy('sku');
  };

  const totalVariationStockInForm = form.variations
    .filter((v) => v.active)
    .reduce((acc, v) => acc + Math.max(0, Math.floor(Number(v.stock) || 0)), 0);

  return (
    <div className="space-y-6">
      {/* Header & actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-medium text-[#242321]">Catálogo organizado & SKU</h2>
          <p className="text-xs text-[#68645D]">
            Codificação automática <span className="font-mono">LJ-CATEGORIA-NÚMERO</span> sequencial e imutável por categoria.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 border border-[#E5DFD5] bg-white px-3.5 py-2 text-xs font-medium text-[#242321] hover:border-[#2A7E82]"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center gap-1.5 bg-[#2A7E82] px-4 py-2 text-xs font-medium text-white hover:bg-[#21666A]"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo produto
          </button>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 tabular-nums">
        <div className="border border-[#E5DFD5] bg-white p-4">
          <p className="text-[11px] text-[#68645D]">Total de SKUs</p>
          <p className="font-serif text-2xl text-[#242321] mt-0.5">{products.length}</p>
        </div>
        <div className="border border-[#E5DFD5] bg-white p-4">
          <p className="text-[11px] text-[#68645D]">Ativos na loja</p>
          <p className="font-serif text-2xl text-[#21666A] mt-0.5">{activeCount}</p>
        </div>
        <div className="border border-[#E5DFD5] bg-white p-4">
          <p className="text-[11px] text-[#68645D]">Inativos (histórico salvo)</p>
          <p className="font-serif text-2xl text-[#68645D] mt-0.5">{inactiveCount}</p>
        </div>
        <div className="border border-[#E5DFD5] bg-white p-4">
          <p className="text-[11px] text-[#68645D]">Variações ativas</p>
          <p className="font-serif text-2xl text-[#242321] mt-0.5">{totalVariationsCount}</p>
        </div>
        <div className="border border-[#E5DFD5] bg-white p-4 col-span-2 lg:col-span-1">
          <p className="text-[11px] text-[#68645D]">Alertas de estoque baixo</p>
          <p className={`font-serif text-2xl mt-0.5 ${lowStockCount > 0 ? 'text-[#A68B5B]' : 'text-[#21666A]'}`}>
            {lowStockCount}
          </p>
        </div>
      </div>

      {/* Sub-view tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5DFD5] pb-3">
        <button
          type="button"
          onClick={() => setSubView('catalogo')}
          className={`px-4 py-1.5 text-xs font-medium border transition-colors ${
            subView === 'catalogo'
              ? 'border-[#242321] bg-[#242321] text-white'
              : 'border-[#E5DFD5] bg-white text-[#68645D] hover:text-[#242321]'
          }`}
        >
          Catálogo organizado ({filteredProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setSubView('movimentacoes')}
          className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium border transition-colors ${
            subView === 'movimentacoes'
              ? 'border-[#242321] bg-[#242321] text-white'
              : 'border-[#E5DFD5] bg-white text-[#68645D] hover:text-[#242321]'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          Movimentações de estoque ({stockMovements.length})
        </button>
      </div>

      {/* ---------------- FORMULÁRIO COMPLETO ---------------- */}
      {showForm && (
        <form onSubmit={handleSaveProduct} className="border border-[#E5DFD5] bg-white p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5DFD5] pb-4">
            <div>
              <h3 className="font-serif text-2xl text-[#242321]">
                {form.id ? 'Ficha completa do produto' : 'Cadastrar nova peça'}
              </h3>
              <p className="text-xs text-[#68645D] mt-0.5">
                {form.id
                  ? 'O código SKU é imutável e acompanha vendas, estoque e histórico mesmo se o nome ou categoria mudar.'
                  : 'O código SKU é gerado automaticamente por categoria ao salvar, evitando duplicidades.'}
              </p>
            </div>
            <div className="flex items-center gap-2 border border-[#2A7E82]/30 bg-[#EAF3F3] px-3 py-2 text-xs">
              <Lock className="h-3.5 w-3.5 text-[#21666A]" />
              <span className="text-[#68645D]">{form.id ? 'SKU fixo:' : 'Próximo SKU:'}</span>
              <span className="font-mono font-semibold text-[#21666A]">
                {form.id ? form.sku : nextSkuPreview || `LJ-${SKU_PREFIX_MAP[form.category] || 'COL'}-...`}
              </span>
            </div>
          </div>

          {/* 1. Identificação */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#68645D]">1. Identificação</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Nome comercial *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Categoria (define o prefixo SKU)</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as ProductCategory })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm bg-white"
                >
                  {PRODUCT_CATEGORY_LIST.map((cat) => (
                    <option key={cat.slug} value={cat.slug}>
                      {cat.label} ({cat.prefix})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Status do produto</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as ProductStatus })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm bg-white"
                >
                  <option value="active">Ativo (visível na loja)</option>
                  <option value="inactive">Inativo (oculto, preserva histórico)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Material</label>
                <select
                  value={form.material}
                  onChange={(e) => setForm({ ...form, material: e.target.value as MaterialLabel })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm bg-white"
                >
                  <option value="Prata 925">Prata 925</option>
                  <option value="Prata 925 banhada a ouro 18k">Prata 925 banhada a ouro 18k</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Cor / tonalidade</label>
                <input
                  value={form.color}
                  onChange={(e) => setForm({ ...form, color: e.target.value })}
                  placeholder="Ex.: Prateado, Dourado suave"
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Tamanho padrão</label>
                <input
                  value={form.size}
                  onChange={(e) => setForm({ ...form, size: e.target.value })}
                  placeholder="Ex.: 45cm, Aro 16, Único"
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Peso (g) para frete</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.weightGrams}
                  onChange={(e) => setForm({ ...form, weightGrams: e.target.value })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block font-medium mb-1">Descrição curta</label>
                <input
                  value={form.shortDescription}
                  onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block font-medium mb-1">Descrição detalhada</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block font-medium mb-1">Cuidados específicos da peça</label>
                <input
                  value={form.careNotes}
                  onChange={(e) => setForm({ ...form, careNotes: e.target.value })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          {/* 2. Estoque, Fornecedor & Financeiro Integrado */}
          <div className="space-y-3 border-t border-[#E5DFD5] pt-5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#68645D]">
              2. Estoque, fornecedor & custos (integrado à Precificação)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Fornecedor</label>
                <input
                  value={form.supplier}
                  onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                  placeholder="Nome do fornecedor"
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">
                  Estoque atual {form.variations.length > 0 && '(soma das variações)'}
                </label>
                <input
                  required
                  type="number"
                  min="0"
                  disabled={form.variations.length > 0}
                  value={form.variations.length > 0 ? String(totalVariationStockInForm) : form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm tabular-nums disabled:bg-[#F3EFE8]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Estoque mínimo (alerta)</label>
                <input
                  type="number"
                  min="0"
                  value={form.minStock}
                  onChange={(e) => setForm({ ...form, minStock: e.target.value })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Custo de aquisição (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.acquisitionCost}
                  onChange={(e) => setForm({ ...form, acquisitionCost: e.target.value })}
                  placeholder="0,00"
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Frete de compra rateado (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.purchaseShippingProportional}
                  onChange={(e) => setForm({ ...form, purchaseShippingProportional: e.target.value })}
                  placeholder="0,00"
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Desconto na compra (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.purchaseDiscount}
                  onChange={(e) => setForm({ ...form, purchaseDiscount: e.target.value })}
                  placeholder="0,00"
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Custos adicionais (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.additionalCosts}
                  onChange={(e) => setForm({ ...form, additionalCosts: e.target.value })}
                  placeholder="0,00"
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Preço de venda (R$) *</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Preço promocional (opcional)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.promoPrice}
                  onChange={(e) => setForm({ ...form, promoPrice: e.target.value })}
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Margem alvo % (opcional)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="98"
                  value={form.desiredMarginPercent}
                  onChange={(e) => setForm({ ...form, desiredMarginPercent: e.target.value })}
                  placeholder="Padrão da loja"
                  className="w-full border border-[#E5DFD5] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div className="border border-[#E5DFD5] bg-[#FAF8F4] px-3 py-2 tabular-nums">
                <p className="text-[11px] text-[#68645D]">Embalagem média: {formatBRL(embeddedPkgCost)}</p>
                <p className="font-medium text-[#242321]">Custo completo: {formatBRL(formCompleteCost)}</p>
                <p className={`text-[11px] font-medium ${formMarginPreview < 0 ? 'text-red-700' : 'text-[#21666A]'}`}>
                  Margem bruta est.: {formMarginPreview.toFixed(1)}%
                </p>
              </div>
            </div>
          </div>

          {/* 3. Controle de Variações */}
          <div className="space-y-3 border-t border-[#E5DFD5] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#68645D]">
                  3. Variações (cor, tamanho, acabamento)
                </h4>
                <p className="text-[11px] text-[#68645D]">
                  Cada variação recebe identificação própria (ex.: <span className="font-mono">LJ-ANE-001-V01</span>) e estoque separado.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddVariationRow}
                className="inline-flex items-center gap-1 border border-[#2A7E82] px-3 py-1.5 text-xs font-medium text-[#21666A] hover:bg-[#EAF3F3]"
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar variação
              </button>
            </div>

            {form.variations.length > 0 && (
              <div className="overflow-x-auto border border-[#E5DFD5]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F3EFE8] border-b border-[#E5DFD5] text-[#4F4B45]">
                    <tr>
                      <th className="p-2 font-medium">SKU var.</th>
                      <th className="p-2 font-medium">Cor</th>
                      <th className="p-2 font-medium">Tamanho</th>
                      <th className="p-2 font-medium">Acabamento</th>
                      <th className="p-2 font-medium">Rótulo</th>
                      <th className="p-2 font-medium w-20">Estoque</th>
                      <th className="p-2 font-medium w-20">Mín.</th>
                      <th className="p-2 font-medium w-24">Custo (opc.)</th>
                      <th className="p-2 font-medium w-24">Preço (opc.)</th>
                      <th className="p-2 font-medium">Ativa</th>
                      <th className="p-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD5]">
                    {form.variations.map((v, idx) => (
                      <tr key={v.id || `new-${idx}`}>
                        <td className="p-2 font-mono text-[11px] text-[#68645D] whitespace-nowrap">
                          {v.sku || 'Auto'}
                        </td>
                        <td className="p-2">
                          <input
                            value={v.color}
                            onChange={(e) => updateVariationRow(idx, { color: e.target.value })}
                            placeholder="Prata"
                            className="w-24 border border-[#E5DFD5] px-2 py-1"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            value={v.size}
                            onChange={(e) => updateVariationRow(idx, { size: e.target.value })}
                            placeholder="Aro 16"
                            className="w-20 border border-[#E5DFD5] px-2 py-1"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            value={v.finish}
                            onChange={(e) => updateVariationRow(idx, { finish: e.target.value })}
                            placeholder="Polido"
                            className="w-24 border border-[#E5DFD5] px-2 py-1"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            value={v.label}
                            onChange={(e) => updateVariationRow(idx, { label: e.target.value })}
                            placeholder="Auto se vazio"
                            className="w-32 border border-[#E5DFD5] px-2 py-1"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            value={v.stock}
                            onChange={(e) => updateVariationRow(idx, { stock: e.target.value })}
                            className="w-16 border border-[#E5DFD5] px-2 py-1 tabular-nums"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            value={v.minStock}
                            onChange={(e) => updateVariationRow(idx, { minStock: e.target.value })}
                            className="w-16 border border-[#E5DFD5] px-2 py-1 tabular-nums"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={v.costOverride}
                            onChange={(e) => updateVariationRow(idx, { costOverride: e.target.value })}
                            placeholder="Padrão"
                            className="w-20 border border-[#E5DFD5] px-2 py-1 tabular-nums"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={v.priceOverride}
                            onChange={(e) => updateVariationRow(idx, { priceOverride: e.target.value })}
                            placeholder="Padrão"
                            className="w-20 border border-[#E5DFD5] px-2 py-1 tabular-nums"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={v.active}
                            onChange={(e) => updateVariationRow(idx, { active: e.target.checked })}
                            className="accent-[#2A7E82]"
                          />
                        </td>
                        <td className="p-2">
                          <button
                            type="button"
                            onClick={() => removeVariationRow(idx)}
                            className="text-[#68645D] hover:text-red-700 p-1"
                            aria-label="Remover variação"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 4. Fotografias */}
          <div className="space-y-3 border-t border-[#E5DFD5] pt-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#68645D]">
              4. Fotografias do produto
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 border border-[#E5DFD5] bg-[#F3EFE8] px-3 py-2 text-xs font-medium cursor-pointer hover:border-[#2A7E82]">
                <Upload className="h-3.5 w-3.5" />
                Enviar foto (JPG/PNG/WebP)
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleUploadImage} />
              </label>
              <input
                type="url"
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                placeholder="Ou cole URL https://..."
                className="border border-[#E5DFD5] px-3 py-1.5 text-xs flex-1 min-w-[200px]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!imageUrlInput.trim()) return;
                  setForm((prev) => ({
                    ...prev,
                    images: [...prev.images, imageUrlInput.trim()].slice(0, 8),
                  }));
                  setImageUrlInput('');
                }}
                className="border border-[#E5DFD5] px-3 py-1.5 text-xs hover:border-[#2A7E82]"
              >
                Adicionar URL
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {form.images.map((img, i) => (
                <div key={`${img}-${i}`} className="relative h-16 w-20 border border-[#E5DFD5] overflow-hidden">
                  <SafeImage src={img} alt="Prévia" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        images: prev.images.filter((_, idx) => idx !== i),
                      }))
                    }
                    className="absolute top-0.5 right-0.5 bg-[#242321]/80 text-white px-1 text-[10px]"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isNew}
                onChange={(e) => setForm({ ...form, isNew: e.target.checked })}
                className="accent-[#2A7E82]"
              />
              Novidade
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isBestSeller}
                onChange={(e) => setForm({ ...form, isBestSeller: e.target.checked })}
                className="accent-[#2A7E82]"
              />
              Mais vendido
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isFeatured}
                onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                className="accent-[#2A7E82]"
              />
              Favorito da coleção (destaque)
            </label>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="bg-[#2A7E82] px-6 py-2.5 text-xs font-medium text-white hover:bg-[#21666A] disabled:opacity-50"
            >
              {saving ? 'Salvando...' : form.id ? 'Salvar alterações' : 'Cadastrar produto com SKU'}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="border border-[#E5DFD5] px-5 py-2.5 text-xs"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {/* ---------------- SUB-VIEW: CATÁLOGO ORGANIZADO ---------------- */}
      {subView === 'catalogo' && (
        <div className="space-y-4">
          {/* Filters bar */}
          <div className="border border-[#E5DFD5] bg-white p-4 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="sm:col-span-2 relative">
                <Search className="h-3.5 w-3.5 text-[#68645D] absolute left-3 top-2.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome, SKU (ex.: LJ-COL-001) ou variação..."
                  className="w-full border border-[#E5DFD5] pl-8 pr-3 py-2 text-xs"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="border border-[#E5DFD5] bg-white px-2.5 py-2"
              >
                <option value="all">Todas as categorias</option>
                {PRODUCT_CATEGORY_LIST.map((cat) => (
                  <option key={cat.slug} value={cat.slug}>
                    {cat.label} ({cat.prefix})
                  </option>
                ))}
              </select>
              <select
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
                className="border border-[#E5DFD5] bg-white px-2.5 py-2"
              >
                <option value="all">Todos os fornecedores</option>
                {suppliers.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={availabilityFilter}
                onChange={(e) => setAvailabilityFilter(e.target.value as typeof availabilityFilter)}
                className="border border-[#E5DFD5] bg-white px-2.5 py-2"
              >
                <option value="all">Disponibilidade: todas</option>
                <option value="in_stock">Em estoque</option>
                <option value="out_of_stock">Esgotado</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="border border-[#E5DFD5] bg-white px-2.5 py-2"
              >
                <option value="all">Status: todos</option>
                <option value="active">Somente ativos</option>
                <option value="inactive">Somente inativos</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[#68645D]">Preço:</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="Mín."
                    value={minPriceFilter}
                    onChange={(e) => setMinPriceFilter(e.target.value)}
                    className="w-20 border border-[#E5DFD5] px-2 py-1 tabular-nums"
                  />
                  <span className="text-[#68645D]">a</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="Máx."
                    value={maxPriceFilter}
                    onChange={(e) => setMaxPriceFilter(e.target.value)}
                    className="w-20 border border-[#E5DFD5] px-2 py-1 tabular-nums"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-[#A68B5B]">
                  <input
                    type="checkbox"
                    checked={lowStockOnly}
                    onChange={(e) => setLowStockOnly(e.target.checked)}
                    className="accent-[#A68B5B]"
                  />
                  Somente estoque baixo
                </label>
                <button type="button" onClick={clearFilters} className="text-[#68645D] underline underline-offset-2 hover:text-[#242321]">
                  Limpar filtros
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="h-3.5 w-3.5 text-[#68645D]" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="border border-[#E5DFD5] bg-white px-2.5 py-1.5"
                >
                  <option value="sku">Ordenar: Código SKU</option>
                  <option value="name">Ordenar: Nome (A-Z)</option>
                  <option value="category">Ordenar: Categoria</option>
                  <option value="price_asc">Ordenar: Menor preço</option>
                  <option value="price_desc">Ordenar: Maior preço</option>
                  <option value="stock_asc">Ordenar: Menor estoque</option>
                  <option value="stock_desc">Ordenar: Maior estoque</option>
                </select>
              </div>
            </div>
          </div>

          {/* Product table */}
          <div className="overflow-x-auto border border-[#E5DFD5] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5DFD5] bg-[#F3EFE8] text-[#4F4B45]">
                <tr>
                  <th className="p-3 font-medium">SKU</th>
                  <th className="p-3 font-medium">Peça</th>
                  <th className="p-3 font-medium">Categoria</th>
                  <th className="p-3 font-medium text-right">Custo comp.</th>
                  <th className="p-3 font-medium text-right">Preço</th>
                  <th className="p-3 font-medium text-right">Margem</th>
                  <th className="p-3 font-medium text-center">Estoque</th>
                  <th className="p-3 font-medium">Status</th>
                  <th className="p-3 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-[#68645D]">
                      Nenhum produto encontrado com os filtros atuais.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const pr = pricingMap.get(p.id);
                    const min = typeof p.minStock === 'number' ? p.minStock : 3;
                    const low = isLowStockProduct(p);
                    const inactive = p.status === 'inactive';
                    const activeVars = Array.isArray(p.variations)
                      ? p.variations.filter((v) => v.active !== false)
                      : [];
                    return (
                      <tr key={p.id} className={inactive ? 'bg-[#FAF8F4]/70 opacity-75' : ''}>
                        <td className="p-3 font-mono font-semibold text-[#21666A] whitespace-nowrap">
                          {p.sku || '—'}
                          {activeVars.length > 0 && (
                            <p className="text-[10px] font-sans font-normal text-[#68645D]">
                              {activeVars.length} variação(ões)
                            </p>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-12 overflow-hidden bg-[#F3EFE8] shrink-0">
                              <SafeImage src={p.images[0]} alt={p.name} className="h-full w-full object-cover" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-[#242321] truncate max-w-[210px]">{p.name}</p>
                              <p className="text-[11px] text-[#68645D]">
                                {p.material}
                                {pr?.supplier ? ` · ${pr.supplier}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 text-[#68645D] whitespace-nowrap">
                          {CATEGORY_LABELS[p.category] || p.category}
                        </td>
                        <td className="p-3 text-right tabular-nums text-[#68645D]">
                          {pr ? formatBRL(pr.costComplete) : '—'}
                        </td>
                        <td className="p-3 text-right tabular-nums whitespace-nowrap">
                          {p.promoPrice ? (
                            <>
                              <span className="line-through text-[#68645D] mr-1 text-[11px]">{formatBRL(p.price)}</span>
                              <span className="font-medium text-[#21666A]">{formatBRL(p.promoPrice)}</span>
                            </>
                          ) : (
                            <span className="font-medium">{formatBRL(p.price)}</span>
                          )}
                        </td>
                        <td className="p-3 text-right tabular-nums">
                          {pr ? (
                            <span className={pr.marginPercentActual < 0 ? 'text-red-700 font-medium' : 'text-[#21666A]'}>
                              {pr.marginPercentActual.toFixed(1)}%
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="p-3 text-center tabular-nums whitespace-nowrap">
                          <span className={low && !inactive ? 'text-[#A68B5B] font-semibold inline-flex items-center gap-1' : 'text-[#242321]'}>
                            {low && !inactive && <AlertTriangle className="h-3 w-3" />}
                            {p.stock}
                          </span>
                          <span className="text-[10px] text-[#68645D] block">mín: {min}</span>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className={inactive ? 'text-[#68645D]' : 'text-[#21666A] font-medium'}>
                            {PRODUCT_STATUS_LABELS[p.status || 'active']}
                          </span>
                        </td>
                        <td className="p-3 text-right space-x-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openMovementModal(p)}
                            className="p-1.5 text-[#21666A] hover:bg-[#EAF3F3]"
                            title="Movimentar estoque"
                            aria-label="Movimentar estoque"
                          >
                            <PackagePlus className="h-4 w-4 inline" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(p)}
                            className="p-1.5 text-[#68645D] hover:text-[#242321]"
                            title={inactive ? 'Ativar produto' : 'Inativar produto'}
                            aria-label={inactive ? 'Ativar produto' : 'Inativar produto'}
                          >
                            <Power className="h-4 w-4 inline" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="p-1.5 text-[#242321] hover:text-[#2A7E82]"
                            title="Editar ficha completa"
                            aria-label="Editar"
                          >
                            <Edit3 className="h-4 w-4 inline" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p)}
                            className="p-1.5 text-[#68645D] hover:text-red-700"
                            title="Excluir ou inativar preservando histórico"
                            aria-label="Excluir"
                          >
                            <Trash2 className="h-4 w-4 inline" />
                          </button>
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

      {/* ---------------- SUB-VIEW: MOVIMENTAÇÕES DE ESTOQUE ---------------- */}
      {subView === 'movimentacoes' && (
        <div className="space-y-4">
          <div className="border border-[#E5DFD5] bg-white p-4 flex flex-wrap items-center gap-3 text-xs">
            <input
              value={movSearch}
              onChange={(e) => setMovSearch(e.target.value)}
              placeholder="Buscar por SKU, nome, pedido ou motivo..."
              className="border border-[#E5DFD5] px-3 py-2 flex-1 min-w-[220px]"
            />
            <select
              value={movFilterType}
              onChange={(e) => setMovFilterType(e.target.value)}
              className="border border-[#E5DFD5] bg-white px-3 py-2"
            >
              <option value="all">Todos os tipos</option>
              <option value="entrada">Entrada</option>
              <option value="venda">Saída por venda</option>
              <option value="reposicao">Reposição</option>
              <option value="ajuste">Ajuste</option>
              <option value="cancelamento">Cancelamento</option>
              <option value="devolucao">Devolução</option>
            </select>
            <button
              type="button"
              onClick={fetchFilteredMovements}
              disabled={movLoading}
              className="bg-[#2A7E82] px-4 py-2 text-white font-medium hover:bg-[#21666A]"
            >
              {movLoading ? 'Buscando...' : 'Filtrar'}
            </button>
          </div>

          <div className="overflow-x-auto border border-[#E5DFD5] bg-white">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-[#F3EFE8] border-b border-[#E5DFD5] text-[#4F4B45]">
                <tr>
                  <th className="p-3 font-medium">Data</th>
                  <th className="p-3 font-medium">SKU</th>
                  <th className="p-3 font-medium">Produto / Variação</th>
                  <th className="p-3 font-medium">Operação</th>
                  <th className="p-3 font-medium text-right">Qtd.</th>
                  <th className="p-3 font-medium text-center">Saldo</th>
                  <th className="p-3 font-medium">Motivo / Ref.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {movList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-[#68645D]">
                      Nenhuma movimentação registrada ainda. Novas entradas, vendas, reposições, ajustes e cancelamentos aparecerão aqui automaticamente.
                    </td>
                  </tr>
                ) : (
                  movList.map((m) => (
                    <tr key={m.id}>
                      <td className="p-3 whitespace-nowrap text-[#68645D]">{formatDateTimeBR(m.createdAt)}</td>
                      <td className="p-3 font-mono font-medium text-[#21666A] whitespace-nowrap">
                        {m.variationSku || m.productSku}
                      </td>
                      <td className="p-3">
                        <p className="font-medium text-[#242321]">{m.productName}</p>
                        {m.variationLabel && <p className="text-[11px] text-[#68645D]">{m.variationLabel}</p>}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {STOCK_MOVEMENT_LABELS[m.type] || m.type}
                      </td>
                      <td className={`p-3 text-right font-semibold ${m.quantityDelta >= 0 ? 'text-[#21666A]' : 'text-red-700'}`}>
                        {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="p-3 text-center text-[#68645D] whitespace-nowrap">
                        {m.previousStock} → <strong className="text-[#242321]">{m.newStock}</strong>
                      </td>
                      <td className="p-3 text-[#4F4B45]">
                        {m.reason}
                        {m.referenceOrderCode && (
                          <span className="ml-1.5 font-mono text-[11px] text-[#21666A]">({m.referenceOrderCode})</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- MODAL: MOVIMENTAR ESTOQUE ---------------- */}
      {movementTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleSubmitMovement}
            className="w-full max-w-md border border-[#E5DFD5] bg-white p-6 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-serif text-2xl text-[#242321]">Movimentar estoque</h3>
                <p className="text-[#68645D] mt-0.5">
                  <span className="font-mono font-semibold text-[#21666A]">{movementTarget.sku}</span> · {movementTarget.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMovementTarget(null)}
                className="p-1 text-[#68645D] hover:text-[#242321]"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block font-medium mb-1">Tipo de movimentação</label>
              <select
                value={movType}
                onChange={(e) => setMovType(e.target.value as typeof movType)}
                className="w-full border border-[#E5DFD5] bg-white px-3 py-2"
              >
                <option value="entrada">Entrada de mercadoria (+)</option>
                <option value="reposicao">Reposição (+)</option>
                <option value="devolucao">Devolução (+)</option>
                <option value="ajuste">Ajuste de inventário (+ ou -)</option>
              </select>
            </div>

            {movementTarget.variations && movementTarget.variations.length > 0 && (
              <div>
                <label className="block font-medium mb-1">Variação *</label>
                <select
                  required
                  value={movVariationId}
                  onChange={(e) => setMovVariationId(e.target.value)}
                  className="w-full border border-[#E5DFD5] bg-white px-3 py-2"
                >
                  {movementTarget.variations.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.sku} · {v.label} (saldo atual: {v.stock})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">
                  Quantidade {movType === 'ajuste' ? '(ex.: -2 ou 5)' : '*'}
                </label>
                <input
                  required
                  type="number"
                  value={movQty}
                  onChange={(e) => setMovQty(e.target.value)}
                  className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Custo unit. (opcional)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={movUnitCost}
                  onChange={(e) => setMovUnitCost(e.target.value)}
                  placeholder="R$"
                  className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium mb-1">Motivo / observação *</label>
              <input
                required
                value={movReason}
                onChange={(e) => setMovReason(e.target.value)}
                placeholder="Ex.: Compra lote fornecedor X, conferência física..."
                className="w-full border border-[#E5DFD5] px-3 py-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMovementTarget(null)}
                className="border border-[#E5DFD5] px-4 py-2"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={movSaving}
                className="bg-[#2A7E82] px-5 py-2 text-white font-medium hover:bg-[#21666A] disabled:opacity-50"
              >
                {movSaving ? 'Registrando...' : 'Confirmar movimentação'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

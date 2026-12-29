import { useEffect, useMemo, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import type { Product } from '../types';
import { CATEGORIES, getEffectivePrice } from '../lib/storefront';
import { ProductCard } from './ProductCard';

interface CatalogPageProps {
  products: Product[];
  favorites: string[];
  initialCategory?: string;
  initialFilter?: string;
  initialQuery?: string;
  onToggleFavorite: (productId: string) => void;
  onQuickView: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onOpenProduct: (slug: string) => void;
}

export function CatalogPage({
  products,
  favorites,
  initialCategory = 'all',
  initialFilter = '',
  initialQuery = '',
  onToggleFavorite,
  onQuickView,
  onAddToCart,
  onOpenProduct,
}: CatalogPageProps) {
  const [category, setCategory] = useState(initialCategory || 'all');
  const [flagFilter, setFlagFilter] = useState(initialFilter || '');
  const [searchQuery, setSearchQuery] = useState(initialQuery || '');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [sortBy, setSortBy] = useState<'recent' | 'price_asc' | 'price_desc' | 'bestsellers'>('recent');
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    setCategory(initialCategory || 'all');
  }, [initialCategory]);

  useEffect(() => {
    setFlagFilter(initialFilter || '');
  }, [initialFilter]);

  useEffect(() => {
    setSearchQuery(initialQuery || '');
  }, [initialQuery]);

  const filteredProducts = useMemo(() => {
    let list = [...products];

    if (category && category !== 'all') {
      if (category === 'novidades') list = list.filter((p) => p.isNew);
      else if (category === 'ouro-18k') list = list.filter((p) => p.material === 'Prata 925 banhada a ouro 18k');
      else list = list.filter((p) => p.category === category);
    }

    if (flagFilter === 'novidades') list = list.filter((p) => p.isNew);
    if (flagFilter === 'mais-vendidos') list = list.filter((p) => p.isBestSeller);
    if (inStockOnly) list = list.filter((p) => p.stock > 0);

    const parsedMax = Number(maxPrice);
    if (maxPrice !== '' && !Number.isNaN(parsedMax) && parsedMax > 0) {
      list = list.filter((p) => getEffectivePrice(p) <= parsedMax);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.material.toLowerCase().includes(q),
      );
    }

    if (sortBy === 'price_asc') list.sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
    else if (sortBy === 'price_desc') list.sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
    else if (sortBy === 'bestsellers') list.sort((a, b) => b.salesCount - a.salesCount);
    else list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return list;
  }, [products, category, flagFilter, inStockOnly, maxPrice, searchQuery, sortBy]);

  const clearFilters = () => {
    setCategory('all');
    setFlagFilter('');
    setSearchQuery('');
    setInStockOnly(false);
    setMaxPrice('');
    setSortBy('recent');
  };

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
      <div className="border-b border-[#E5DFD5] pb-8 mb-8">
        <p className="text-xs font-medium tracking-[0.12em] text-[#A68B5B] mb-2">
          Lunéa Joias
        </p>
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl sm:text-5xl font-medium text-[#242321]">
              Nossa coleção
            </h1>
            <p className="mt-2 text-sm text-[#68645D] tabular-nums">
              {filteredProducts.length} {filteredProducts.length === 1 ? 'peça encontrada' : 'peças encontradas'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#68645D]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar peça..."
                className="w-56 border border-[#E5DFD5] bg-white py-2 pl-9 pr-3 text-sm text-[#242321] focus:border-[#2A7E82] focus:outline-none"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Ordenar produtos"
              className="border border-[#E5DFD5] bg-white px-3 py-2 text-sm text-[#242321] focus:border-[#2A7E82] focus:outline-none"
            >
              <option value="recent">Mais recentes</option>
              <option value="bestsellers">Mais vendidos</option>
              <option value="price_asc">Menor preço</option>
              <option value="price_desc">Maior preço</option>
            </select>

            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 border border-[#E5DFD5] bg-white px-3.5 py-2 text-sm text-[#242321] hover:border-[#2A7E82] lg:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" />
              Filtros
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-10">
        {/* Sidebar Filters */}
        <aside
          className={`${filtersOpen ? 'block' : 'hidden'} lg:block space-y-8`}
          aria-label="Filtros do catálogo"
        >
          <div>
            <h2 className="font-serif text-xl font-medium text-[#242321] mb-3">Categoria</h2>
            <div className="flex flex-col items-start gap-1.5 text-sm">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`py-1 text-left transition-colors ${
                  category === 'all' ? 'font-medium text-[#2A7E82] underline underline-offset-4' : 'text-[#68645D] hover:text-[#242321]'
                }`}
              >
                Todas as peças
              </button>
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => setCategory(cat.slug)}
                  className={`py-1 text-left transition-colors ${
                    category === cat.slug ? 'font-medium text-[#2A7E82] underline underline-offset-4' : 'text-[#68645D] hover:text-[#242321]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[#E5DFD5] pt-6">
            <h2 className="font-serif text-xl font-medium text-[#242321] mb-3">Destaques</h2>
            <div className="flex flex-col items-start gap-2 text-sm text-[#68645D]">
              <button
                type="button"
                onClick={() => setFlagFilter(flagFilter === 'novidades' ? '' : 'novidades')}
                className={flagFilter === 'novidades' ? 'font-medium text-[#2A7E82]' : 'hover:text-[#242321]'}
              >
                {flagFilter === 'novidades' ? '✓ ' : ''}Novidades
              </button>
              <button
                type="button"
                onClick={() => setFlagFilter(flagFilter === 'mais-vendidos' ? '' : 'mais-vendidos')}
                className={flagFilter === 'mais-vendidos' ? 'font-medium text-[#2A7E82]' : 'hover:text-[#242321]'}
              >
                {flagFilter === 'mais-vendidos' ? '✓ ' : ''}Mais vendidos
              </button>
            </div>
          </div>

          <div className="border-t border-[#E5DFD5] pt-6">
            <h2 className="font-serif text-xl font-medium text-[#242321] mb-3">Preço máximo</h2>
            <select
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="w-full border border-[#E5DFD5] bg-white px-3 py-2 text-sm text-[#242321] focus:border-[#2A7E82] focus:outline-none"
            >
              <option value="">Qualquer valor</option>
              <option value="100">Até R$ 100</option>
              <option value="150">Até R$ 150</option>
              <option value="200">Até R$ 200</option>
              <option value="300">Até R$ 300</option>
            </select>
          </div>

          <div className="border-t border-[#E5DFD5] pt-6">
            <label className="flex items-center gap-2.5 text-sm text-[#242321] cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="accent-[#2A7E82]"
              />
              Apenas em estoque
            </label>
          </div>

          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#68645D] hover:text-[#242321]"
          >
            <X className="h-3.5 w-3.5" />
            Limpar filtros
          </button>
        </aside>

        {/* Product Grid */}
        <div>
          {filteredProducts.length === 0 ? (
            <div className="border border-[#E5DFD5] bg-white p-12 text-center">
              <p className="font-serif text-2xl text-[#242321]">Nenhuma peça encontrada</p>
              <p className="mt-2 text-sm text-[#68645D]">
                Tente remover alguns filtros ou buscar por outro termo.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-6 bg-[#2A7E82] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#21666A]"
              >
                Ver todas as peças
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  isFavorite={favorites.includes(product.id)}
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

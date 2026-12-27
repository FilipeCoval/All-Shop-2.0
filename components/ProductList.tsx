import { LoadingNotice } from '../src/components/LoadingNotice';
import { storeImage, storeImageSet } from '../src/domain/storeImages';

import React, { useState, useMemo, useEffect } from 'react';
// Force rebuild
import { Product, ProductVariant } from '../types';
import { Plus, Eye, AlertTriangle, ArrowRight, Search, Heart, ArrowUpDown, LayoutGrid, List, ChevronLeft, ChevronRight, Zap, Flame, Sparkles, Star, CalendarClock, Loader2, Scale, ArrowDown } from 'lucide-react';
import QuickViewModal from './QuickViewModal';
import InteractiveProductCard from './InteractiveProductCard';
import { useStoreCategories } from '../hooks/useStoreCategories';
import { effectiveProductAvailability, type EffectiveProductAvailability } from '../src/domain/productAvailability';
import { productStartingPrice, publicProductSummary } from '../src/domain/productPresentation';
import { hasPreorderAvailability } from '../src/domain/preorder';
import { filamentFacets, FILAMENT_MATERIALS, matchesCatalogSearch, normalizeCatalogText as normalizeString, type FilamentMaterial } from '../src/domain/catalogSearch';

interface ProductListProps {
  products: Product[];
  loading?: boolean;
  loadError?: string | null;
  onAddToCart: (product: Product, variant?: ProductVariant) => void;
  getStock: (productId: number, variant?: string) => number;
  wishlist: number[];
  onToggleWishlist: (id: number) => void;
  searchTerm: string;
  selectedCategory: string;
  onCategoryChange: (category: string) => void;
  processingProductIds?: number[];
  compareList: number[];
  onToggleCompare: (id: number) => void;
  onOpenComparator: () => void;
  isAdmin?: boolean;
  fixedCollection?: boolean;
}

const ProductList: React.FC<ProductListProps> = ({ 
    products = [],
    loading = false,
    loadError = null,
    onAddToCart, 
    getStock, 
    wishlist = [], 
    onToggleWishlist, 
    searchTerm = '',
    selectedCategory,
    onCategoryChange,
    processingProductIds = [],
    compareList = [],
    onToggleCompare,
    onOpenComparator,
    isAdmin = false,
    fixedCollection = false
}) => {
  const [sortOption, setSortOption] = useState<'default' | 'price-asc' | 'price-desc'>('default');
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  
  // --- LÓGICA INTELIGENTE DE VISUALIZAÇÃO ---
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
      try {
          const savedMode = localStorage.getItem('view_mode_pref');
          if (savedMode === 'grid' || savedMode === 'list') return savedMode;
          // Deteção de Mobile vs Desktop
          return window.innerWidth < 768 ? 'list' : 'grid';
      } catch {
          return 'grid';
      }
  });

  useEffect(() => {
      localStorage.setItem('view_mode_pref', viewMode);
  }, [viewMode]);

  const [currentPage, setCurrentPage] = useState(1);
  const [material, setMaterial] = useState<FilamentMaterial | ''>('');
  const [brand, setBrand] = useState('');
  const itemsPerPage = 9; 

  const handleProductClick = (id: number) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    window.location.hash = `product/${id}`;
  };

  useEffect(() => {
    setMaterial('');
    setBrand('');
  }, [searchTerm, selectedCategory]);

  const { categories: storeCategories } = useStoreCategories(true);

  const visibleProducts = useMemo(() => products.filter(product => !product.isPrivate || isAdmin), [products, isAdmin]);

  const categories = useMemo(() => {
    const predefinedCats = storeCategories.map(c => c.name);
    const predefinedNormalized = new Set(predefinedCats.map(normalizeString));
    
    let extraCats = new Set<string>();
    visibleProducts.forEach(p => {
        const cat = p.category || 'Outros';
        if (!predefinedNormalized.has(normalizeString(cat))) {
            extraCats.add(cat);
        }
    });

    const all = ['Todas', ...predefinedCats, ...Array.from(extraCats)];
    const seen = new Set<string>();
    const uniqueList: string[] = [];
    all.forEach(cat => {
        const norm = normalizeString(cat);
        if (!seen.has(norm)) {
            seen.add(norm);
            uniqueList.push(cat);
        }
    });

    return uniqueList;
  }, [visibleProducts, storeCategories]);

  const candidates = useMemo(() => visibleProducts
    .filter(product => selectedCategory === 'Todas' || normalizeString(product.category || 'Outros') === normalizeString(selectedCategory))
    .map(product => ({ product, facets: filamentFacets(product) }))
    .filter(({ product, facets }) => matchesCatalogSearch(product, searchTerm, facets)),
  [visibleProducts, selectedCategory, searchTerm]);

  const materials = FILAMENT_MATERIALS.filter(option => candidates.some(({ facets }) => facets?.material === option));
  const showFilters = materials.length > 0 && (selectedCategory !== 'Todas' || !!searchTerm.trim());
  const activeMaterial = showFilters && material && materials.includes(material) ? material : '';
  const brands = new Map<string, string>();
  for (const { facets } of candidates) {
    if (facets?.brand && (!activeMaterial || facets.material === activeMaterial)) {
      brands.set(normalizeString(facets.brand), facets.brand);
    }
  }
  const activeBrand = showFilters && brands.has(brand) ? brand : '';

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedCategory, activeMaterial, activeBrand, sortOption]);

  const filteredAndSortedProducts = useMemo(() => {
      const result = candidates.filter(({ facets }) =>
        (!activeMaterial || facets?.material === activeMaterial) &&
        (!activeBrand || (facets && normalizeString(facets.brand) === activeBrand))
      );

      // 2. Ordenação
      result.sort(({ product: a }, { product: b }) => {
          // Helper para obter o menor preço (se tiver variantes)
          const getPrice = (p: Product) => productStartingPrice(p);

          if (sortOption === 'price-asc') {
              return getPrice(a) - getPrice(b);
          } else if (sortOption === 'price-desc') {
              return getPrice(b) - getPrice(a);
          } else {
              // --- ORDENAÇÃO PADRÃO (Stock > Novidade Tag > Recentes) ---
              
              const stockA = getStock(a.id);
              const stockB = getStock(b.id);
              
              // Define o que é "Visível/Prioritário": Tem Stock OU é infinito (999) OU está marcado como "Em Breve"
              const isAvailableA = effectiveProductAvailability(a, stockA) !== 'OUT_OF_STOCK' || hasPreorderAvailability(a);
              const isAvailableB = effectiveProductAvailability(b, stockB) !== 'OUT_OF_STOCK' || hasPreorderAvailability(b);

              // 1º Critério: Disponibilidade (Stock aparece antes de Esgotado)
              if (isAvailableA && !isAvailableB) return -1; // A sobe
              if (!isAvailableA && isAvailableB) return 1;  // B sobe

              // 2º Critério: Tag (Qualquer badge sobre, mas priorizando importantes)
              const getBadgePriority = (badges: string[] = []) => {
                  const upper = badges.map(b => b.toUpperCase());
                  if (upper.includes('MAIS VENDIDO') || upper.includes('NOVIDADE')) return 3;
                  if (upper.includes('PROMOÇÃO')) return 2;
                  if (upper.length > 0) return 1;
                  return 0;
              };

              const priorityA = getBadgePriority(a.badges);
              const priorityB = getBadgePriority(b.badges);

              if (priorityA > priorityB) return -1; // A (Maior prioridade) sobe
              if (priorityA < priorityB) return 1;  // B (Maior prioridade) sobe

              // 3º Critério: ID Decrescente (Mais recentes/adicionados por último aparecem primeiro)
              return b.id - a.id;
          }
      });

      return result;
  }, [candidates, activeMaterial, activeBrand, sortOption, getStock]);

  const totalPages = Math.ceil(filteredAndSortedProducts.length / itemsPerPage);
  const paginatedProducts = filteredAndSortedProducts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const handlePageChange = (newPage: number) => {
      if (newPage >= 1 && newPage <= totalPages) {
          setCurrentPage(newPage);
          document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
      }
  };

  const getProductBadge = (product: Product, availability: EffectiveProductAvailability) => {
      if (availability !== 'AVAILABLE' && hasPreorderAvailability(product)) return { text: 'PRÉ-RESERVA', color: 'bg-orange-500', icon: <CalendarClock size={10} /> };
      if (availability === 'COMING_SOON') return { text: 'EM BREVE', color: 'bg-purple-600', icon: <CalendarClock size={10} /> };
      const variantPromotion = product.variants?.some((variant) => Number(variant.originalPrice ?? 0) > Number(variant.price ?? 0));
      if (variantPromotion || (!product.variants?.length && product.promoEndsAt && new Date(product.promoEndsAt) > new Date())) return { text: 'PROMOÇÃO', color: 'bg-red-600', icon: <Zap size={10} /> };
      
      if (product.badges && product.badges.length > 0) {
          const upperBadges = product.badges.map(b => b.toUpperCase());
          
          if (upperBadges.includes('NOVIDADE')) return { text: 'NOVIDADE', color: 'bg-indigo-600', icon: <Sparkles size={10} /> };
          if (upperBadges.includes('MAIS VENDIDO')) return { text: 'MAIS VENDIDO', color: 'bg-orange-500', icon: <Flame size={10} /> };
          if (upperBadges.includes('PROMOÇÃO') && (!product.variants?.length || variantPromotion)) return { text: 'PROMOÇÃO', color: 'bg-red-600', icon: <Zap size={10} /> };
          if (upperBadges.includes('LIMITADO')) return { text: 'EDIÇÃO LIMITADA', color: 'bg-purple-600', icon: <Star size={10} /> };
          if (upperBadges.includes('OUTLET')) return { text: 'OUTLET', color: 'bg-gray-600', icon: <ArrowDown size={10} /> };
          if (upperBadges.includes('ESSENCIAL')) return { text: 'ESSENCIAL', color: 'bg-blue-600', icon: <Star size={10} /> };
      }
      return null;
  };
  
  const getDisplayPrice = (product: Product) => {
      const hasVariants = product.variants && product.variants.length > 0;
      if (hasVariants && product.variants) {
          const minPrice = Math.min(...product.variants.map(v => v.price));
          return { price: minPrice, prefix: "A partir de" };
      }
      return { price: product.price, prefix: null };
  };

  return (
    <section id="products" className="scroll-mt-20 pt-2 pb-12 bg-gray-50 dark:bg-[#020617] min-h-[600px] transition-colors duration-300">
      <div className="container mx-auto px-4">
        
        <div className="max-w-6xl mx-auto space-y-6 mb-8">
            {/* ... (Keep existing category filter UI) ... */}
            <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white dark:bg-[#0f172a] p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800 transition-colors">
                <div className="flex flex-wrap justify-center md:justify-start gap-2">
                    {fixedCollection ? <a href="/" className="text-sm font-bold text-primary hover:underline">Ver catálogo completo</a> : categories.map(cat => (
                        <button
                            key={cat}
                            aria-pressed={selectedCategory === cat}
                            onClick={() => { setMaterial(''); setBrand(''); onCategoryChange(cat); }}
                            className={`px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 border
                                ${selectedCategory === cat 
                                    ? 'bg-primary text-white border-primary shadow-sm' 
                                    : 'bg-gray-50 dark:bg-slate-800 text-gray-600 dark:text-slate-300 border-gray-200 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-700'
                                }
                            `}
                        >
                            {cat}
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-2 sm:gap-4 border-t border-gray-200 dark:border-slate-800 md:border-t-0 pt-4 md:pt-0 w-full md:w-auto justify-between md:justify-end md:shrink-0 max-[380px]:flex-col">
                    <div className="relative group min-w-0 md:min-w-[180px] max-[380px]:w-full">
                        <ArrowUpDown size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <select 
                            aria-label="Ordenar produtos"
                            value={sortOption}
                            onChange={(e) => setSortOption(e.target.value as any)}
                            className="w-full pl-10 pr-4 py-2 border border-gray-200 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 focus:ring-2 focus:ring-primary outline-none cursor-pointer text-gray-700 dark:text-slate-200 font-medium"
                        >
                            <option value="default" className="dark:bg-slate-800">Relevância (Novidades)</option>
                            <option value="price-asc" className="dark:bg-slate-800">Preço: Menor para Maior</option>
                            <option value="price-desc" className="dark:bg-slate-800">Preço: Maior para Menor</option>
                        </select>
                    </div>

                    <div className="flex items-center bg-gray-100 dark:bg-slate-800 rounded-lg p-1 border border-gray-200 dark:border-slate-700">
                        <button onClick={() => setViewMode('grid')} className={`p-2 rounded-md transition-all ${viewMode === 'grid' ? 'bg-white dark:bg-slate-600 text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600 dark:hover:text-slate-300'}`} title="Grelha"><LayoutGrid size={18} /></button>
                        <button onClick={() => setViewMode('list')} className={`p-2 rounded-md transition-all ${viewMode === 'list' ? 'bg-white dark:bg-slate-600 text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600 dark:hover:text-slate-300'}`} title="Lista"><List size={18} /></button>
                    </div>
                </div>
            </div>
            {searchTerm.trim() && (
                <div className="flex items-center justify-between gap-3 text-sm text-gray-700 dark:text-slate-200">
                    <span className="break-words min-w-0">Pesquisa: <strong>“{searchTerm.trim()}”</strong></span>
                    <button type="button" className="shrink-0 font-semibold underline underline-offset-4" onClick={() => onCategoryChange('Todas')}>Limpar pesquisa</button>
                </div>
            )}
            {showFilters && (
                <div className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#0f172a] sm:flex-row sm:items-end sm:justify-between">
                    <fieldset className="min-w-0">
                        <legend className="mb-2 text-sm font-bold text-gray-900 dark:text-white">Material do filamento</legend>
                        <div className="flex flex-wrap gap-2">
                            {(['', ...materials] as const).map(option => (
                                <button key={option || 'all'} type="button" aria-pressed={option === activeMaterial}
                                    onClick={() => { setMaterial(option); setBrand(''); }}
                                    className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${option === activeMaterial
                                      ? 'border-orange-600 bg-orange-50 text-orange-800 dark:border-orange-400 dark:bg-orange-950 dark:text-orange-200'
                                      : 'border-gray-200 text-gray-700 hover:border-primary dark:border-slate-700 dark:text-slate-200'}`}>
                                    {option || 'Todos'}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                    {brands.size > 0 && (
                        <label className="flex min-w-0 flex-col gap-2 text-sm font-bold text-gray-900 dark:text-white sm:w-52 sm:shrink-0">
                            Marca
                            <select className="min-h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-base font-medium dark:border-slate-700 dark:bg-slate-800 sm:text-sm"
                                value={activeBrand} onChange={event => setBrand(event.target.value)}>
                                <option value="">Todas as marcas</option>
                                {[...brands].sort((first, second) => first[1].localeCompare(second[1], 'pt')).map(([key, label]) => (
                                    <option key={key} value={key}>{label}</option>
                                ))}
                            </select>
                        </label>
                    )}
                </div>
            )}
        </div>

        {/* FLOATING COMPARATOR BUTTON */}
        {compareList.length > 0 && (
            <button 
                onClick={onOpenComparator}
                className="fixed bottom-6 left-6 z-50 bg-gray-900 dark:bg-white text-white dark:text-gray-900 px-6 py-3 rounded-full font-bold shadow-2xl flex items-center gap-2 animate-bounce-slow hover:scale-105 transition-transform border-2 border-white dark:border-gray-900"
            >
                <Scale size={20} />
                Comparar ({compareList.length})
            </button>
        )}

        {loading || loadError ? <LoadingNotice pending={loading} error={loadError} /> : filteredAndSortedProducts.length === 0 ? (
            <div className="text-center py-16 bg-white dark:bg-[#0f172a] rounded-2xl border border-gray-100 dark:border-slate-800 shadow-sm max-w-4xl mx-auto transition-colors">
                <Search size={48} className="text-gray-400 mx-auto mb-4" />
                <h3 className="text-xl font-bold text-gray-900 dark:text-white">Sem resultados</h3>
                <p className="text-gray-500 dark:text-slate-400">Tente limpar os filtros ou ajustar a pesquisa.</p>
                <button onClick={() => { onCategoryChange('Todas'); setSortOption('default'); }} className="mt-4 text-primary font-bold hover:underline">Limpar filtros</button>
            </div>
        ) : (
            <div className={`max-w-6xl mx-auto transition-all duration-300 ${viewMode === 'grid' 
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8' 
                : 'flex flex-col gap-4'
            }`}>
            {paginatedProducts.map(({ product, facets }) => {
                const categoryLabel = facets ? [facets.material, facets.brand].filter(Boolean).join(' · ') : product.category;
                const stock = getStock(product.id);
                const availability = effectiveProductAvailability(product, stock);
                const isOutOfStock = availability === 'OUT_OF_STOCK';
                const isComingSoon = availability === 'COMING_SOON';
                const isUnavailable = availability !== 'AVAILABLE';
                const preorderAvailable = isUnavailable && hasPreorderAvailability(product);
                
                const promoEnded = product.promoEndsAt ? new Date(product.promoEndsAt) <= new Date() : false;
                const hasVariants = Boolean(product.variants?.length);
                const badge = getProductBadge(product, availability);

                // Num produto com versões, o cartão mostra apenas o menor preço.
                // Promoções e preços anteriores pertencem à versão escolhida e só aparecem no detalhe.
                const displayPrice = hasVariants
                    ? productStartingPrice(product)
                    : promoEnded && product.originalPrice ? product.originalPrice : product.price;
                const pricePrefix = hasVariants ? 'Desde' : null;
                const publicDescription = publicProductSummary(product);

                const isProcessing = processingProductIds.includes(product.id);
                const showPromo = !hasVariants && !promoEnded && product.originalPrice && product.originalPrice > displayPrice;

                if (viewMode === 'list') {
                    return (
                        <div key={product.id} className="bg-white dark:bg-[#0f172a] rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-all border border-gray-100 dark:border-slate-800 flex items-stretch group animate-fade-in relative">
                            <a href={`/p/${product.id}`} onClick={handleProductClick(product.id)} className="w-1/3 sm:w-56 self-stretch bg-gray-50 dark:bg-slate-900 relative shrink-0 p-2 sm:p-4 flex items-center justify-center min-h-[8rem]">
                                <img src={storeImage(product.image)} loading="lazy" decoding="async" alt={product.name} className={`max-w-[110%] max-h-[110%] object-contain scale-110 transition-transform group-hover:scale-125 ${isOutOfStock && !preorderAvailable ? 'grayscale opacity-70' : ''}`} />
                                {isOutOfStock && !preorderAvailable && <span className="absolute top-2 left-2 bg-red-600 text-white text-[10px] font-bold px-2 py-1 rounded">ESGOTADO</span>}
                                {badge && <span className={`absolute top-2 left-2 ${badge.color} text-white text-[10px] font-bold px-2 py-1 rounded flex items-center gap-1 shadow-sm`}>{badge.icon}{badge.text}</span>}
                            </a>
                            <div className="min-w-0 flex-1 p-3 sm:p-6 flex flex-col md:flex-row gap-4">
                                <div className="flex-1">
                                    <div className="flex items-center justify-between mb-2">
                                        <div className="text-xs font-bold text-primary uppercase tracking-wider">{categoryLabel}</div>
                                        <div className="flex gap-2">
                                            <button onClick={(e) => { e.stopPropagation(); onToggleCompare(product.id); }} className={`p-1.5 rounded-full transition-colors ${compareList.includes(product.id) ? 'bg-primary text-white' : 'text-gray-300 hover:text-primary dark:text-slate-500 dark:hover:text-primary'}`} title="Comparar">
                                                <Scale size={18} />
                                            </button>
                                            <button onClick={(e) => { e.stopPropagation(); onToggleWishlist(product.id); }} className="text-gray-300 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-500">
                                                <Heart size={20} className={wishlist.includes(product.id) ? "fill-red-500 text-red-500" : ""} />
                                            </button>
                                        </div>
                                    </div>
                                    <a href={`/p/${product.id}`} onClick={handleProductClick(product.id)} className="block hover:text-primary transition-colors">
                                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">{product.name}</h3>
                                    </a>
                                    <p className="text-sm text-gray-500 dark:text-slate-400 line-clamp-2 mb-3">{publicDescription}</p>
                                </div>
                                <div className="flex flex-wrap md:flex-col justify-between items-end gap-3 md:min-w-[140px] md:border-l border-gray-100 dark:border-slate-800 md:pl-6">
                                    <div className="text-right">
                                        {pricePrefix && <div className="text-xs text-gray-500 dark:text-slate-400">{pricePrefix}</div>}
                                        {showPromo && <div className="text-sm text-gray-400 line-through font-medium">{new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(product.originalPrice!)}</div>}
                                        <div className={`text-2xl font-bold ${showPromo ? 'text-red-600' : 'text-gray-900 dark:text-white'}`}>{new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(displayPrice)}</div>
                                        <div className="text-[10px] font-bold mt-1 text-gray-400 dark:text-slate-500 uppercase tracking-tight">
                                           {preorderAvailable ? 'Pré-reserva com 50%' : isComingSoon ? 'Em breve' : isOutOfStock ? 'Esgotado' : (stock <= 3 ? 'Últimas unidades' : '')}
                                        </div>
                                    </div>
                                    {hasVariants ? (
                                        <button onClick={handleProductClick(product.id)} className="px-4 py-2 rounded-lg font-bold text-sm flex items-center gap-2 bg-secondary hover:bg-primary text-white"><Eye size={16} /> Ver Opções</button>
                                    ) : isComingSoon || preorderAvailable ? (
                                        <button onClick={handleProductClick(product.id)} className="px-4 py-2 bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 hover:bg-purple-200 dark:hover:bg-purple-900/50 rounded-lg text-sm font-bold transition-colors">Ver Detalhes</button>
                                    ) : (
                                        <button onClick={() => onAddToCart(product)} disabled={isUnavailable || isProcessing} className={`px-4 py-2 rounded-lg font-bold text-sm flex items-center gap-2 ${isUnavailable ? 'bg-gray-200 dark:bg-slate-700 text-gray-400 cursor-not-allowed' : 'bg-secondary hover:bg-primary text-white'}`}>
                                            {isProcessing ? <Loader2 size={16} className="animate-spin"/> : isOutOfStock ? 'Esgotado' : isComingSoon ? 'Em breve' : <><Plus size={16} /> Comprar</>}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                }

                return (
                    <InteractiveProductCard 
                        key={product.id}
                        product={product}
                        categoryLabel={categoryLabel}
                        availableStock={stock}
                        onAddToCart={onAddToCart}
                        isProcessing={isProcessing}
                        availability={availability}
                        badge={badge}
                        wishlist={wishlist}
                        onToggleWishlist={onToggleWishlist}
                        compareList={compareList}
                        onToggleCompare={onToggleCompare}
                        handleProductClick={handleProductClick}
                        setQuickViewProduct={setQuickViewProduct}
                        displayPrice={displayPrice}
                        pricePrefix={pricePrefix}
                        showPromo={!!showPromo}
                        publicDescription={publicDescription}
                    />
                );
            })}
            </div>
        )}

        {/* ... (Pagination controls remain the same) ... */}
        {filteredAndSortedProducts.length > itemsPerPage && (
            <div className="flex justify-center items-center gap-2 mt-16 animate-fade-in-up">
                <button onClick={() => handlePageChange(currentPage - 1)} disabled={currentPage === 1} className="p-2 rounded-lg bg-white dark:bg-[#0f172a] border border-gray-200 dark:border-slate-800 text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 disabled:opacity-50"><ChevronLeft size={20} /></button>
                {Array.from({ length: totalPages }, (_, i) => (
                    <button key={i} onClick={() => handlePageChange(i + 1)} className={`w-10 h-10 rounded-lg text-sm font-bold transition-all ${currentPage === i + 1 ? 'bg-primary text-white shadow-md transform scale-105' : 'bg-white dark:bg-[#0f172a] text-gray-600 dark:text-slate-300 border border-gray-200 dark:border-slate-800 hover:bg-gray-50 dark:hover:bg-slate-800'}`}>{i + 1}</button>
                ))}
                <button onClick={() => handlePageChange(currentPage + 1)} disabled={currentPage === totalPages} className="p-2 rounded-lg bg-white dark:bg-[#0f172a] border border-gray-200 dark:border-slate-800 text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 disabled:opacity-50"><ChevronRight size={20} /></button>
            </div>
        )}

        {/* Quick View Modal */}
        {quickViewProduct && (
            <QuickViewModal 
                product={quickViewProduct} 
                onClose={() => setQuickViewProduct(null)} 
                onAddToCart={onAddToCart} 
                getStock={getStock}
            />
        )}
      </div>
    </section>
  );
};

export default ProductList;

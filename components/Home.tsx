
import { Product, ProductVariant, Review } from '../types';
import React, { useState, useMemo, useEffect } from 'react';
import { ArrowRight, Star, Truck, ShieldCheck, CheckCircle, Loader2, Mail, Zap, Flame, Sparkles, Star as StarIcon, CalendarClock, AlertTriangle } from 'lucide-react';
import ProductList from './ProductList';
import {  db , modularDb } from '../services/firebaseConfig';
import { collection, addDoc } from 'firebase/firestore';
import { useStoreCategories } from '../hooks/useStoreCategories';
import StoreReviews from './StoreReviews';
import NewYearTeaser from './NewYearTeaser';

interface HomeProps {
  products: Product[];
  onAddToCart: (product: Product, variant?: ProductVariant) => void;
  getStock: (productId: number) => number;
  wishlist: number[];
  onToggleWishlist: (id: number) => void;
  searchTerm: string;
  selectedCategory: string;
  onCategoryChange: (category: string) => void;
  processingProductIds?: number[];
  compareList: number[];
  onToggleCompare: (id: number) => void;
  onOpenComparator: () => void;
  reviews?: Review[];
  isAdmin: boolean;
}

const Home: React.FC<HomeProps> = ({ 
    products, 
    onAddToCart, 
    getStock, 
    wishlist, 
    onToggleWishlist, 
    searchTerm, 
    selectedCategory, 
    onCategoryChange,
    processingProductIds = [],
    compareList = [],
    onToggleCompare,
    onOpenComparator,
    reviews = [],
    isAdmin
}) => {
  const { categories: storeCategories, loading: catsLoading } = useStoreCategories();
  const [email, setEmail] = useState('');
  const [subStatus, setSubStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  
  // --- HERO BANNER STATE ---
  const [currentSlide, setCurrentSlide] = useState(0);
  const showNewYearTeaser = import.meta.env.VITE_LOYALTY_PREVIEW === 'true' && !searchTerm.trim() && selectedCategory === 'Todas';
  const slides = [
    ...(showNewYearTeaser ? [{ id: 0, title: '2027 — Um novo nível está a chegar.', teaser: true as const }] : []),
    {
      id: 1,
      title: "Nova Xiaomi TV Box S (3ª Gen)",
      subtitle: "A revolução 4K chegou. Google TV e Processador Rápido.",
      cta: "Comprar Agora",
      image: "https://gadget99.com.bd/wp-content/uploads/2025/04/Xiaomi-TV-Box-S-3rd-Gen-4K-UHD-image-quality.jpg",
      linkProductId: 6
    },
    {
      id: 2,
      title: "Stock 100% Nacional 🇵🇹",
      subtitle: "Nada de Dropshipping. Armazém em Leiria com entrega em 24h.",
      cta: "Ver Stock Real",
      image: "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?q=80&w=2500&auto=format&fit=crop",
      action: () => document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' })
    },
    {
      id: 3,
      title: "Envios Grátis ≥ 65€ (clientes)",
      subtitle: "Para Portugal Continental. Compre com confiança e rapidez.",
      cta: "Aproveitar",
      image: "https://images.unsplash.com/photo-1566576912321-d58ddd7a6088?q=80&w=2500&auto=format&fit=crop",
      action: () => document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' })
    }
  ];

  // Keep the carousel within bounds even when searching hides the teaser.
  const activeSlide = currentSlide % slides.length;
  useEffect(() => {
    const timer = setTimeout(() => {
      setCurrentSlide((activeSlide + 1) % slides.length);
    }, showNewYearTeaser && activeSlide === 0 ? 8000 : 6000);
    return () => clearTimeout(timer);
  }, [activeSlide, slides.length, showNewYearTeaser]);


  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setSubStatus('loading');
    
    try {
      const normalizedEmail = email.trim().toLowerCase();
      
      await addDoc(collection(modularDb, 'newsletter_subscriptions'), {
        email: normalizedEmail,
        date: new Date().toISOString(),
        source: 'website_home'
      });

      setSubStatus('success');
      setEmail(''); 
    
    } catch (error) {
      console.error(error);
      setSubStatus('error');
      setTimeout(() => setSubStatus('idle'), 4000); 
    }
  };

  const categoryVisuals = useMemo(() => {
      const allCats = [{ name: 'Todas', image: "https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&q=80" }];
      
      const mappedCats = storeCategories.map(cat => ({ name: cat.name, image: cat.image }));
      
      const finalCats = [...allCats, ...mappedCats];
      return [...finalCats, ...finalCats]; // Duplicado para o efeito marquee
  }, [storeCategories]);


  const handleCategoryClick = (cat: string) => {
      onCategoryChange(cat);
      setTimeout(() => {
        document.getElementById('products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
  };

  const handleBannerClick = (slide: any) => {
    if (slide.linkProductId) window.location.hash = `#product/${slide.linkProductId}`;
    else if (slide.category) {
        onCategoryChange(slide.category);
        document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
    } else if (slide.action) slide.action();
  };

  return (
    <>
      <section aria-label="Destaques da loja" className="relative w-full h-[220px] md:h-[350px] overflow-hidden bg-gray-900 group shadow-lg">
        {slides.map((slide, index) => (
          <div key={slide.id} aria-hidden={index !== activeSlide} className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${index === activeSlide ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'}`}>
             {'teaser' in slide ? (import.meta.env.VITE_LOYALTY_PREVIEW === 'true' && <NewYearTeaser />) : <>
             <img src={slide.image} alt={slide.title} className="absolute inset-0 w-full h-full object-cover" />
             <div className="relative z-20 container mx-auto px-6 h-full flex flex-col justify-center items-center text-center text-white max-w-6xl">
                <div className="flex flex-col items-center gap-3 md:gap-4 max-w-2xl">
                    <span className="inline-block px-3 py-1 bg-black/40 backdrop-blur-md rounded-full text-[10px] md:text-xs font-bold uppercase tracking-wider w-fit border border-white/20 shadow-sm">Destaque</span>
                    <h1 className="text-3xl md:text-4xl lg:text-5xl font-extrabold leading-tight text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{slide.title}</h1>
                    <p className="text-sm md:text-lg lg:text-xl text-white font-medium drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)] max-w-lg">{slide.subtitle}</p>
                    <div className="mt-2 md:mt-4"><button tabIndex={index === activeSlide ? 0 : -1} onClick={() => handleBannerClick(slide)} className="bg-white text-gray-900 hover:bg-gray-100 px-5 py-2.5 md:px-6 md:py-3 rounded-full font-bold text-sm md:text-base transition-all transform hover:scale-105 shadow-xl flex items-center gap-2 border border-gray-100">{slide.cta} <ArrowRight size={18} /></button></div>
                </div>
             </div>
             </>}
          </div>
        ))}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex gap-2">
            {slides.map((slide, i) => (
                <button
                    key={slide.id}
                    aria-label={`Mostrar banner: ${slide.title}`}
                    aria-current={activeSlide === i ? 'true' : undefined}
                    onClick={() => setCurrentSlide(i)}
                    className={`w-2 h-2 rounded-full transition-all ${activeSlide === i ? 'bg-white w-6' : 'bg-white/40'}`}
                />
            ))}
        </div>
      </section>

      {/* MARQUEE CAROUSEL (CATEGORIAS) */}
      <section className="py-8 bg-gray-50 dark:bg-[#020617] border-b border-gray-100 dark:border-slate-800 select-none overflow-hidden group transition-colors duration-300">
          <div 
            className="flex gap-4 md:gap-8 md:animate-marquee md:group-hover:[animation-play-state:paused] overflow-x-auto md:overflow-visible snap-x snap-mandatory no-scrollbar px-4 md:px-0"
            style={{ willChange: 'transform' }}
          >
              {categoryVisuals.map((cat, idx) => (
                  <div key={idx} onClick={() => handleCategoryClick(cat.name)} className="flex flex-col items-center gap-3 min-w-[100px] md:min-w-[140px] group/item flex-shrink-0 cursor-pointer transition-transform active:scale-95 snap-center">
                      <div className={`w-20 h-20 md:w-32 md:h-32 rounded-full p-1 border-4 transition-all duration-300 overflow-hidden relative shadow-md bg-white dark:bg-[#0f172a] ${selectedCategory === cat.name ? 'border-primary ring-4 ring-primary/20 scale-105 shadow-xl z-10' : 'border-white dark:border-slate-700 md:group-hover/item:border-primary md:group-hover/item:shadow-lg md:group-hover/item:scale-105'}`}>
                          <img src={cat.image} alt={cat.name} draggable={false} className="w-full h-full object-cover rounded-full transition-transform duration-700 md:group-hover/item:scale-110 bg-gray-50 dark:bg-slate-800 select-none" />
                      </div>
                      <span className={`text-xs md:text-base font-bold transition-colors text-center leading-tight px-1 whitespace-nowrap ${selectedCategory === cat.name ? 'text-primary' : 'text-gray-600 dark:text-slate-300 md:group-hover/item:text-primary'}`}>{cat.name}</span>
                  </div>
              ))}
          </div>
      </section>

      {/* DESTAQUES (QUALIDADE, ENVIO, SEGURANÇA) */}
      <section className="py-4 bg-gray-50 dark:bg-[#020617] border-b border-gray-200/50 dark:border-slate-800 transition-colors duration-300">
          <div className="container mx-auto px-2 md:px-4 max-w-4xl">
              <div className="grid grid-cols-3 gap-2 md:gap-6">
                  <div className="flex flex-col md:flex-row items-center justify-center gap-1.5 md:gap-3 p-2 md:p-3 rounded-2xl transition-all duration-300 md:hover:bg-white dark:md:hover:bg-[#0f172a] md:hover:shadow-lg cursor-default group">
                      <div className="bg-blue-100 dark:bg-blue-900/30 p-1.5 md:p-2.5 rounded-full text-primary shrink-0 md:group-hover:scale-110 transition-transform"><StarIcon fill="currentColor" size={14} className="md:w-5 md:h-5" /></div>
                      <div><h3 className="font-bold text-gray-900 dark:text-white text-[10px] md:text-sm leading-tight">Qualidade</h3><p className="text-[9px] md:text-xs text-gray-500 dark:text-slate-400 hidden sm:block md:block">Garantida</p></div>
                  </div>
                  <div className="flex flex-col md:flex-row items-center justify-center gap-1.5 md:gap-3 p-2 md:p-3 rounded-2xl transition-all duration-300 md:hover:bg-white dark:md:hover:bg-[#0f172a] md:hover:shadow-lg cursor-default group">
                      <div className="bg-green-100 dark:bg-green-900/30 p-1.5 md:p-2.5 rounded-full text-green-600 dark:text-green-400 shrink-0 md:group-hover:scale-110 transition-transform"><Truck size={14} className="md:w-5 md:h-5" /></div>
                      <div><h3 className="font-bold text-gray-900 dark:text-white text-[10px] md:text-sm leading-tight">Envio Grátis</h3><p className="text-[9px] md:text-xs text-gray-500 dark:text-slate-400 block">clientes a partir de 65€</p></div>
                  </div>
                  <div className="flex flex-col md:flex-row items-center justify-center gap-1.5 md:gap-3 p-2 md:p-3 rounded-2xl transition-all duration-300 md:hover:bg-white dark:md:hover:bg-[#0f172a] md:hover:shadow-lg cursor-default group">
                      <div className="bg-purple-100 dark:bg-purple-900/30 p-1.5 md:p-2.5 rounded-full text-purple-600 dark:text-purple-400 shrink-0 md:group-hover:scale-110 transition-transform"><ShieldCheck size={14} className="md:w-5 md:h-5" /></div>
                      <div><h3 className="font-bold text-gray-900 dark:text-white text-[10px] md:text-sm leading-tight">Segurança</h3><p className="text-[9px] md:text-xs text-gray-500 dark:text-slate-400 hidden sm:block md:block">100% Seguro</p></div>
                  </div>
              </div>
          </div>
      </section>

      <ProductList 
        products={products} 
        onAddToCart={onAddToCart} 
        getStock={getStock} 
        wishlist={wishlist} 
        onToggleWishlist={onToggleWishlist} 
        searchTerm={searchTerm} 
        selectedCategory={selectedCategory} 
        onCategoryChange={onCategoryChange} 
        processingProductIds={processingProductIds} 
        compareList={compareList}
        onToggleCompare={onToggleCompare}
        onOpenComparator={onOpenComparator}
        isAdmin={isAdmin}
      />

      {/* TESTIMONIALS SECTION */}
      {reviews.length > 0 && (() => {
          const uniqueReviews: Review[] = [];
          const seenUsers = new Set<string>();
          for (const r of reviews) {
              if (r.rating >= 4 && !seenUsers.has(r.userName)) {
                  uniqueReviews.push(r);
                  seenUsers.add(r.userName);
              }
          }
          if (uniqueReviews.length === 0) return null;

          let displayReviews = uniqueReviews;
          if (uniqueReviews.length > 3) {
              const intervalIndex = Math.floor(Date.now() / (1000 * 60 * 60 * 24)); // Alterna a cada 24 horas
              displayReviews = [];
              for (let i = 0; i < 3; i++) {
                  displayReviews.push(uniqueReviews[(intervalIndex + i) % uniqueReviews.length]);
              }
          }
          
          const formatDisplayName = (name: string) => {
              const parts = name.trim().split(' ');
              if (parts.length >= 2) return `${parts[0]} ${parts[parts.length - 1].charAt(0)}.`;
              return name;
          };

          return (
          <section className="py-12 bg-white dark:bg-[#020617] transition-colors duration-300">
              <div className="container mx-auto px-4">
                  <div className="text-center mb-10">
                      <h2 className="text-2xl md:text-3xl font-extrabold text-gray-900 dark:text-white mb-2">O que dizem os nossos clientes</h2>
                      <p className="text-gray-500 dark:text-slate-400 max-w-lg mx-auto text-sm md:text-base">A satisfação de quem já comprou connosco é o nosso maior orgulho.</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl mx-auto">
                      {displayReviews.map((review, i) => {
                          const productName = products.find(p => p.id === review.productId)?.name || 'Produto All-Shop';
                          return (
                          <div key={i} className="bg-gray-50 dark:bg-slate-800/50 p-6 rounded-2xl border border-gray-100 dark:border-slate-800 transition-all hover:shadow-xl hover:-translate-y-1">
                              <div className="flex text-yellow-400 mb-4">
                                  {[...Array(review.rating)].map((_, idx) => <StarIcon key={idx} size={16} fill="currentColor" />)}
                              </div>
                              <p className="text-gray-700 dark:text-slate-300 italic mb-4 text-sm md:text-base">"{review.comment}"</p>
                              <div className="flex flex-col">
                                  <span className="font-bold text-gray-900 dark:text-white">{formatDisplayName(review.userName)}</span>
                                  <span className="text-xs text-primary font-medium">{productName}</span>
                              </div>
                          </div>
                          );
                      })}
                  </div>
              </div>
          </section>
          );
      })()}

      <StoreReviews />

      {/* NEWSLETTER SECTION */}
      <section className="bg-secondary dark:bg-gray-900 text-white py-8 relative overflow-hidden mt-8 border-t border-transparent dark:border-gray-800 transition-colors duration-300">
          <div className="container mx-auto px-4 text-center relative z-10">
              <div className="inline-flex items-center justify-center p-2 bg-white/10 rounded-full mb-3"><Mail className="text-primary" size={18} /></div>
              <h2 className="text-xl font-bold mb-2 text-white">Fique a par das novidades</h2>
              <p className="text-gray-300 mb-4 max-w-xl mx-auto text-xs md:text-sm">Inscreva-se para receber ofertas exclusivas e cupões de desconto.</p>
              
              <div className="max-w-md mx-auto">
                {subStatus === 'success' ? (
                  <div className="bg-green-500/20 border border-green-500/50 rounded-xl p-3 flex flex-col items-center animate-fade-in-up">
                      <CheckCircle className="text-green-400 mb-1" size={20} />
                      <h3 className="text-base font-bold text-white mb-0.5">Inscrição Confirmada!</h3>
                      <p className="text-green-200 text-xs">Obrigado.</p>
                  </div>
                ) : (
                  <>
                    <form className="flex flex-col sm:flex-row gap-2" onSubmit={handleSubscribe}>
                        <input 
                          type="email" 
                          required 
                          value={email} 
                          onChange={(e) => setEmail(e.target.value)} 
                          placeholder="O seu email" 
                          className="flex-1 px-4 py-2.5 rounded-lg bg-white/10 border border-white/20 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary transition-all backdrop-blur-sm text-sm" 
                          disabled={subStatus === 'loading'} 
                        />
                        <button 
                          type="submit" 
                          disabled={subStatus === 'loading'} 
                          className="bg-primary hover:bg-blue-600 px-6 py-2.5 rounded-lg font-bold transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-70 text-sm"
                        >
                            {subStatus === 'loading' ? <Loader2 className="animate-spin" size={16} /> : 'Assinar'}
                        </button>
                    </form>
                    {subStatus === 'error' && (
                        <p className="text-red-400 text-xs mt-2 animate-fade-in flex items-center justify-center gap-1">
                            <AlertTriangle size={12} /> Ocorreu um erro. Tente novamente.
                        </p>
                    )}
                  </>
                )}
              </div>
          </div>
      </section>
    </>
  );
};

export default Home;

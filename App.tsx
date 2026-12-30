import { InitialStoreContent } from './src/components/InitialStoreContent';
import { LoadingNotice } from './src/components/LoadingNotice';
import { DeferredImage } from './src/components/DeferredImage';
import { storeImage, storeImageSet } from './src/domain/storeImages';

import React, { useState, useMemo, useEffect, useRef, Suspense, lazy, Component, ErrorInfo, ReactNode } from 'react';

class ErrorBoundary extends Component<{children: ReactNode}, {hasError: boolean, error: Error | null, errorInfo: ErrorInfo | null}> {
  constructor(props: {children: ReactNode}) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
    this.setState({ errorInfo });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '20px', background: '#fee', color: '#900', fontFamily: 'monospace' }}>
          <h2>Something went wrong.</h2>
          <details style={{ whiteSpace: 'pre-wrap' }}>
            {this.state.error && this.state.error.toString()}
            <br />
            {this.state.errorInfo?.componentStack}
          </details>
        </div>
      );
    }
    return this.props.children;
  }
}

import { Smartphone, Landmark, Banknote, Search, Loader2, Sun, Moon, Bell, X } from 'lucide-react';

import Header from './components/Header';
const CartDrawer = lazy(() => import('./components/CartDrawer'));
import MobileMenu from './components/MobileMenu'; 
import AIChat from './components/AIChat';
import Home from './components/Home';
import ProductList from './components/ProductList';
import { activeCatalogPages, catalogPage, catalogProducts } from './src/domain/catalogSeo';
import ProductDetails from './components/ProductDetails';
import About from './components/About';
import Contact from './components/Contact';
import Terms from './components/Terms';
import Privacy from './components/Privacy';
import FAQ from './components/FAQ';
import Returns from './components/Returns';
const OrderTracker = lazy(() => import('./components/OrderTracker'));
const LoginModal = lazy(() => import('./components/LoginModal'));
const ResetPasswordModal = lazy(() => import('./components/ResetPasswordModal'));
const ClientArea = lazy(() => import('./components/ClientArea'));
import InstallPrompt from './components/InstallPrompt';
import NativeUpdatePrompt from './components/NativeUpdatePrompt';
const ProductComparator = lazy(() => import('./components/ProductComparator'));
import { ADMIN_EMAILS, STORE_NAME, LOYALTY_TIERS, LOGO_URL, LOGO_DARK_URL, INITIAL_PRODUCTS } from './constants';
import { Product, CartItem, User, Order, Review, ProductVariant, UserTier, PointHistory, OrderItem } from './types';
import {   auth, db, subscribeForegroundPush, showForegroundPush, requestPushPermission, disconnectPushDevice, modularDb } from './services/firebaseConfig';
import { doc, getDoc, setDoc, updateDoc, collection, getDocs, onSnapshot } from 'firebase/firestore';

import { useStock } from './hooks/useStock'; 
import { usePublicProducts } from './hooks/usePublicProducts';
const loadSupabaseSync = () => import('./services/supabaseSync').then(module => module.supabaseSync);
const LoyaltyPage = lazy(() => import('./components/LoyaltyPage'));
import { trackVisit } from './services/analyticsService';
import { reserveStock, refreshExpiredCartStock, finalizeOrder, saveOrderDraft, syncCurrentUser, loyaltyProfileRequest } from './services/api';
import { CART_STORAGE_KEY, restoreCart, isCartReservationExpired } from './src/domain/cartReservation';
import { readStoreRoute, normalizedStoreUrl, productPath, STORE_ORIGIN, storeNavigationPath } from './src/domain/storeRoutes';
import { HOME_TITLE, HOME_DESCRIPTION, SHARE_IMAGE, productMetadata, findSeoVariant } from './src/domain/productSeo';
import { isNativeAllShopApp } from './src/native/nativeRuntime';
import { effectiveProductAvailability } from './src/domain/productAvailability';

const App: React.FC = () => {

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [cartWasOpened, setCartWasOpened] = useState(false);
  useEffect(() => { if (isCartOpen) setCartWasOpened(true); }, [isCartOpen]);
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try { return restoreCart(localStorage.getItem(CART_STORAGE_KEY)); } catch { return []; }
  });
  useEffect(() => {
    try { localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems)); } catch { /* Storage may be unavailable in private browsing. */ }
  }, [cartItems]);
  useEffect(() => {
    const updateCart = (event: StorageEvent) => {
      if (event.key === CART_STORAGE_KEY) setCartItems(restoreCart(event.newValue));
    };
    window.addEventListener('storage', updateCart);
    return () => window.removeEventListener('storage', updateCart);
  }, []);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAIChatOpen, setIsAIChatOpen] = useState(false); 
  
  // Comparator State
  const [compareList, setCompareList] = useState<number[]>([]);
  const [isComparatorOpen, setIsComparatorOpen] = useState(false);

  // Notification Foreground State
  const [incomingNotification, setIncomingNotification] = useState<any>(null);

  // The head bootstrap has already chosen the theme before React renders.
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const initial = document.documentElement.dataset.storeTheme;
    if (initial) return initial === 'dark';
    let saved: string | null = null;
    try { saved = localStorage.getItem('theme'); } catch { /* Storage is optional. */ }
    return saved === 'dark' || (saved !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    document.documentElement.dataset.storeTheme = isDarkMode ? 'dark' : 'light';
    try { localStorage.setItem('theme', isDarkMode ? 'dark' : 'light'); } catch { /* Keep theme working without storage. */ }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDarkMode ? '#111827' : '#f97316');
  }, [isDarkMode]);

  useEffect(() => {
    // Referral Tracking (URL contains ?ref=uid)
    try {
        const params = new URLSearchParams(window.location.search);
        let ref = params.get('ref');
        if (!ref && window.location.hash.includes('?')) {
            const hashParams = new URLSearchParams(window.location.hash.split('?')[1]);
            ref = hashParams.get('ref');
        }
        if (ref) {
            localStorage.setItem('allshop_referrer', ref);
            console.log("Referrer saved:", ref);
        }
    } catch(e) {}
    
    // Lucky Wheel Logic
    /* 
    const hasSpun = localStorage.getItem('lucky_wheel_spun');
    if (!hasSpun) {
        // Disabled lucky wheel
    }
    */
  }, []);

  const toggleTheme = () => setIsDarkMode(!isDarkMode);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [wishlist, setWishlist] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem('wishlist');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [resetCode, setResetCode] = useState<string | null>(null); 
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersError, setOrdersError] = useState('');
  const [reviews, setReviews] = useState<Review[]>([]);
  const [route, setRoute] = useState(readStoreRoute(window.location));
  const [processingProductIds, setProcessingProductIds] = useState<number[]>([]); // Loading local por produto
  
  const isAdmin = useMemo(() => {
    if (!user || !user.email) return false;
    const userEmail = user.email.trim().toLowerCase();
    return ADMIN_EMAILS.some(adminEmail => adminEmail.trim().toLowerCase() === userEmail);
  }, [user]);

  useEffect(() => {
    if (authLoading || isAdmin) return;
    return trackVisit();
  }, [authLoading, isAdmin]);

  // --- LÓGICA DE STOCK ---
  const { loading: stockLoading } = useStock(isAdmin);
  const { products: dbProducts, loading: productsLoading, error: productsError } = usePublicProducts();
  const catalogProductIdsKey = dbProducts.map(product => product.id).sort().join(',');

  const sessionId = useMemo(() => {
    let id = sessionStorage.getItem('session_id');
    if (!id) {
        id = 'sess_' + Math.random().toString(36).substring(2, 15);
        sessionStorage.setItem('session_id', id);
    }
    return id;
  }, []);

  const getStockForProduct = (productId: number, variantName?: string): number => {
    const product = dbProducts.find(p => p.id === productId);
    if (!product) return 0;

    // O servidor já publica o stock disponível depois de subtrair reservas ativas.
    // O browser não lê nem calcula reservas de outros clientes.
    if (variantName && Array.isArray(product.variants)) {
      const variant = product.variants.find(v => v.name === variantName);
      return Math.max(0, Number(variant?.stock ?? 0));
    }
    if (!variantName && Array.isArray(product.variants) && product.variants.length > 0) {
      // O total do produto é publicado pelo servidor a partir dos lotes físicos.
      // Não somamos variantes aqui porque um lote antigo sem variante pode servir
      // de fallback e aparecer em mais do que uma opção.
      return Number.isFinite(Number(product.stock))
        ? Math.max(0, Number(product.stock))
        : Math.max(0, product.variants.reduce((sum, variant) => sum + Math.max(0, Number(variant.stock || 0)), 0));
    }
    return Math.max(0, Number(product.stock || 0));
  };

  // Garantir que guestToken existe localmente desde o primeiro instante para reservas
  useEffect(() => {
    let gt = localStorage.getItem('guestToken');
    if (!gt) {
        gt = 'guest_' + Math.random().toString(36).substring(2, 15) + '_' + Date.now();
        localStorage.setItem('guestToken', gt);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const oobCode = params.get('oobCode');
    if (mode === 'resetPassword' && oobCode) setResetCode(oobCode);
  }, []);



  // Register this installation on every signed-in surface, not only the profile.
  useEffect(() => {
    if (!user?.uid || !user.notificationsEnabled) return;
    const refresh = () => { if (document.visibilityState === 'visible') void requestPushPermission({ prompt: false }).catch(() => {}); };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('allshop:native-resume', refresh);
    return () => { window.removeEventListener('focus', refresh); window.removeEventListener('allshop:native-resume', refresh); };
  }, [user?.uid, user?.notificationsEnabled]);

  useEffect(() => subscribeForegroundPush((payload) => {
    setIncomingNotification({ title: payload.notification?.title || 'All-Shop', body: payload.notification?.body || '', image: payload.notification?.image || LOGO_URL });
    void showForegroundPush(payload).catch(() => {});
    setTimeout(() => setIncomingNotification(null), 8000);
  }), []);

  useEffect(() => {
    const loadReviews = async () => {
        try {
            const snapshot = await getDocs(collection(modularDb, 'reviews'));
            const loadedReviews: Review[] = [];
            snapshot.forEach(doc => { loadedReviews.push({ ...doc.data(), id: doc.id } as Review); });
            loadedReviews.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
            setReviews(loadedReviews);
        } catch (error) { 
            console.debug("Reviews access restricted."); 
        }
    };
    loadReviews();

    const handleHashChange = () => {
      if (!isNativeAllShopApp) {
        const target = normalizedStoreUrl(window.location);
        if (target) window.history.replaceState(window.history.state, '', target);
      }
      setRoute(readStoreRoute(window.location));
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('popstate', handleHashChange);
    
    let userUnsubscribe = () => {};
    let ordersUnsubscribe = () => {};

    let authTimeout: NodeJS.Timeout;
    authTimeout = setTimeout(() => {
        if (authLoading) {
            console.warn("Timeout na autenticação Firebase.");
            setUser(null);
            setAuthLoading(false);
        }
    }, 5000);

    const authUnsubscribe = auth.onAuthStateChanged(async (firebaseUser) => {
        clearTimeout(authTimeout);
        userUnsubscribe();
        ordersUnsubscribe();
        setOrders([]);
        setOrdersError('');

        if (firebaseUser && firebaseUser.email) {
            setAuthLoading(true);
            try {
                const userDocRef = doc(modularDb, "users", firebaseUser.uid);
                const userDoc = await getDoc(userDocRef);
                if (!userDoc.exists()) {
                    const basicUser: User = { uid: firebaseUser.uid, name: firebaseUser.displayName || 'Cliente', email: firebaseUser.email, addresses: [], wishlist: [], totalSpent: 0, tier: 'Bronze', loyaltyPoints: 0, pointsHistory: [] };
                    await setDoc(userDocRef, {uid:basicUser.uid,name:basicUser.name,email:basicUser.email}, {merge:true});
                }

                // Encomendas, adoção de pedidos de convidado e pontos são sincronizados
                // no servidor. O browser deixa de escrever diretamente em orders.
                const refreshOrders = async () => {
                    try {
                        const response = await syncCurrentUser();
                        const safeOrders = Array.isArray(response?.orders) ? response.orders as Order[] : [];
                        setOrders(safeOrders);
                        setOrdersError('');
                    } catch (e) {
                        console.error('Não foi possível sincronizar encomendas da conta:', e);
                        setOrdersError('Não foi possível atualizar os seus pedidos. Isto não significa que não existam encomendas. Tente novamente.');
                    }
                };
                await refreshOrders();

                const ordersRefreshInterval = window.setInterval(() => {
                    refreshOrders();
                }, 60_000);
                const refreshAfterOrderChange = () => { void refreshOrders(); };
                window.addEventListener('allshop:orders-changed', refreshAfterOrderChange);
                const refreshVisibleOrders = () => { if (document.visibilityState === 'visible') void refreshOrders(); };
                window.addEventListener('focus', refreshVisibleOrders);
                document.addEventListener('visibilitychange', refreshVisibleOrders);
                ordersUnsubscribe = () => {
                    window.clearInterval(ordersRefreshInterval);
                    window.removeEventListener('allshop:orders-changed', refreshAfterOrderChange);
                    window.removeEventListener('focus', refreshVisibleOrders);
                    document.removeEventListener('visibilitychange', refreshVisibleOrders);
                };

                userUnsubscribe = onSnapshot(userDocRef, (docSnap) => {
                    if (docSnap.exists()) {
                        const userData = docSnap.data() as User;
                        setUser(userData);
                        if (userData.wishlist) {
                            setWishlist(userData.wishlist);
                            localStorage.setItem('wishlist', JSON.stringify(userData.wishlist));
                        }
                    }
                }, (error) => {
                    console.error("Erro ao escutar dados do utilizador:", error);
                });
                

            } catch (error) {
                console.error("Erro crítico durante a autenticação/sincronização do utilizador:", error);
                const fallbackUser: User = { uid: firebaseUser.uid, name: firebaseUser.displayName || 'Cliente', email: firebaseUser.email, addresses: [], wishlist: [] };
                setUser(fallbackUser);
            } finally {
                setAuthLoading(false);
            }
        } else {
            setUser(null);
            setOrders([]);
            setAuthLoading(false);
        }
    });

    return () => {
        authUnsubscribe();
        userUnsubscribe();
        ordersUnsubscribe();
        window.removeEventListener('hashchange', handleHashChange);
        window.removeEventListener('popstate', handleHashChange);
    };
  }, [sessionId]);

  const toggleWishlist = async (productId: number) => {
    let newWishlist = wishlist.includes(productId) ? wishlist.filter(id => id !== productId) : [...wishlist, productId];
    setWishlist(newWishlist);
    localStorage.setItem('wishlist', JSON.stringify(newWishlist));
    if (user?.uid) {
        try { 
            await updateDoc(doc(modularDb, "users", user.uid), { wishlist: newWishlist }); 
            void loadSupabaseSync().then(sync => sync.saveUser({ ...user, wishlist: newWishlist }));
        }
        catch (error) { console.debug("Wishlist update restricted."); }
    }
  };

  const toggleCompare = (productId: number) => {
      setCompareList(prev => {
          if (prev.includes(productId)) return prev.filter(id => id !== productId);
          if (prev.length >= 3) {
              alert("Pode comparar no máximo 3 produtos.");
              return prev;
          }
          return [...prev, productId];
      });
  };

  const updateReservationInFirebase = async (productId: number, variantName: string | undefined | null, newQuantity: number): Promise<{ expiresAt: number | null } | null> => {
      try {
          const response = await reserveStock(
              productId.toString(),
              variantName,
              newQuantity,
              localStorage.getItem('guestToken') || undefined,
          );
          return response?.success === true ? { expiresAt: response.expiresAt } : null;
      } catch (error: any) {
          console.error('Erro na reserva de stock:', error);
          alert(error?.message || 'Não foi possível reservar o stock. Atualize a página e tente novamente.');
          return null;
      }
  };

  // Fallback on arrival/return. Unlike quantity=0, this never cancels an active
  // reservation belonging to the visitor. The server scheduler also runs closed-tab.
  useEffect(() => {
    const ids = catalogProductIdsKey.split(',').map(Number).filter(id => id > 0);
    if (!ids.length) return;
    let lastRefresh = 0;
    const refresh = () => {
      if (document.visibilityState === 'hidden' || Date.now() - lastRefresh < 60_000) return;
      lastRefresh = Date.now();
      void refreshExpiredCartStock(ids).catch(() => { lastRefresh = 0; });
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [catalogProductIdsKey]);

  const addToCart = async (product: Product, variant?: ProductVariant) => {
    if (processingProductIds.includes(product.id)) return;
    setProcessingProductIds(prev => [...prev, product.id]);
    
    try {
        const cartItemId = variant?.name ? `${product.id}-${variant.name}` : `${product.id}`;
        const existingItem = cartItems.find(item => item.cartItemId === cartItemId);
        if (product.isFreebie && existingItem) {
             alert("Esta oferta já está no carrinho.");
             setProcessingProductIds(prev => prev.filter(id => id !== product.id));
             return;
        }
        const newQty = existingItem ? existingItem.quantity + 1 : 1;

        if (product.maxQuantityPerOrder && newQty > product.maxQuantityPerOrder) {
            alert(`Pode adicionar no máximo ${product.maxQuantityPerOrder} unidade(s) deste produto por encomenda.`);
            setProcessingProductIds(prev => prev.filter(id => id !== product.id));
            return;
        }

        const availableStock = getStockForProduct(product.id, variant?.name);
        const availability = effectiveProductAvailability(product, availableStock);
        if (availability !== 'AVAILABLE') {
            alert(availability === 'COMING_SOON' ? 'Este produto estará disponível em breve.' : 'Produto esgotado.');
            setProcessingProductIds(prev => prev.filter(id => id !== product.id));
            return;
        }

        const success = await updateReservationInFirebase(product.id, variant?.name, newQty);
        if (!success) return;

        const reservedUntil = new Date(success.expiresAt!).toISOString();

        // Check if promo ended
        const promoEnded = product.promoEndsAt ? new Date(product.promoEndsAt) <= new Date() : false;
        let finalPrice = variant?.price ?? product.price;
        
        // Se for um produto de oferta, o preço é zero
        if (product.isFreebie) {
            finalPrice = 0;
        }

        // If promo ended and no variant selected (or variant price logic is handled elsewhere), revert to original
        if (promoEnded && !variant && product.originalPrice) {
            finalPrice = product.originalPrice;
        }

        setCartItems(prev => {
          const existing = prev.find(item => item.cartItemId === cartItemId);
          if (existing) {
            return prev.map(item => {
                if (item.cartItemId === cartItemId) {
                    return { ...item, quantity: newQty, reservedUntil, price: finalPrice };
                }
                return item;
            });
          }
          return [...prev, { ...product, price: finalPrice, maxQuantityPerOrder: product.maxQuantityPerOrder, image: variant?.image || product.image, selectedVariant: variant?.name, cartItemId, quantity: 1, reservedUntil }];
        });
        setIsCartOpen(true);
    } catch (err) {
        console.error("Erro inesperado no carrinho:", err);
    } finally {
        setProcessingProductIds(prev => prev.filter(id => id !== product.id));
    }
  };

  const removeFromCart = async (cartItemId: string) => {
    const item = cartItems.find(i => i.cartItemId === cartItemId);
    setCartItems(prev => prev.filter(i => i.cartItemId !== cartItemId));
    if (item) {
        updateReservationInFirebase(item.id, item.selectedVariant, 0);
    }
  };

  const updateQuantity = async (cartItemId: string, delta: number) => {
    const itemToUpdate = cartItems.find(i => i.cartItemId === cartItemId);
    if (!itemToUpdate) return;
    if (isCartReservationExpired(itemToUpdate)) return;
    const newQty = itemToUpdate.quantity + delta;

    if (itemToUpdate.maxQuantityPerOrder && newQty > itemToUpdate.maxQuantityPerOrder) {
        alert(`Pode adicionar no máximo ${itemToUpdate.maxQuantityPerOrder} unidade(s) deste produto por encomenda.`);
        return;
    }

    if (delta > 0) {
        const availableStock = getStockForProduct(itemToUpdate.id, itemToUpdate.selectedVariant);
        if (availableStock < delta) {
            if (availableStock <= 0) {
                alert("Produto esgotado. Já não temos mais unidades disponíveis em stock.");
            } else {
                alert(`Desculpe, só temos mais ${availableStock} unidade(s) disponíveis em stock.`);
            }
            return;
        }
    }

    if (newQty < itemToUpdate.quantity) {
        const result = await updateReservationInFirebase(itemToUpdate.id, itemToUpdate.selectedVariant, newQty);
        if (!result) return;
        setCartItems(prev => {
            if (newQty < 1) return prev.filter(i => i.cartItemId !== cartItemId);
            return prev.map(item => item.cartItemId === cartItemId ? { ...item, quantity: newQty, reservedUntil: new Date(result.expiresAt!).toISOString() } : item);
        });
        return;
    }
    
    // Prevent increasing quantity for free items
    if (itemToUpdate.price === 0) {
        alert("A oferta é de apenas 1 unidade.");
        return;
    }

    const success = await updateReservationInFirebase(itemToUpdate.id, itemToUpdate.selectedVariant, newQty);
    if (!success) return;

    setCartItems(prev =>
        prev.map(item =>
          item.cartItemId === cartItemId
            ? { ...item, quantity: newQty, reservedUntil: new Date(success.expiresAt!).toISOString() }
            : item
        )
    );
  };

  const renewCartReservation = async (cartItemId: string) => {
    const item = cartItems.find(candidate => candidate.cartItemId === cartItemId);
    if (!item) return;
    const result = await reserveStock(String(item.id), item.selectedVariant, item.quantity, localStorage.getItem('guestToken') || undefined);
    if (!result?.success || !result?.expiresAt) throw new Error('Não foi possível renovar a reserva. Tente novamente.');
    const product = dbProducts.find(candidate => candidate.id === item.id);
    const variant = product?.variants?.find(candidate => candidate.name === item.selectedVariant);
    const currentPrice = product?.isFreebie ? 0 : variant?.price ?? (product?.promoEndsAt && new Date(product.promoEndsAt).getTime() <= Date.now() && product.originalPrice ? product.originalPrice : product?.price) ?? item.price;
    setCartItems(current => current.map(candidate => candidate.cartItemId === cartItemId ? {
      ...candidate, reservedUntil: new Date(result.expiresAt!).toISOString(), price: currentPrice,
    } : candidate));
  };

  const handleUpdateUser = async (updatedData: Partial<User>) => {
    if (!user?.uid) return;
    const editable = new Set(['name','phone','nif','addresses','wishlist','photoURL','birthday','notificationsEnabled','notificationPreferences','deviceTokens','fcmToken']);
    const cleanData = Object.fromEntries(Object.entries(updatedData).filter(([key,value]) => editable.has(key) && value !== undefined));
    if (Object.keys(cleanData).length) {
      try { await updateDoc(doc(modularDb, 'users', user.uid), cleanData);
      const saved = await getDoc(doc(modularDb,'users',user.uid));
      if(saved.exists())void loadSupabaseSync().then(sync=>sync.saveUser(saved.data() as User)).catch(()=>{}); }
      catch (err) { console.error('Não foi possível guardar o perfil:', err); alert('Não foi possível guardar as alterações. Tenta novamente.'); throw err; }
    }
    // Server-assigned balances arrive via the authenticated profile listener.
    // Never echo them back as browser writes.
  };

  useEffect(() => {
    if (!user?.uid || !user.birthday) return;
    const claim=()=>{void loyaltyProfileRequest('claim_birthday').catch(()=>{});};
    claim();
    const id=window.setInterval(claim,60*60*1000);
    return()=>window.clearInterval(id);
  },[user?.uid,user?.birthday]);

  const handleLogout = async () => {
    try { await disconnectPushDevice(); await auth.signOut(); setUser(null); window.location.hash = '/'; }
    catch (error) { console.error("Logout error", error); alert(error instanceof Error ? error.message : 'Não foi possível terminar sessão. Verifique a ligação e tente novamente.'); }
  };

  const handleCheckout = async (newOrder: Order, isAutoSave: boolean = false): Promise<boolean | Order> => {
      if (authLoading) return false;
      try {
          const cleanOrder = JSON.parse(JSON.stringify({
              ...newOrder,
              id: String(newOrder.id || '').trim().replace(/^#+/, ''),
          }));

          if (isAutoSave) {
              const response = await saveOrderDraft(cleanOrder, cleanOrder.guestToken || localStorage.getItem('guestToken') || undefined);
              const savedDraft = (response?.order || cleanOrder) as Order;
              setOrders(prev => {
                  const exists = prev.some(order => order.id === savedDraft.id);
                  return exists ? prev.map(order => order.id === savedDraft.id ? savedDraft : order) : [savedDraft, ...prev];
              });

              // Keep only the original 15-minute hold while the message is sent.
              // The timer/scheduler releases it if the customer never confirms.
              return true;
          }

          const response = await finalizeOrder(cleanOrder, localStorage.getItem('guestToken') || undefined);
          const savedOrder = (response?.order || cleanOrder) as Order;

          setOrders(prev => {
              const exists = prev.some(order => order.id === savedOrder.id);
              return exists ? prev.map(order => order.id === savedOrder.id ? savedOrder : order) : [savedOrder, ...prev];
          });
          setCartItems([]);

          // Os avisos são enviados pelo servidor depois de gravar a encomenda.
          try {
              await (await loadSupabaseSync()).saveOrder(savedOrder);
          } catch (backupError) {
              console.error('Falha no backup após guardar a encomenda:', backupError);
          }
          return savedOrder;
      } catch (error: any) {
          console.error('Erro CRÍTICO no checkout:', error);
          alert(error?.message || 'Não foi possível concluir a encomenda. Tente novamente.');
          return false;
      }
  };

  const handleAddReview = async (newReview: Review) => {
      setReviews(prev => [newReview, ...prev]);
      // Review and its reward were already committed by the server.
  };

  const cartTotal = useMemo(() => cartItems.reduce((acc, item) => acc + (item.price * item.quantity), 0), [cartItems]);
  const cartCount = useMemo(() => cartItems.reduce((acc, item) => acc + item.quantity, 0), [cartItems]);

  const handleSearchChange = (term: string) => {
      setSearchTerm(term);
      if (term.trim()) setSelectedCategory('Todas');
      if (term && route !== '#/') window.location.hash = '/';
      if (term) setTimeout(() => document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' }), 100);
  };

  const handleResetHome = () => {
    setSearchTerm('');
    setSelectedCategory('Todas');
    window.location.hash = '/';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const id = route.match(/^#product\/(\d+)(?:\?|$)/)?.[1];
    const product = id ? dbProducts.find(p => p.id === Number(id) && (!p.isPrivate || isAdmin)) : undefined;
    if ((id || route.startsWith('#catalog/')) && (productsLoading || (productsError && !dbProducts.length))) return;
    const variant = product ? findSeoVariant(product, new URLSearchParams(window.location.search).get('variant')) : undefined;
    const metadata = product && !product.isPrivate ? productMetadata(product, variant) : undefined;
    const collection = route.startsWith('#catalog/') ? catalogPage(route.slice(8)) : undefined;
    const url = metadata?.canonical ?? STORE_ORIGIN + (collection?.path ?? '/');
    const title = metadata?.title ?? (collection ? collection.heading + ' | All-Shop' : route === '#/' ? HOME_TITLE : 'All-Shop');
    const description = metadata?.description ?? collection?.description ?? HOME_DESCRIPTION;
    const image = metadata?.image ?? SHARE_IMAGE;
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', url);
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
    for (const [property, value] of Object.entries({'og:url': url, 'og:title': title, 'og:description': description, 'og:type': metadata ? 'product' : 'website', 'og:image': image, 'og:image:secure_url': image, 'og:image:alt': product?.name ?? 'All-Shop', 'twitter:title': title, 'twitter:description': description, 'twitter:image': image})) {
      const attr = property.startsWith('twitter:') ? 'name' : 'property';
      let meta = document.querySelector('meta[' + attr + '="' + property + '"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute(attr, property);
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', value);
    }
    document.title = title;
    // The client component owns its live JSON-LD once mounted.
    document.getElementById('server-product-schema')?.remove();
    document.getElementById('server-category-schema')?.remove();
    const robots = document.querySelector('meta[name="robots"]');
    if (collection && !catalogProducts(dbProducts,collection).length) {
      const tag = robots ?? document.createElement('meta');
      tag.setAttribute('name','robots'); tag.setAttribute('content','noindex,follow');
      if (!robots) document.head.appendChild(tag);
    } else if (robots?.getAttribute('content') === 'noindex,follow') robots.remove();
  }, [route, dbProducts, productsLoading, productsError, isAdmin]);

  // Preserve crawlable canonical anchors, but don't reload the app when
  // a customer follows a regular same-tab catalog link.
  const handleStoreLink = (event: React.MouseEvent<HTMLDivElement>) => {
    if (isNativeAllShopApp || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target instanceof Element) ? event.target.closest('a[href]') : null;
    if (!(link instanceof HTMLAnchorElement) || link.hasAttribute('download') ||
        (link.target && link.target !== '_self')) return;
    const path = storeNavigationPath(link.href, window.location.origin);
    if (!path) return;
    // While an initial direct product is still waiting for its catalog, allow
    // a category/product link to obtain the server-rendered destination.
    if (path !== '/' && !dbProducts.length && (productsLoading || productsError)) return;
    event.preventDefault();
    if (path === '/') {
      setSearchTerm('');
      setSelectedCategory('Todas');
    }
    if (path !== window.location.pathname + window.location.search + window.location.hash) {
      window.history.pushState(null, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  };

  const renderContent = () => {
    // A administração moderna vive num bundle isolado. Assim, os estilos e a
    // lógica da dashboard nunca interferem com a loja ou a área de cliente 2.0.
    if (route === '#dashboard') {
        // O Vercel encaminha /admin para a página isolada. Em desenvolvimento,
        // o ficheiro HTML é aberto diretamente porque não existem rewrites.
        window.location.replace(import.meta.env.DEV ? '/admin.html' : '/admin');
        return <div className="flex min-h-[50vh] items-center justify-center"><Loader2 size={42} className="animate-spin text-primary" /></div>;
    }
    
    if (route.startsWith('#account')) {
      if (authLoading) return <LoadingNotice pending message="Estamos a verificar a sua sessão…" />;
      if (!user) { setTimeout(() => { window.location.hash = '/'; setIsLoginOpen(true); }, 0); return null; }
      return <>{ordersError && <div role="alert" className="mx-auto max-w-6xl rounded-xl bg-amber-50 p-4 text-amber-900">{ordersError} <button type="button" className="font-bold underline" onClick={() => window.dispatchEvent(new Event('allshop:orders-changed'))}>Voltar a tentar</button></div>}<ClientArea user={user} orders={orders} onLogout={handleLogout} onUpdateUser={handleUpdateUser} wishlist={wishlist} onToggleWishlist={toggleWishlist} onAddToCart={addToCart} publicProducts={dbProducts} onOpenSupportChat={() => setIsAIChatOpen(true)} onCheckout={handleCheckout} /></>;
    }
    if ((route.startsWith('#product/') || route.startsWith('#catalog/')) && (productsLoading || productsError) && !dbProducts.length) {
        return <><InitialStoreContent key={route} route={route} /><LoadingNotice pending={productsLoading} error={productsError} /></>;
    }
    if (route.startsWith('#catalog/')) {
        const page = catalogPage(route.slice(8));
        if (page) {
          const products = catalogProducts(dbProducts,page);
          return <>
            <section className="container mx-auto max-w-6xl px-4 py-8">
              <a href="/" className="text-sm font-semibold text-primary hover:underline">Voltar à loja</a>
              <h1 className="mt-4 text-3xl font-black text-gray-900 dark:text-white">{page.heading}</h1>
              <p className="mt-3 max-w-3xl text-gray-600 dark:text-slate-300">{page.intro}</p>
              <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify({'@context':'https://schema.org','@type':'CollectionPage',name:page.heading,description:page.description,url:STORE_ORIGIN+page.path,mainEntity:{'@type':'ItemList',itemListElement:products.map((p,i)=>({'@type':'ListItem',position:i+1,url:STORE_ORIGIN+productPath(p.id),name:p.name}))}}).replace(/</g,"\\u003c")}} />
              {!products.length && <p className="mt-4">Ainda não existem produtos publicados nesta categoria.</p>}
            </section>
            {products.length > 0 && <ProductList key={page.path} products={products} onAddToCart={addToCart} getStock={getStockForProduct} wishlist={wishlist} onToggleWishlist={toggleWishlist} searchTerm="" selectedCategory="Todas" onCategoryChange={()=>{window.location.hash = '/';}} processingProductIds={processingProductIds} compareList={compareList} onToggleCompare={toggleCompare} onOpenComparator={()=>setIsComparatorOpen(true)} fixedCollection />}
          </>;
        }
    }
    if (route.startsWith('#product/')) {
        const id = Number(route.match(/^#product\/(\d+)(?:\?|$)/)?.[1]);
        const product = dbProducts.find(p => p.id === id && (!p.isPrivate || isAdmin));
        // Passar onUpdateUser para ProductDetails para atualizar pontos de partilha
        if (product) return <ProductDetails product={product} allProducts={dbProducts} onAddToCart={addToCart} reviews={reviews} onAddReview={handleAddReview} currentUser={user} getStock={getStockForProduct} wishlist={wishlist} onToggleWishlist={toggleWishlist} isProcessing={processingProductIds.includes(product.id)} onUpdateUser={handleUpdateUser} orders={orders} />;
    }
    if (route.startsWith('#product/') || route === '#not-found') return <div className="mx-auto max-w-6xl px-6 py-20 text-center"><h1 className="text-2xl font-bold">Produto ou página não encontrado</h1><a href="/" className="text-primary underline">Voltar à loja</a></div>;
    switch (route) {
        case '#about': return <About />;
        case '#contact': return <Contact />;
        case '#terms': return <Terms />;
        case '#privacy': return <Privacy />;
        case '#faq': return <FAQ />;
        case '#returns': return <Returns />;
        case '#tracking': return <OrderTracker />; 
        case '#allpoints': return <LoyaltyPage user={user} onUpdateUser={handleUpdateUser} onOpenLogin={() => setIsLoginOpen(true)} />; // NOVA ROTA
        default: return <Home productsLoading={productsLoading} productsError={productsError} products={dbProducts} reviews={reviews} onAddToCart={addToCart} getStock={getStockForProduct} wishlist={wishlist} onToggleWishlist={toggleWishlist} searchTerm={searchTerm} selectedCategory={selectedCategory} onCategoryChange={category => { setSelectedCategory(category); setSearchTerm(''); }} processingProductIds={processingProductIds} compareList={compareList} onToggleCompare={toggleCompare} onOpenComparator={() => setIsComparatorOpen(true)} isAdmin={isAdmin} />;
    }
  };


  return (
    <div onClick={handleStoreLink} className="flex flex-col min-h-screen font-sans text-gray-900 dark:text-gray-100 bg-gray-50 dark:bg-[#020617]">
      {/* NOTIFICATION TOAST (FOREGROUND) */}
      {incomingNotification && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[90%] max-w-sm bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-blue-100 dark:border-slate-700 animate-slide-in p-4 flex gap-4 cursor-pointer" onClick={() => setIncomingNotification(null)}>
              <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center flex-shrink-0">
                  <Bell className="text-primary dark:text-blue-300" size={24} />
              </div>
              <div className="flex-1">
                  <h4 className="font-bold text-gray-900 dark:text-white text-sm">{incomingNotification.title}</h4>
                  <p className="text-xs text-gray-600 dark:text-gray-300 mt-1 line-clamp-2">{incomingNotification.body}</p>
              </div>
              <button onClick={(e) => { e.stopPropagation(); setIncomingNotification(null); }} className="text-gray-400 hover:text-gray-600">
                  <X size={18} />
              </button>
          </div>
      )}

      <Header 
        cartCount={cartCount} 
        onOpenCart={() => setIsCartOpen(true)} 
        onOpenMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)} 
        user={user} 
        onOpenLogin={() => setIsLoginOpen(true)} 
        onLogout={handleLogout} 
        searchTerm={searchTerm} 
        onSearchChange={handleSearchChange} 
        onResetHome={handleResetHome}
        isDarkMode={isDarkMode}
        onToggleTheme={toggleTheme}
        products={dbProducts}
      />
      
      {/* MENU MOBILE PROFISSIONAL (OVERLAY) */}
      <MobileMenu 
        isOpen={isMobileMenuOpen} 
        onClose={() => setIsMobileMenuOpen(false)}
        user={user}
        onOpenLogin={() => setIsLoginOpen(true)}
        onLogout={handleLogout}
        searchTerm={searchTerm}
        onSearchChange={handleSearchChange}
        onResetHome={handleResetHome}
        isDarkMode={isDarkMode}
        onToggleTheme={toggleTheme}
        products={dbProducts}
      />

      <main className="flex-grow w-full flex flex-col"><Suspense fallback={<div role="status" className="p-8 text-center">A carregar…</div>}>{renderContent()}</Suspense></main>
      
      <InstallPrompt /> 
      <NativeUpdatePrompt />

      <footer className="bg-gray-900 text-gray-400 py-12 border-t border-gray-800 mt-auto pb-[calc(3rem+env(safe-area-inset-bottom))]">
        <div className="container mx-auto px-4 grid grid-cols-1 md:grid-cols-4 gap-8 text-center md:text-left">
            <div className="flex flex-col items-center md:items-start"><div className="flex items-center gap-2 mb-4">{LOGO_DARK_URL ? <img src={storeImage(LOGO_DARK_URL)} loading="lazy" decoding="async" alt={STORE_NAME} className="h-12 w-auto object-contain" /> : <h3 className="text-xl font-bold text-white">{STORE_NAME}</h3>}</div><p className="text-sm max-w-[200px]">A sua loja de confiança para os melhores gadgets e eletrônicos do mercado nacional.</p></div>
            <div><h4 className="text-white font-bold mb-4">Links Úteis</h4><ul className="space-y-2 text-sm"><li><a href="#about" onClick={(e) => {e.preventDefault(); window.location.hash = 'about';}} className="hover:text-primary">Sobre Nós</a></li><li><a href="#terms" onClick={(e) => {e.preventDefault(); window.location.hash = 'terms';}} className="hover:text-primary">Termos</a></li><li><a href="#privacy" onClick={(e) => {e.preventDefault(); window.location.hash = 'privacy';}} className="hover:text-primary">Privacidade</a></li></ul></div>
            <div><h4 className="text-white font-bold mb-4">Atendimento</h4><ul className="space-y-2 text-sm"><li><a href="#contact" onClick={(e) => {e.preventDefault(); window.location.hash = 'contact';}} className="hover:text-primary">Fale Conosco</a></li>
            {/* LINK CORRIGIDO AQUI: Removido text-white e font-bold */}
            <li><a href="#tracking" onClick={(e) => {e.preventDefault(); window.location.hash = 'tracking';}} className="hover:text-primary">Rastrear Encomenda</a></li>
            <li><a href="#returns" onClick={(e) => {e.preventDefault(); window.location.hash = 'returns';}} className="hover:text-primary">Garantia</a></li><li><a href="#faq" onClick={(e) => {e.preventDefault(); window.location.hash = 'faq';}} className="hover:text-primary">Dúvidas</a></li></ul></div>
            <div className="flex flex-col items-center md:items-start">
                <h4 className="text-white font-bold mb-4">Pagamento Seguro</h4>
                <div className="flex gap-2 items-center flex-wrap justify-center md:justify-start">
                    {/* Payment Icons */}
                    <div className="bg-white p-0.5 rounded h-8 w-12 flex items-center justify-center shadow-sm"><DeferredImage src="https://gestplus.pt/imgs/mbway.png" alt="MBWay" className="h-full w-full object-contain" /></div>
                    <div className="bg-white p-0.5 rounded h-8 w-12 flex items-center justify-center shadow-sm"><DeferredImage src="https://tse2.mm.bing.net/th/id/OIP.pnNR_ET5AlZNDtMd2n1m5wHaHa?cb=ucfimg2&ucfimg=1&rs=1&pid=ImgDetMain&o=7&rm=3" alt="Multibanco" className="h-full w-full object-contain" /></div>
                    <div className="bg-white p-0.5 rounded h-8 w-12 flex items-center justify-center shadow-sm"><DeferredImage src="https://tse1.mm.bing.net/th/id/OIP.ygZGQKeZ0aBwHS7e7wbJVgHaDA?cb=ucfimg2&ucfimg=1&rs=1&pid=ImgDetMain&o=7&rm=3" alt="Visa" className="h-full w-full object-contain" /></div>
                    <div className="bg-white p-0.5 rounded h-8 w-12 flex items-center justify-center shadow-sm"><DeferredImage src="https://upload.wikimedia.org/wikipedia/commons/thumb/2/2a/Mastercard-logo.svg/200px-Mastercard-logo.svg.png" alt="Mastercard" className="h-full w-full object-contain" /></div>
                    <div className="bg-white p-0.5 rounded h-8 w-12 flex items-center justify-center shadow-sm"><DeferredImage src="https://www.oservidor.pt/img/s/166.jpg" alt="Cobrança" className="h-full w-full object-contain" /></div>
                </div>
            </div>
        </div>
        <div className="container mx-auto px-4 mt-12 pt-8 border-t border-gray-800 flex flex-col md:flex-row justify-center md:justify-between items-center text-[10px] relative">
            <span className="opacity-50">&copy; {new Date().getFullYear()} Allshop Store.</span>
            
            {isAdmin && (
                <div className="md:absolute md:left-1/2 md:-translate-x-1/2 mt-2 md:mt-0 relative z-50">
                    <button 
                        onClick={(e) => { 
                            e.preventDefault(); 
                            window.location.hash = '#dashboard'; 
                            setRoute('#dashboard');
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                        }} 
                        className="px-4 py-2 bg-gray-800 rounded-full text-gray-400 hover:text-white hover:bg-gray-700 transition-all font-bold shadow-md cursor-pointer"
                    >
                        Painel Admin
                    </button>
                </div>
            )}
        </div>
      {!isNativeAllShopApp && <nav aria-label="Categorias do catálogo" className="container mx-auto px-4 mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">{activeCatalogPages(dbProducts).map(page=><a key={page.path} href={page.path} className="hover:text-primary">{page.heading}</a>)}</nav>}
      </footer>
      <Suspense fallback={null}>
      {(isCartOpen || cartWasOpened) && <CartDrawer sessionLoading={authLoading} isOpen={isCartOpen} onClose={() => setIsCartOpen(false)} cartItems={cartItems} onRemoveItem={removeFromCart} onUpdateQuantity={updateQuantity} onRenewReservation={renewCartReservation} total={cartTotal} onCheckout={handleCheckout} user={user} onOpenLogin={() => { setIsCartOpen(false); setIsLoginOpen(true); }} onAddFreebie={addToCart} publicProducts={dbProducts} />}
      {isLoginOpen && <LoginModal isOpen={isLoginOpen} onClose={() => setIsLoginOpen(false)} onLogin={(u) => { setUser(u); setIsLoginOpen(false); }} />}

      {isComparatorOpen && <ProductComparator
          isOpen={isComparatorOpen} 
          onClose={() => setIsComparatorOpen(false)} 
          products={dbProducts.filter(p => compareList.includes(p.id))} 
          onAddToCart={(p) => { addToCart(p); setIsComparatorOpen(false); }}
          onRemoveProduct={(id) => setCompareList(prev => prev.filter(pId => pId !== id))}
      />}

      {resetCode && <ResetPasswordModal oobCode={resetCode} onClose={() => setResetCode(null)} />}
      </Suspense>
      {route !== '#dashboard' && (
        <AIChat products={dbProducts} isOpen={isAIChatOpen} onToggle={setIsAIChatOpen} userOrders={orders} />
      )}
    </div>
  );
};

export default App;

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Heart, Menu, Search, ShoppingBag, Sparkles, X } from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import {
  CATEGORY_LABELS,
  formatXaf,
  type Address,
  type CartItem,
  type CategoryKey,
  type DeliveryZone,
  type OrderRecord,
  type Product,
  type ProductVariant,
  type Promotion,
  type UserProfile,
} from './types.ts';
import { ProductModal } from './components/ProductModal.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { ClientSpace } from './components/ClientSpace.tsx';
import { AdminSpace } from './components/AdminSpace.tsx';
import { SupplierSpace } from './components/SupplierSpace.tsx';
import { CourierSpace } from './components/CourierSpace.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';

type ActiveView = 'store' | 'client' | 'admin' | 'supplier' | 'courier';

export default function App() {
  const [view, setView] = useState<ActiveView>('store');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Catalog state
  const [products, setProducts] = useState<Product[]>([]);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  // Storefront filters
  const [selectedCategory, setSelectedCategory] = useState<'all' | CategoryKey>('all');
  const [selectedTier, setSelectedTier] = useState<'all' | 'accessible' | 'premium'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals & Drawers
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  // Cart state (persisted in localStorage for resilient offline/variable connection UX)
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('nicaise_cart_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Auth & Profile state
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [authError, setAuthError] = useState('');

  // Custom Coffret Builder selection
  const [coffretParfumId, setCoffretParfumId] = useState<number>(0);
  const [coffretBeauteId, setCoffretBeauteId] = useState<number>(0);
  const [coffretAdded, setCoffretAdded] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('nicaise_cart_v1', JSON.stringify(cart));
    } catch {
      // ignore storage quota
    }
  }, [cart]);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError('');
    try {
      const headers = new Headers();
      if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch('/api/catalog', { headers });
      const data = await res.json();
      if (!res.ok) {
        setCatalogError(data.error || 'Impossible de charger le catalogue.');
      } else {
        const list: Product[] = data.products || [];
        setProducts(list);
        setZones(data.deliveryZones || []);
        setPromotions(data.promotions || []);

        const firstParfum = list.find((p) => p.category === 'parfumerie' && p.stockQuantity > 0);
        const firstBeaute = list.find(
          (p) =>
            ['beaute_cadeaux', 'bijouterie', 'accessoires'].includes(p.category) &&
            p.stockQuantity > 0,
        );
        if (firstParfum && coffretParfumId === 0) setCoffretParfumId(firstParfum.id);
        if (firstBeaute && coffretBeauteId === 0) setCoffretBeauteId(firstBeaute.id);
      }
    } catch {
      setCatalogError('Connexion au serveur momentanément indisponible.');
    } finally {
      setLoadingCatalog(false);
    }
  }, [coffretParfumId, coffretBeauteId]);

  const loadProfile = useCallback(async () => {
    if (!auth.currentUser) {
      setUserProfile(null);
      setAddresses([]);
      setOrders([]);
      setFavoriteIds([]);
      return;
    }
    try {
      const res = await authFetch('/api/me');
      if (res.ok) {
        const data = await res.json();
        setUserProfile(data.user);
        setAddresses(data.addresses || []);
        setOrders(data.orders || []);
        setFavoriteIds(data.favoriteIds || []);
      }
    } catch {
      // handled silently on auto-refresh
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setAuthReady(true);
      if (fbUser) {
        await loadProfile();
      } else {
        setUserProfile(null);
        setAddresses([]);
        setOrders([]);
        setFavoriteIds([]);
      }
      await loadCatalog();
    });
    return () => unsub();
  }, [loadCatalog, loadProfile]);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
      await Promise.all([loadProfile(), loadCatalog()]);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Connexion Google interrompue.',
      );
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setUserProfile(null);
    setView('store');
  };

  const handleAddToCart = (product: Product, variant: ProductVariant | null, qty: number) => {
    setCart((prev) => {
      const idx = prev.findIndex(
        (it) => it.product.id === product.id && (it.variant?.id ?? null) === (variant?.id ?? null),
      );
      if (idx >= 0) {
        const next = [...prev];
        const max = variant ? variant.stockQuantity : product.stockQuantity;
        next[idx] = {
          ...next[idx],
          quantity: Math.min(max, next[idx].quantity + qty),
        };
        return next;
      }
      return [...prev, { product, variant, quantity: qty }];
    });
  };

  const handleUpdateCartQty = (productId: number, variantId: number | null, delta: number) => {
    setCart((prev) =>
      prev
        .map((it) => {
          if (it.product.id === productId && (it.variant?.id ?? null) === variantId) {
            const max = it.variant ? it.variant.stockQuantity : it.product.stockQuantity;
            const nextQty = Math.min(max, it.quantity + delta);
            return nextQty > 0 ? { ...it, quantity: nextQty } : null;
          }
          return it;
        })
        .filter((x): x is CartItem => x !== null),
    );
  };

  const handleRemoveFromCart = (productId: number, variantId: number | null) => {
    setCart((prev) =>
      prev.filter(
        (it) => !(it.product.id === productId && (it.variant?.id ?? null) === variantId),
      ),
    );
  };

  const handleToggleFavorite = async (productId: number) => {
    if (!userProfile) {
      await handleSignIn();
      return;
    }
    const res = await authFetch(`/api/me/favorites/${productId}`, { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      setFavoriteIds((prev) =>
        data.favorited ? [...prev, productId] : prev.filter((id) => id !== productId),
      );
    }
  };

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (selectedTier !== 'all' && p.tier !== selectedTier) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          CATEGORY_LABELS[p.category].toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [products, selectedCategory, selectedTier, searchQuery]);

  const totalCartItems = cart.reduce((s, it) => s + it.quantity, 0);

  const parfumOptions = products.filter((p) => p.category === 'parfumerie' && p.stockQuantity > 0);
  const beauteOptions = products.filter(
    (p) =>
      ['beaute_cadeaux', 'bijouterie', 'accessoires', 'horlogerie'].includes(p.category) &&
      p.stockQuantity > 0,
  );
  const chosenParfum = parfumOptions.find((p) => p.id === coffretParfumId) ?? parfumOptions[0];
  const chosenBeaute = beauteOptions.find((p) => p.id === coffretBeauteId) ?? beauteOptions[0];

  const handleAddCoffret = () => {
    if (chosenParfum) handleAddToCart(chosenParfum, null, 1);
    if (chosenBeaute) handleAddToCart(chosenBeaute, null, 1);
    setCoffretAdded(true);
    setTimeout(() => setCoffretAdded(false), 1800);
  };

  const navigateTo = (target: ActiveView, anchor?: string) => {
    setView(target);
    setMobileMenuOpen(false);
    if (target === 'store' && anchor) {
      setTimeout(() => {
        document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#171513]">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#FAF8F5]/95 backdrop-blur border-b border-[#E7E2DA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('store')}
            className="font-display text-2xl font-bold tracking-tight text-[#171513] whitespace-nowrap shrink-0 cursor-pointer"
          >
            NICAISE.A
          </button>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#4D4740]">
            <button
              type="button"
              onClick={() => navigateTo('store', 'catalogue')}
              className={`hover:text-[#171513] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'store' ? 'text-[#171513] underline underline-offset-4' : ''
              }`}
            >
              Boutique
            </button>
            <button
              type="button"
              onClick={() => navigateTo('store', 'coffret')}
              className="hover:text-[#171513] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Coffrets
            </button>
            <button
              type="button"
              onClick={() => navigateTo('client')}
              className={`hover:text-[#171513] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'client' ? 'text-[#171513] underline underline-offset-4' : ''
              }`}
            >
              Mon compte
            </button>
            {(userProfile?.role === 'admin' || userProfile?.role === 'fournisseur') && (
              <button
                type="button"
                onClick={() => navigateTo('supplier')}
                className={`hover:text-[#171513] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  view === 'supplier' ? 'text-[#171513] underline underline-offset-4' : ''
                }`}
              >
                Fournisseur
              </button>
            )}
            {(userProfile?.role === 'admin' || userProfile?.role === 'livreur') && (
              <button
                type="button"
                onClick={() => navigateTo('courier')}
                className={`hover:text-[#171513] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  view === 'courier' ? 'text-[#171513] underline underline-offset-4' : ''
                }`}
              >
                Livreur
              </button>
            )}
            {userProfile?.role === 'admin' && (
              <button
                type="button"
                onClick={() => navigateTo('admin')}
                className={`hover:text-[#171513] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  view === 'admin' ? 'text-[#171513] underline underline-offset-4' : ''
                }`}
              >
                Administration
              </button>
            )}
          </nav>

          {/* Zone 3: 1 Primary Action + Mobile Menu Trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 bg-[#171513] text-white px-4 py-2 text-xs font-medium hover:bg-[#2E2A26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="tabular-nums">Panier ({totalCartItems})</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 text-[#171513] cursor-pointer"
              aria-label="Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#E7E2DA] bg-white px-4 py-4 space-y-2 text-sm">
            <button
              type="button"
              onClick={() => navigateTo('store', 'catalogue')}
              className="block w-full text-left py-2 font-medium text-[#171513]"
            >
              Boutique &amp; Catalogue
            </button>
            <button
              type="button"
              onClick={() => navigateTo('store', 'coffret')}
              className="block w-full text-left py-2 font-medium text-[#171513]"
            >
              Coffrets Sur-Mesure
            </button>
            <button
              type="button"
              onClick={() => navigateTo('client')}
              className="block w-full text-left py-2 font-medium text-[#171513]"
            >
              Mon compte &amp; Suivi
            </button>
            {(userProfile?.role === 'admin' || userProfile?.role === 'fournisseur') && (
              <button
                type="button"
                onClick={() => navigateTo('supplier')}
                className="block w-full text-left py-2 font-medium text-[#171513]"
              >
                Espace Fournisseur
              </button>
            )}
            {(userProfile?.role === 'admin' || userProfile?.role === 'livreur') && (
              <button
                type="button"
                onClick={() => navigateTo('courier')}
                className="block w-full text-left py-2 font-medium text-[#171513]"
              >
                Espace Livreur
              </button>
            )}
            {userProfile?.role === 'admin' && (
              <button
                type="button"
                onClick={() => navigateTo('admin')}
                className="block w-full text-left py-2 font-medium text-[#171513]"
              >
                Administration
              </button>
            )}
          </div>
        )}
      </header>

      {authError && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-8 pt-4">
          <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
            {authError}
          </div>
        </div>
      )}

      {/* MAIN CONTENT */}
      <main className="flex-1">
        {view === 'store' && (
          <>
            {/* Editorial Storefront Hero (2-column items-stretch) */}
            <section className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 pb-12">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                <div className="lg:col-span-5 flex flex-col justify-between bg-white border border-[#E7E2DA] p-7 sm:p-10">
                  <div className="space-y-4">
                    <p className="text-xs text-[#6B645C]">
                      Yaoundé · Double gamme accessible &amp; premium
                    </p>
                    <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#171513] leading-[1.08]">
                      Parfumerie, Mode &amp; Éclat sur mesure.
                    </h1>
                    <p className="text-sm sm:text-base text-[#4D4740] leading-relaxed">
                      Découvrez nos fragrances d’exception, créations horlogères, bijoux dorés à l’or fin et prêt-à-porter sélectionné pour Yaoundé et le Cameroun.
                    </p>
                  </div>

                  <div className="pt-8 space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          document.getElementById('catalogue')?.scrollIntoView({ behavior: 'smooth' })
                        }
                        className="bg-[#171513] text-white px-6 py-3 text-sm font-medium hover:bg-[#2E2A26] transition-colors cursor-pointer"
                      >
                        Explorer le catalogue
                      </button>
                      {authReady && !userProfile && (
                        <button
                          type="button"
                          onClick={handleSignIn}
                          className="border border-[#D8D1C7] px-5 py-3 text-sm font-medium text-[#171513] hover:border-[#171513] transition-colors cursor-pointer"
                        >
                          Connexion client
                        </button>
                      )}
                      {userProfile && (
                        <button
                          type="button"
                          onClick={() => setView('client')}
                          className="border border-[#D8D1C7] px-5 py-3 text-sm font-medium text-[#171513] hover:border-[#171513] transition-colors cursor-pointer"
                        >
                          Mes commandes ({orders.length})
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-[#6B645C]">
                      MTN Mobile Money · Orange Money · Paiement espèces à la livraison
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-7 relative min-h-[280px] sm:min-h-[380px] border border-[#E7E2DA] overflow-hidden bg-[#EFECE6]">
                  <img
                    src="/src/assets/images/hero_nicaisa_atelier_1797168271407.jpg"
                    alt="Collection NICAISE.A — Parfums, horlogerie, maroquinerie et joaillerie"
                    referrerPolicy="no-referrer"
                    className="w-full h-full lg:h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-6 bg-gradient-to-t from-black/75 via-black/35 to-transparent text-white">
                    <p className="text-xs text-white/80">Maison NICAISE.A · Collection Décembre 2026</p>
                    <p className="font-display text-2xl font-semibold mt-0.5">
                      Livraison express à Yaoundé en 35 à 60 minutes
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Catalog Section (7 Categories + Double Tier + Search) */}
            <section id="catalogue" className="max-w-7xl mx-auto px-4 sm:px-8 py-8 space-y-6">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E7E2DA] pb-5">
                <div>
                  <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#171513]">
                    Catalogue commercial
                  </h2>
                  <p className="text-sm text-[#6B645C] mt-1">
                    Stock vérifié en temps réel — articles NICAISE.A et partenaires agréés.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="w-4 h-4 text-[#6B645C] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Rechercher parfum, montre, robe..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#D8D1C7] focus:border-[#171513] outline-none"
                    />
                  </div>
                  <div className="flex items-center border border-[#E7E2DA] bg-white p-0.5">
                    {(
                      [
                        ['all', 'Toutes gammes'],
                        ['accessible', 'Accessible'],
                        ['premium', 'Premium'],
                      ] as const
                    ).map(([tierKey, label]) => (
                      <button
                        key={tierKey}
                        type="button"
                        onClick={() => setSelectedTier(tierKey)}
                        className={`px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                          selectedTier === tierKey
                            ? 'bg-[#171513] text-white'
                            : 'text-[#4D4740] hover:text-[#171513]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 7-Category Segmented Filter Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto pb-2">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    selectedCategory === 'all'
                      ? 'bg-[#171513] text-white'
                      : 'bg-white border border-[#E7E2DA] text-[#4D4740] hover:border-[#171513]'
                  }`}
                >
                  Tout voir ({products.length})
                </button>
                {(Object.entries(CATEGORY_LABELS) as [CategoryKey, string][]).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedCategory(key)}
                    className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      selectedCategory === key
                        ? 'bg-[#171513] text-white'
                        : 'bg-white border border-[#E7E2DA] text-[#4D4740] hover:border-[#171513]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Product Grid */}
              {catalogError && (
                <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                  {catalogError}
                </div>
              )}

              {loadingCatalog ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div key={n} className="bg-white border border-[#E7E2DA] p-4 animate-pulse">
                      <div className="aspect-[4/3] bg-[#EFECE6] mb-4" />
                      <div className="h-4 bg-[#EFECE6] w-2/3 mb-2" />
                      <div className="h-4 bg-[#EFECE6] w-1/3" />
                    </div>
                  ))}
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="p-12 bg-white border border-[#E7E2DA] text-center space-y-2">
                  <p className="font-display text-2xl text-[#171513]">Aucun article trouvé</p>
                  <p className="text-xs text-[#6B645C]">
                    Modifiez votre recherche ou réinitialisez les filtres de catégorie.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                  {filteredProducts.map((product) => {
                    const isFav = favoriteIds.includes(product.id);
                    const available =
                      product.stockQuantity > 0 &&
                      (product.stockOrigin === 'stock_propre' || product.supplierConfirmed);
                    return (
                      <article
                        key={product.id}
                        className="group bg-white border border-[#E7E2DA] flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                      >
                        <div className="relative aspect-[4/3] w-full bg-[#EFECE6] overflow-hidden">
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            onClick={() => setActiveProduct(product)}
                            className="w-full h-full object-cover cursor-pointer transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                          <button
                            type="button"
                            onClick={() => handleToggleFavorite(product.id)}
                            className="absolute top-3 right-3 p-2 bg-white/90 border border-[#E7E2DA] hover:border-[#171513] cursor-pointer"
                            aria-label="Ajouter aux favoris"
                          >
                            <Heart
                              className={`w-4 h-4 ${
                                isFav ? 'fill-[#9A7235] text-[#9A7235]' : 'text-[#171513]'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                          <div>
                            <div className="flex items-center gap-1.5 text-[11px] text-[#6B645C]">
                              <span>{CATEGORY_LABELS[product.category]}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {product.tier === 'premium' ? 'Premium' : 'Accessible'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {available ? `${product.stockQuantity} en stock` : 'Rupture'}
                              </span>
                            </div>
                            <h3
                              onClick={() => setActiveProduct(product)}
                              className="mt-1.5 text-base font-semibold text-[#171513] leading-snug cursor-pointer hover:text-[#9A7235] transition-colors"
                            >
                              {product.name}
                            </h3>
                          </div>

                          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E7E2DA]">
                            <span className="text-[15px] font-semibold tabular-nums text-[#171513]">
                              {formatXaf(product.salePrice)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveProduct(product)}
                              className="px-3.5 py-2 text-xs font-medium border border-[#171513] text-[#171513] hover:bg-[#171513] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {product.hasVariants ? 'Choisir taille' : 'Voir & Commander'}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Editorial Section: Coffret Personnalisé & Complète ton look */}
            <section id="coffret" className="max-w-7xl mx-auto px-4 sm:px-8 py-12">
              <div className="bg-white border border-[#E7E2DA] grid grid-cols-1 lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-5 relative min-h-[260px] bg-[#EFECE6]">
                  <img
                    src="/src/assets/images/product_beaute_coffret_1797168270995.jpg"
                    alt="Coffret personnalisé NICAISE.A"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-between space-y-6">
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs text-[#9A7235] font-medium">
                      <Sparkles className="w-4 h-4" />
                      <span>Expérience cadeau &amp; Complète ton look</span>
                    </div>
                    <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#171513]">
                      Composez votre coffret personnalisé
                    </h2>
                    <p className="text-sm text-[#4D4740] leading-relaxed">
                      Associez une fragrance signature à un accessoire, bijou ou soin beauté. Emballage écrin NICAISE.A offert pour toute commande de duo.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#171513] mb-1.5">
                        1. Choisir un parfum
                      </label>
                      <select
                        value={chosenParfum?.id ?? ''}
                        onChange={(e) => setCoffretParfumId(Number(e.target.value))}
                        className="w-full px-3 py-2.5 text-xs bg-[#FAF8F5] border border-[#D8D1C7]"
                      >
                        {parfumOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatXaf(p.salePrice)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#171513] mb-1.5">
                        2. Compléter avec un accessoire / bijou
                      </label>
                      <select
                        value={chosenBeaute?.id ?? ''}
                        onChange={(e) => setCoffretBeauteId(Number(e.target.value))}
                        className="w-full px-3 py-2.5 text-xs bg-[#FAF8F5] border border-[#D8D1C7]"
                      >
                        {beauteOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatXaf(p.salePrice)})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#E7E2DA]">
                    <div>
                      <span className="text-xs text-[#6B645C]">Total coffret sur-mesure</span>
                      <div className="text-xl font-semibold tabular-nums text-[#171513]">
                        {formatXaf(
                          (chosenParfum?.salePrice ?? 0) + (chosenBeaute?.salePrice ?? 0),
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddCoffret}
                      className="bg-[#171513] text-white px-6 py-3 text-xs font-medium hover:bg-[#2E2A26] cursor-pointer"
                    >
                      {coffretAdded
                        ? 'Coffret ajouté au panier'
                        : 'Ajouter le coffret au panier'}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {view === 'client' && (
          <ClientSpace
            user={userProfile}
            addresses={addresses}
            orders={orders}
            favoriteIds={favoriteIds}
            products={products}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onRefreshProfile={loadProfile}
            onOpenProduct={(p) => setActiveProduct(p)}
            onToggleFavorite={handleToggleFavorite}
          />
        )}

        {view === 'admin' && <AdminSpace onCatalogMutated={loadCatalog} />}
        {view === 'supplier' && <SupplierSpace />}
        {view === 'courier' && <CourierSpace />}
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E7E2DA] bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="font-display text-2xl font-bold text-[#171513]">NICAISE.A</div>
            <p className="text-xs text-[#4D4740]">
              Boutique &amp; logistique Yaoundé (Bastos, Centre-Ville, Essos, Biyem-Assi, Omnisport, Mvan) · Expéditions Cameroun
            </p>
            {promotions.length > 0 && (
              <p className="text-xs text-[#6B645C]">
                Codes actifs :{' '}
                {promotions.map((pr, idx) => (
                  <span key={pr.code}>
                    <strong className="font-mono text-[#171513]">{pr.code}</strong>
                    {idx < promotions.length - 1 ? ' · ' : ''}
                  </span>
                ))}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigateTo('client')}
              className="text-xs font-medium text-[#4D4740] hover:text-[#171513] underline underline-offset-4 cursor-pointer"
            >
              Suivi de commande
            </button>
            <PWAInstallButton />
          </div>
        </div>
      </footer>

      {/* Modals & Drawers */}
      {activeProduct && (
        <ProductModal
          product={activeProduct}
          allProducts={products}
          isFavorited={favoriteIds.includes(activeProduct.id)}
          onToggleFavorite={handleToggleFavorite}
          onAddToCart={handleAddToCart}
          onSelectProduct={(p) => setActiveProduct(p)}
          onClose={() => setActiveProduct(null)}
        />
      )}

      <CartDrawer
        open={cartOpen}
        items={cart}
        zones={zones}
        user={userProfile}
        addresses={addresses}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveFromCart}
        onClearCart={() => setCart([])}
        onSignIn={handleSignIn}
        onOrderCompleted={async () => {
          await Promise.all([loadProfile(), loadCatalog()]);
        }}
      />

      <OfflineIndicator />
    </div>
  );
}

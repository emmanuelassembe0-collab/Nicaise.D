import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Plus,
  RefreshCw,
  Shield,
  TrendingUp,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  CATEGORY_LABELS,
  formatXaf,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  type AuditLog,
  type CategoryKey,
  type Courier,
  type OrderRecord,
  type PaymentRecord,
  type Product,
  type Promotion,
  type StockMovement,
  type Supplier,
  type SupplyOrder,
  type UserProfile,
} from '../types.ts';

interface AdminOverviewData {
  kpis: {
    totalRevenueXaf: number;
    grossMarginXaf: number;
    totalCostXaf: number;
    ordersCount: number;
    activeDeliveriesCount: number;
    lowStockCount: number;
    pendingCashXaf: number;
  };
  topDemandedProducts: {
    productId: number;
    name: string;
    qty: number;
    revenue: number;
    margin: number;
  }[];
  lowStockAlerts: Product[];
  products: Product[];
  suppliers: Supplier[];
  couriers: Courier[];
  orders: OrderRecord[];
  payments: PaymentRecord[];
  stockMovements: StockMovement[];
  supplyOrders: SupplyOrder[];
  promotions: Promotion[];
  users: UserProfile[];
  auditLogs: AuditLog[];
}

interface AdminSpaceProps {
  onCatalogMutated: () => Promise<void>;
}

export const AdminSpace: React.FC<AdminSpaceProps> = ({ onCatalogMutated }) => {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'orders' | 'products' | 'stocks' | 'suppliers' | 'operations'>('orders');

  // Create Product Form
  const [showNewProduct, setShowNewProduct] = useState(false);
  const [prodSku, setProdSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState<CategoryKey>('parfumerie');
  const [prodTier, setProdTier] = useState<'accessible' | 'premium'>('accessible');
  const [prodDesc, setProdDesc] = useState('');
  const [prodSalePrice, setProdSalePrice] = useState('25000');
  const [prodPurchasePrice, setProdPurchasePrice] = useState('14000');
  const [prodOrigin, setProdOrigin] = useState<'stock_propre' | 'stock_fournisseur'>('stock_propre');
  const [prodSupplierId, setProdSupplierId] = useState('');
  const [prodStock, setProdStock] = useState('12');
  const [prodHasVariants, setProdHasVariants] = useState(false);
  const [variantListText, setVariantListText] = useState('S|Ivoire|5, M|Ivoire|6, L|Noir|4');

  // Stock adjustment form
  const [adjProdId, setAdjProdId] = useState<number>(0);
  const [adjType, setAdjType] = useState<'entree' | 'inventaire' | 'retour'>('entree');
  const [adjDelta, setAdjDelta] = useState('5');
  const [adjReason, setAdjReason] = useState('Réassort dépôt Yaoundé');

  // Courier assignment per order
  const [courierDraft, setCourierDraft] = useState<Record<number, number>>({});

  // Supplier & Supply order forms
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supLead, setSupLead] = useState('3');
  const [soSupplierId, setSoSupplierId] = useState<number>(0);
  const [soProductId, setSoProductId] = useState<number>(0);
  const [soQty, setSoQty] = useState('10');

  // Courier & Promo forms
  const [courName, setCourName] = useState('');
  const [courPhone, setCourPhone] = useState('');
  const [courZone, setCourZone] = useState('Bastos / Centre-Ville');
  const [promoCode, setPromoCode] = useState('');
  const [promoDesc, setPromoDesc] = useState('');
  const [promoVal, setPromoVal] = useState('10');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/admin/overview');
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Accès administrateur requis.');
      } else {
        setData(json);
        if (json.products?.length && adjProdId === 0) setAdjProdId(json.products[0].id);
        if (json.suppliers?.length && soSupplierId === 0) setSoSupplierId(json.suppliers[0].id);
        if (json.products?.length && soProductId === 0) setSoProductId(json.products[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const variants = prodHasVariants
      ? variantListText
          .split(',')
          .map((chunk) => chunk.trim())
          .filter(Boolean)
          .map((chunk) => {
            const [size, color, qty] = chunk.split('|').map((s) => s.trim());
            return { size: size || 'M', color: color || 'Standard', stockQuantity: Number(qty || 3) };
          })
      : [];

    const res = await authFetch('/api/admin/products', {
      method: 'POST',
      body: JSON.stringify({
        sku: prodSku,
        name: prodName,
        category: prodCategory,
        tier: prodTier,
        description: prodDesc,
        salePrice: Number(prodSalePrice),
        purchasePrice: Number(prodPurchasePrice),
        stockOrigin: prodOrigin,
        supplierId: prodSupplierId ? Number(prodSupplierId) : null,
        stockQuantity: Number(prodStock),
        hasVariants: prodHasVariants,
        variants,
      }),
    });

    if (res.ok) {
      setShowNewProduct(false);
      setProdSku('');
      setProdName('');
      setProdDesc('');
      await Promise.all([load(), onCatalogMutated()]);
    }
  };

  const handleUpdateOrder = async (orderId: number, orderStatus: string, courierId?: number) => {
    await authFetch(`/api/admin/orders/${orderId}/status`, {
      method: 'POST',
      body: JSON.stringify({ orderStatus, courierId }),
    });
    await Promise.all([load(), onCatalogMutated()]);
  };

  const handleReconcileCash = async (orderId: number) => {
    await authFetch(`/api/admin/orders/${orderId}/reconcile-cash`, { method: 'POST' });
    await load();
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    await authFetch('/api/admin/stock/adjust', {
      method: 'POST',
      body: JSON.stringify({
        productId: adjProdId,
        movementType: adjType,
        quantityDelta: Number(adjDelta),
        reason: adjReason,
      }),
    });
    await Promise.all([load(), onCatalogMutated()]);
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    await authFetch('/api/admin/suppliers', {
      method: 'POST',
      body: JSON.stringify({
        name: supName,
        contactName: supContact,
        phone: supPhone,
        email: 'contact@fournisseur.cm',
        city: 'Yaoundé',
        leadTimeDays: Number(supLead),
      }),
    });
    setSupName('');
    setSupContact('');
    setSupPhone('');
    await load();
  };

  const handleCreateSupplyOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = data?.products.find((p) => p.id === soProductId);
    await authFetch('/api/admin/supply-orders', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: soSupplierId,
        productId: soProductId,
        quantityOrdered: Number(soQty),
        unitPurchasePrice: prod?.purchasePrice ?? 15000,
        expectedLeadDays: 3,
        notes: 'Réassort planifié depuis administration',
      }),
    });
    await load();
  };

  const handleCreateCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    await authFetch('/api/admin/couriers', {
      method: 'POST',
      body: JSON.stringify({
        fullName: courName,
        phone: courPhone,
        zoneAssigned: courZone,
        vehicleType: 'Moto Livraison Pro',
      }),
    });
    setCourName('');
    setCourPhone('');
    await load();
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    await authFetch('/api/admin/promotions', {
      method: 'POST',
      body: JSON.stringify({
        code: promoCode,
        description: promoDesc,
        discountType: 'percent',
        discountValue: Number(promoVal),
        minOrderXaf: 15000,
      }),
    });
    setPromoCode('');
    setPromoDesc('');
    await Promise.all([load(), onCatalogMutated()]);
  };

  const handleChangeUserRole = async (userId: number, role: string) => {
    await authFetch(`/api/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    await load();
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 text-sm text-[#6B645C]">
        Chargement du tableau de bord administrateur...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12">
        <div className="p-6 bg-white border border-[#FECACA] text-sm text-[#991B1B]">
          {error || 'Accès administrateur requis.'}
        </div>
      </div>
    );
  }

  const marginPct =
    data.kpis.totalRevenueXaf > 0
      ? Math.round((data.kpis.grossMarginXaf / data.kpis.totalRevenueXaf) * 100)
      : 0;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E7E2DA] pb-6">
        <div>
          <p className="text-xs text-[#6B645C]">
            Administration NICAISE.A · Direction commerciale &amp; logistique
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#171513] mt-1">
            Pilotage Boutique, Stocks &amp; Rentabilité
          </h2>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#D8D1C7] hover:border-[#171513] text-xs font-medium cursor-pointer self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Actualiser les données
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-[#E7E2DA] p-4">
          <div className="text-xs text-[#6B645C]">Chiffre d’affaires</div>
          <div className="text-xl font-semibold tabular-nums text-[#171513] mt-1">
            {formatXaf(data.kpis.totalRevenueXaf)}
          </div>
          <div className="text-[11px] text-[#6B645C] mt-1 tabular-nums">
            {data.kpis.ordersCount} commandes
          </div>
        </div>
        <div className="bg-white border border-[#E7E2DA] p-4">
          <div className="text-xs text-[#6B645C]">Marge brute réelle</div>
          <div className="text-xl font-semibold tabular-nums text-[#15803D] mt-1">
            {formatXaf(data.kpis.grossMarginXaf)}
          </div>
          <div className="text-[11px] text-[#6B645C] mt-1 tabular-nums">
            Taux de marge : {marginPct} %
          </div>
        </div>
        <div className="bg-white border border-[#E7E2DA] p-4">
          <div className="text-xs text-[#6B645C]">Livraisons actives</div>
          <div className="text-xl font-semibold tabular-nums text-[#171513] mt-1">
            {data.kpis.activeDeliveriesCount}
          </div>
          <div className="text-[11px] text-[#6B645C] mt-1">Flotte interne Yaoundé</div>
        </div>
        <div className="bg-white border border-[#E7E2DA] p-4">
          <div className="text-xs text-[#6B645C]">Alertes stock faible</div>
          <div
            className={`text-xl font-semibold tabular-nums mt-1 ${
              data.kpis.lowStockCount > 0 ? 'text-[#B45309]' : 'text-[#171513]'
            }`}
          >
            {data.kpis.lowStockCount}
          </div>
          <div className="text-[11px] text-[#6B645C] mt-1">Sous seuil d’alerte</div>
        </div>
        <div className="bg-white border border-[#E7E2DA] p-4 col-span-2 lg:col-span-1">
          <div className="text-xs text-[#6B645C]">Espèces à rapprocher</div>
          <div className="text-xl font-semibold tabular-nums text-[#9A7235] mt-1">
            {formatXaf(data.kpis.pendingCashXaf)}
          </div>
          <div className="text-[11px] text-[#6B645C] mt-1">Encaissés par livreurs</div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E7E2DA] pb-3">
        {(
          [
            ['orders', `Commandes & Caisse (${data.orders.length})`],
            ['products', `Catalogue & Marges (${data.products.length})`],
            ['stocks', `Stocks & Mouvements (${data.lowStockAlerts.length} alertes)`],
            ['suppliers', `Fournisseurs & Appros (${data.suppliers.length})`],
            ['operations', 'Livreurs, Promos & Rapports'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 py-2 text-xs font-medium cursor-pointer transition-colors ${
              tab === key
                ? 'bg-[#171513] text-white'
                : 'bg-white border border-[#E7E2DA] text-[#4D4740] hover:text-[#171513]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: ORDERS & CASH RECONCILIATION */}
      {tab === 'orders' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E7E2DA]">
            <div className="px-6 py-4 border-b border-[#E7E2DA]">
              <h3 className="font-display text-2xl font-semibold text-[#171513]">
                Commandes, Affectation Livreurs &amp; Rapprochement Caisse
              </h3>
            </div>
            {data.orders.length === 0 ? (
              <div className="p-8 text-sm text-[#6B645C]">
                Aucune commande enregistrée pour le moment. Passez une commande côté client pour tester le flux complet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E7E2DA] bg-[#FAF8F5] text-[#6B645C]">
                      <th className="py-3 px-4 font-medium">N° Commande</th>
                      <th className="py-3 px-4 font-medium">Client &amp; Zone</th>
                      <th className="py-3 px-4 font-medium">Paiement</th>
                      <th className="py-3 px-4 font-medium text-right">Total</th>
                      <th className="py-3 px-4 font-medium">Statut</th>
                      <th className="py-3 px-4 font-medium">Livreur / Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.map((o) => {
                      const selectedCourier =
                        courierDraft[o.id] ?? o.courierId ?? data.couriers[0]?.id ?? 0;
                      return (
                        <tr key={o.id} className="border-b border-[#E7E2DA] align-top">
                          <td className="py-3 px-4 font-mono font-semibold text-[#171513]">
                            {o.orderNumber}
                            <div className="text-[11px] font-sans font-normal text-[#6B645C]">
                              {new Date(o.createdAt).toLocaleString('fr-FR')}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#171513]">{o.customerName}</div>
                            <div className="text-[#6B645C]">
                              {o.deliveryZone} · {o.customerPhone}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div>{PAYMENT_METHOD_LABELS[o.paymentMethod]}</div>
                            <div className="text-[#6B645C]">
                              {PAYMENT_STATUS_LABELS[o.paymentStatus] || o.paymentStatus}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                            {formatXaf(o.totalXaf)}
                          </td>
                          <td className="py-3 px-4 font-medium">
                            {ORDER_STATUS_LABELS[o.orderStatus] || o.orderStatus}
                          </td>
                          <td className="py-3 px-4 space-y-2">
                            {['confirmee', 'en_preparation'].includes(o.orderStatus) && (
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={selectedCourier}
                                  onChange={(e) =>
                                    setCourierDraft({ ...courierDraft, [o.id]: Number(e.target.value) })
                                  }
                                  className="px-2 py-1 border border-[#D8D1C7] bg-white text-xs"
                                >
                                  {data.couriers.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.fullName}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateOrder(o.id, 'assignee_livreur', selectedCourier)
                                  }
                                  className="px-2.5 py-1 bg-[#171513] text-white cursor-pointer whitespace-nowrap"
                                >
                                  Affecter livreur
                                </button>
                              </div>
                            )}

                            {o.paymentMethod === 'cash_on_delivery' &&
                              o.cashCollectedXaf > 0 &&
                              !o.cashReconciled && (
                                <button
                                  type="button"
                                  onClick={() => handleReconcileCash(o.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#15803D] text-white cursor-pointer whitespace-nowrap"
                                >
                                  <Check className="w-3 h-3" />
                                  Rapprocher caisse ({formatXaf(o.cashCollectedXaf)})
                                </button>
                              )}

                            {o.orderStatus === 'livree' &&
                              (o.paymentMethod !== 'cash_on_delivery' || o.cashReconciled) && (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateOrder(o.id, 'cloturee')}
                                  className="px-2.5 py-1 border border-[#171513] text-[#171513] cursor-pointer"
                                >
                                  Clôturer
                                </button>
                              )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Payment Transactions */}
          <div className="bg-white border border-[#E7E2DA]">
            <div className="px-6 py-4 border-b border-[#E7E2DA]">
              <h3 className="font-display text-2xl font-semibold text-[#171513]">
                Journal des transactions Mobile Money &amp; Espèces ({data.payments.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E7E2DA] bg-[#FAF8F5] text-[#6B645C]">
                    <th className="py-2.5 px-4 font-medium">Référence</th>
                    <th className="py-2.5 px-4 font-medium">Prestataire</th>
                    <th className="py-2.5 px-4 font-medium">Téléphone</th>
                    <th className="py-2.5 px-4 font-medium text-right">Montant</th>
                    <th className="py-2.5 px-4 font-medium">Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {data.payments.map((pay) => (
                    <tr key={pay.id} className="border-b border-[#E7E2DA]">
                      <td className="py-2.5 px-4 font-mono">{pay.externalRef}</td>
                      <td className="py-2.5 px-4">{PAYMENT_METHOD_LABELS[pay.provider]}</td>
                      <td className="py-2.5 px-4 font-mono">{pay.phoneNumber}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatXaf(pay.amountXaf)}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={
                            pay.status === 'failed'
                              ? 'text-[#B91C1C] font-medium'
                              : pay.status === 'verified' || pay.status === 'reconciled'
                                ? 'text-[#15803D] font-medium'
                                : 'text-[#4D4740]'
                          }
                        >
                          {pay.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CATALOGUE, PRIX D'ACHAT & MARGES */}
      {tab === 'products' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <p className="text-xs text-[#4D4740]">
              Les prix d’achat et marges unitaires sont strictement réservés à cet espace d’administration.
            </p>
            <button
              type="button"
              onClick={() => setShowNewProduct((v) => !v)}
              className="inline-flex items-center gap-1.5 bg-[#171513] text-white px-4 py-2 text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nouveau produit
            </button>
          </div>

          {showNewProduct && (
            <form
              onSubmit={handleCreateProduct}
              className="bg-white border border-[#171513] p-6 space-y-4"
            >
              <h3 className="font-display text-2xl font-semibold text-[#171513]">
                Créer une fiche produit NICAISE.A
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <input
                  required
                  type="text"
                  placeholder="SKU unique (ex. NCA-PAR-010)"
                  value={prodSku}
                  onChange={(e) => setProdSku(e.target.value)}
                  className="px-3 py-2 border border-[#D8D1C7] font-mono uppercase"
                />
                <input
                  required
                  type="text"
                  placeholder="Nom du produit"
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  className="px-3 py-2 border border-[#D8D1C7]"
                />
                <select
                  value={prodCategory}
                  onChange={(e) => setProdCategory(e.target.value as CategoryKey)}
                  className="px-3 py-2 border border-[#D8D1C7]"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <select
                  value={prodTier}
                  onChange={(e) => setProdTier(e.target.value as 'accessible' | 'premium')}
                  className="px-3 py-2 border border-[#D8D1C7]"
                >
                  <option value="accessible">Gamme Accessible</option>
                  <option value="premium">Gamme Premium</option>
                </select>
                <input
                  required
                  type="number"
                  placeholder="Prix de vente (FCFA)"
                  value={prodSalePrice}
                  onChange={(e) => setProdSalePrice(e.target.value)}
                  className="px-3 py-2 border border-[#D8D1C7] font-mono"
                />
                <input
                  required
                  type="number"
                  placeholder="Prix d'achat (FCFA)"
                  value={prodPurchasePrice}
                  onChange={(e) => setProdPurchasePrice(e.target.value)}
                  className="px-3 py-2 border border-[#D8D1C7] font-mono"
                />
                <select
                  value={prodOrigin}
                  onChange={(e) =>
                    setProdOrigin(e.target.value as 'stock_propre' | 'stock_fournisseur')
                  }
                  className="px-3 py-2 border border-[#D8D1C7]"
                >
                  <option value="stock_propre">Stock propre NICAISE.A</option>
                  <option value="stock_fournisseur">Stock fournisseur</option>
                </select>
                <select
                  value={prodSupplierId}
                  onChange={(e) => setProdSupplierId(e.target.value)}
                  className="px-3 py-2 border border-[#D8D1C7]"
                >
                  <option value="">Fournisseur (optionnel)</option>
                  {data.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  placeholder="Stock initial"
                  value={prodStock}
                  onChange={(e) => setProdStock(e.target.value)}
                  className="px-3 py-2 border border-[#D8D1C7] font-mono"
                />
              </div>
              <textarea
                required
                rows={2}
                placeholder="Description détaillée du produit..."
                value={prodDesc}
                onChange={(e) => setProdDesc(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#D8D1C7]"
              />
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prodHasVariants}
                    onChange={(e) => setProdHasVariants(e.target.checked)}
                  />
                  <span>Activer la gestion des variantes (tailles, couleurs &amp; stocks par variante)</span>
                </label>
                {prodHasVariants && (
                  <input
                    type="text"
                    value={variantListText}
                    onChange={(e) => setVariantListText(e.target.value)}
                    placeholder="Format : Taille|Couleur|Stock, ex: S|Ivoire|5, M|Ivoire|6"
                    className="w-full px-3 py-2 text-xs border border-[#D8D1C7] font-mono"
                  />
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="bg-[#171513] text-white px-5 py-2 text-xs font-medium cursor-pointer"
                >
                  Publier le produit
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewProduct(false)}
                  className="border border-[#D8D1C7] px-4 py-2 text-xs cursor-pointer"
                >
                  Annuler
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-[#E7E2DA] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E7E2DA] bg-[#FAF8F5] text-[#6B645C]">
                  <th className="py-3 px-4 font-medium">Produit / Catégorie</th>
                  <th className="py-3 px-4 font-medium">Origine stock</th>
                  <th className="py-3 px-4 font-medium text-right">Prix achat</th>
                  <th className="py-3 px-4 font-medium text-right">Prix vente</th>
                  <th className="py-3 px-4 font-medium text-right">Marge</th>
                  <th className="py-3 px-4 font-medium text-right">Stock</th>
                </tr>
              </thead>
              <tbody>
                {data.products.map((p) => {
                  const buy = p.purchasePrice ?? 0;
                  const margin = p.salePrice - buy;
                  const pct = p.salePrice > 0 ? Math.round((margin / p.salePrice) * 100) : 0;
                  return (
                    <tr key={p.id} className="border-b border-[#E7E2DA]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#171513]">{p.name}</div>
                        <div className="text-[11px] text-[#6B645C]">
                          <span className="font-mono">{p.sku}</span> · {CATEGORY_LABELS[p.category]} ·{' '}
                          {p.tier}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {p.stockOrigin === 'stock_propre' ? 'Stock propre' : `Fournisseur (${p.supplierName || '—'})`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6B645C]">
                        {formatXaf(buy)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {formatXaf(p.salePrice)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D]">
                        {formatXaf(margin)} ({pct}%)
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {p.stockQuantity}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: STOCKS & MOUVEMENTS */}
      {tab === 'stocks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <form
              onSubmit={handleAdjustStock}
              className="bg-white border border-[#E7E2DA] p-6 space-y-3"
            >
              <h3 className="font-display text-2xl font-semibold text-[#171513]">
                Enregistrer un mouvement de stock
              </h3>
              <select
                value={adjProdId}
                onChange={(e) => setAdjProdId(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-[#D8D1C7]"
              >
                {data.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name} (Stock : {p.stockQuantity})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={adjType}
                  onChange={(e) =>
                    setAdjType(e.target.value as 'entree' | 'inventaire' | 'retour')
                  }
                  className="px-3 py-2 text-xs border border-[#D8D1C7]"
                >
                  <option value="entree">Entrée stock propre</option>
                  <option value="inventaire">Correction inventaire</option>
                  <option value="retour">Retour client</option>
                </select>
                <input
                  type="number"
                  value={adjDelta}
                  onChange={(e) => setAdjDelta(e.target.value)}
                  className="px-3 py-2 text-xs border border-[#D8D1C7] font-mono"
                />
              </div>
              <input
                type="text"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Motif du mouvement"
                className="w-full px-3 py-2 text-xs border border-[#D8D1C7]"
              />
              <button
                type="submit"
                className="w-full bg-[#171513] text-white py-2.5 text-xs font-medium cursor-pointer"
              >
                Valider le mouvement
              </button>
            </form>

            <div className="bg-white border border-[#E7E2DA] p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#B45309]">
                <AlertTriangle className="w-4 h-4" />
                <h3 className="font-display text-xl font-semibold text-[#171513]">
                  Alertes stock faible ({data.lowStockAlerts.length})
                </h3>
              </div>
              {data.lowStockAlerts.length === 0 ? (
                <p className="text-xs text-[#6B645C]">
                  Tous les articles sont au-dessus de leur seuil d’alerte.
                </p>
              ) : (
                data.lowStockAlerts.map((p) => (
                  <div
                    key={p.id}
                    className="flex justify-between text-xs py-2 border-b border-[#E7E2DA] last:border-0"
                  >
                    <span>{p.name}</span>
                    <span className="font-mono font-semibold text-[#B91C1C]">
                      {p.stockQuantity} restant(s)
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E7E2DA]">
            <div className="px-6 py-4 border-b border-[#E7E2DA]">
              <h3 className="font-display text-2xl font-semibold text-[#171513]">
                Historique des mouvements
              </h3>
            </div>
            <div className="overflow-x-auto max-h-[520px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E7E2DA] bg-[#FAF8F5] text-[#6B645C]">
                    <th className="py-2.5 px-4 font-medium">Type</th>
                    <th className="py-2.5 px-4 font-medium">Référence</th>
                    <th className="py-2.5 px-4 font-medium text-right">Delta</th>
                    <th className="py-2.5 px-4 font-medium text-right">Après</th>
                    <th className="py-2.5 px-4 font-medium">Motif</th>
                  </tr>
                </thead>
                <tbody>
                  {data.stockMovements.map((m) => (
                    <tr key={m.id} className="border-b border-[#E7E2DA]">
                      <td className="py-2.5 px-4 font-medium">{m.movementType}</td>
                      <td className="py-2.5 px-4 font-mono">{m.referenceCode}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                          m.quantityDelta > 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{m.newQty}</td>
                      <td className="py-2.5 px-4 text-[#4D4740]">{m.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: FOURNISSEURS & APPROVISIONNEMENTS */}
      {tab === 'suppliers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <form
            onSubmit={handleCreateSupplier}
            className="bg-white border border-[#E7E2DA] p-6 space-y-3"
          >
            <h3 className="font-display text-2xl font-semibold text-[#171513]">
              Enregistrer un partenaire fournisseur
            </h3>
            <input
              required
              type="text"
              placeholder="Nom de la maison / fournisseur"
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#D8D1C7]"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="text"
                placeholder="Nom du contact"
                value={supContact}
                onChange={(e) => setSupContact(e.target.value)}
                className="px-3 py-2 text-xs border border-[#D8D1C7]"
              />
              <input
                required
                type="tel"
                placeholder="Téléphone"
                value={supPhone}
                onChange={(e) => setSupPhone(e.target.value)}
                className="px-3 py-2 text-xs border border-[#D8D1C7]"
              />
            </div>
            <input
              type="number"
              placeholder="Délai moyen (jours)"
              value={supLead}
              onChange={(e) => setSupLead(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#D8D1C7]"
            />
            <button
              type="submit"
              className="w-full bg-[#171513] text-white py-2.5 text-xs font-medium cursor-pointer"
            >
              Ajouter le fournisseur
            </button>
          </form>

          <form
            onSubmit={handleCreateSupplyOrder}
            className="bg-white border border-[#E7E2DA] p-6 space-y-3"
          >
            <h3 className="font-display text-2xl font-semibold text-[#171513]">
              Émettre un bon d’approvisionnement
            </h3>
            <select
              value={soSupplierId}
              onChange={(e) => setSoSupplierId(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-[#D8D1C7]"
            >
              {data.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.leadTimeDays} j)
                </option>
              ))}
            </select>
            <select
              value={soProductId}
              onChange={(e) => setSoProductId(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-[#D8D1C7]"
            >
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Achat : {formatXaf(p.purchasePrice ?? 0)})
                </option>
              ))}
            </select>
            <input
              type="number"
              value={soQty}
              onChange={(e) => setSoQty(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#D8D1C7] font-mono"
            />
            <button
              type="submit"
              className="w-full bg-[#171513] text-white py-2.5 text-xs font-medium cursor-pointer"
            >
              Envoyer la commande fournisseur
            </button>
          </form>
        </div>
      )}

      {/* TAB 5: LIVREURS, PROMOS, RAPPORTS & SÉCURITÉ */}
      {tab === 'operations' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Top Demanded Products Report */}
            <div className="bg-white border border-[#E7E2DA] p-6 space-y-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#9A7235]" />
                <h3 className="font-display text-2xl font-semibold text-[#171513]">
                  Produits les plus demandés &amp; Rentabilité
                </h3>
              </div>
              {data.topDemandedProducts.length === 0 ? (
                <p className="text-xs text-[#6B645C]">
                  Les classements apparaîtront dès les premières commandes validées.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.topDemandedProducts.slice(0, 6).map((item) => (
                    <div
                      key={item.productId}
                      className="flex justify-between py-2 border-b border-[#E7E2DA] last:border-0"
                    >
                      <div>
                        <span className="font-semibold text-[#171513]">{item.name}</span>
                        <span className="text-[#6B645C] ml-2">({item.qty} vendus)</span>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div>{formatXaf(item.revenue)}</div>
                        <div className="text-[11px] text-[#15803D]">
                          +{formatXaf(item.margin)} marge
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Couriers & Promos Creation */}
            <div className="space-y-4">
              <form
                onSubmit={handleCreateCourier}
                className="bg-white border border-[#E7E2DA] p-5 space-y-2.5"
              >
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#9A7235]" />
                  <h4 className="font-semibold text-sm text-[#171513]">
                    Recruter un livreur interne NICAISE.A
                  </h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    required
                    type="text"
                    placeholder="Nom complet"
                    value={courName}
                    onChange={(e) => setCourName(e.target.value)}
                    className="px-2.5 py-2 text-xs border border-[#D8D1C7]"
                  />
                  <input
                    required
                    type="tel"
                    placeholder="Téléphone"
                    value={courPhone}
                    onChange={(e) => setCourPhone(e.target.value)}
                    className="px-2.5 py-2 text-xs border border-[#D8D1C7]"
                  />
                  <input
                    required
                    type="text"
                    placeholder="Zone Yaoundé"
                    value={courZone}
                    onChange={(e) => setCourZone(e.target.value)}
                    className="px-2.5 py-2 text-xs border border-[#D8D1C7]"
                  />
                </div>
                <button
                  type="submit"
                  className="bg-[#171513] text-white px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Ajouter le livreur
                </button>
              </form>

              <form
                onSubmit={handleCreatePromo}
                className="bg-white border border-[#E7E2DA] p-5 space-y-2.5"
              >
                <h4 className="font-semibold text-sm text-[#171513]">
                  Créer un code promotionnel
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    required
                    type="text"
                    placeholder="CODE (ex. NOEL15)"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    className="px-2.5 py-2 text-xs border border-[#D8D1C7] font-mono uppercase"
                  />
                  <input
                    required
                    type="text"
                    placeholder="Description"
                    value={promoDesc}
                    onChange={(e) => setPromoDesc(e.target.value)}
                    className="px-2.5 py-2 text-xs border border-[#D8D1C7]"
                  />
                  <input
                    required
                    type="number"
                    placeholder="% remise"
                    value={promoVal}
                    onChange={(e) => setPromoVal(e.target.value)}
                    className="px-2.5 py-2 text-xs border border-[#D8D1C7] font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="bg-[#171513] text-white px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Activer la promotion
                </button>
              </form>
            </div>
          </div>

          {/* Users & Role Governance + Security Audit Logs */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E7E2DA] p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#9A7235]" />
                <h4 className="font-semibold text-sm text-[#171513]">
                  Utilisateurs &amp; Rôles ({data.users.length})
                </h4>
              </div>
              <div className="space-y-2 text-xs max-h-64 overflow-y-auto">
                {data.users.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 py-2 border-b border-[#E7E2DA]"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#171513] truncate">{u.email}</div>
                      <div className="text-[11px] text-[#6B645C]">{u.fullName}</div>
                    </div>
                    <select
                      value={u.role}
                      onChange={(e) => handleChangeUserRole(u.id, e.target.value)}
                      className="px-2 py-1 border border-[#D8D1C7] bg-white text-xs"
                    >
                      <option value="client">Client</option>
                      <option value="fournisseur">Fournisseur</option>
                      <option value="livreur">Livreur</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#E7E2DA] p-5 space-y-3">
              <h4 className="font-semibold text-sm text-[#171513]">
                Journalisation des opérations sensibles
              </h4>
              <div className="space-y-2 text-xs max-h-64 overflow-y-auto">
                {data.auditLogs.length === 0 ? (
                  <p className="text-[#6B645C]">Aucune opération sensible journalisée pour l’instant.</p>
                ) : (
                  data.auditLogs.map((log) => (
                    <div key={log.id} className="py-1.5 border-b border-[#E7E2DA]">
                      <div className="flex justify-between font-mono text-[11px] text-[#6B645C]">
                        <span>
                          {log.action} · {log.targetEntity}
                        </span>
                        <span>{new Date(log.createdAt).toLocaleTimeString('fr-FR')}</span>
                      </div>
                      <div className="text-[#171513]">{log.details}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

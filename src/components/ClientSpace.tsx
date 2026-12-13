import React, { useState } from 'react';
import {
  Award,
  Heart,
  LogOut,
  MapPin,
  PackageCheck,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  formatXaf,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  type Address,
  type OrderRecord,
  type Product,
  type UserProfile,
} from '../types.ts';

interface ClientSpaceProps {
  user: UserProfile | null;
  addresses: Address[];
  orders: OrderRecord[];
  favoriteIds: number[];
  products: Product[];
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onRefreshProfile: () => Promise<void>;
  onOpenProduct: (p: Product) => void;
  onToggleFavorite: (productId: number) => void;
}

export const ClientSpace: React.FC<ClientSpaceProps> = ({
  user,
  addresses,
  orders,
  favoriteIds,
  products,
  onSignIn,
  onSignOut,
  onRefreshProfile,
  onOpenProduct,
  onToggleFavorite,
}) => {
  const [tab, setTab] = useState<'orders' | 'favorites' | 'addresses' | 'tracking'>(
    user ? 'orders' : 'tracking',
  );
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [newLabel, setNewLabel] = useState('Domicile');
  const [newNeighborhood, setNewNeighborhood] = useState('Bastos');
  const [newStreet, setNewStreet] = useState('');
  const [newLandmark, setNewLandmark] = useState('');
  const [newAddrPhone, setNewAddrPhone] = useState('');

  const [trackQuery, setTrackQuery] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<{
    orderNumber: string;
    deliveryCity: string;
    deliveryZone: string;
    totalXaf: number;
    paymentMethod: string;
    paymentStatus: string;
    orderStatus: string;
    courierName: string | null;
    courierVehicle: string | null;
    items: { productName: string; variantLabel: string; quantity: number; unitSalePrice: number }[];
    events: { id: number; status: string; note: string; createdAt: string }[];
  } | null>(null);
  const [trackError, setTrackError] = useState('');

  const [retryingOrderId, setRetryingOrderId] = useState<number | null>(null);
  const [retryPhone, setRetryPhone] = useState('');
  const [retryMsg, setRetryMsg] = useState('');

  const favoriteProducts = products.filter((p) => favoriteIds.includes(p.id));

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await authFetch('/api/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, phone }),
      });
      await onRefreshProfile();
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNeighborhood || !newStreet || !newAddrPhone) return;
    await authFetch('/api/me/addresses', {
      method: 'POST',
      body: JSON.stringify({
        label: newLabel,
        city: 'Yaoundé',
        neighborhood: newNeighborhood,
        streetDetails: newStreet,
        landmark: newLandmark,
        phone: newAddrPhone,
        isDefault: addresses.length === 0,
      }),
    });
    setNewStreet('');
    setNewLandmark('');
    await onRefreshProfile();
  };

  const handleDeleteAddress = async (id: number) => {
    await authFetch(`/api/me/addresses/${id}`, { method: 'DELETE' });
    await onRefreshProfile();
  };

  const handleTrackOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackedOrder(null);
    if (!trackQuery.trim()) return;
    try {
      const res = await fetch(`/api/orders/track/${encodeURIComponent(trackQuery.trim())}`);
      const data = await res.json();
      if (!res.ok) {
        setTrackError(data.error || 'Commande introuvable.');
        return;
      }
      setTrackedOrder(data);
    } catch {
      setTrackError('Erreur de connexion.');
    }
  };

  const handleRetryMomo = async (order: OrderRecord) => {
    setRetryMsg('');
    setRetryingOrderId(order.id);
    try {
      const provider = order.paymentMethod === 'orange_money' ? 'orange_money' : 'mtn_momo';
      const res = await authFetch('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          orderId: order.id,
          provider,
          phoneNumber: retryPhone || order.customerPhone,
          idempotencyKey: `RETRY-${order.orderNumber}-${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRetryMsg(data.error || 'Échec du paiement.');
      } else {
        setRetryMsg(`Paiement confirmé (${data.payment?.externalRef}).`);
        await onRefreshProfile();
      }
    } finally {
      setRetryingOrderId(null);
    }
  };

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E7E2DA] pb-6">
        <div>
          <p className="text-xs text-[#6B645C]">Espace client · Yaoundé &amp; Cameroun</p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#171513] mt-1">
            {user ? `Bienvenue, ${user.fullName || user.email}` : 'Votre espace client NICAISE.A'}
          </h2>
        </div>
        {user ? (
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 text-xs text-[#4D4740]">
              <Award className="w-4 h-4 text-[#9A7235]" />
              <span className="tabular-nums font-semibold text-[#171513]">
                {user.loyaltyPoints} points fidélité
              </span>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 border border-[#D8D1C7] px-4 py-2 text-xs font-medium text-[#171513] hover:border-[#171513] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Déconnexion
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="bg-[#171513] text-white px-5 py-2.5 text-xs font-medium hover:bg-[#2E2A26] cursor-pointer"
          >
            Se connecter avec Google
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E7E2DA] pb-3">
        {user && (
          <>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`px-4 py-2 text-xs font-medium cursor-pointer transition-colors ${
                tab === 'orders'
                  ? 'bg-[#171513] text-white'
                  : 'bg-white border border-[#E7E2DA] text-[#4D4740] hover:text-[#171513]'
              }`}
            >
              Commandes ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('favorites')}
              className={`px-4 py-2 text-xs font-medium cursor-pointer transition-colors ${
                tab === 'favorites'
                  ? 'bg-[#171513] text-white'
                  : 'bg-white border border-[#E7E2DA] text-[#4D4740] hover:text-[#171513]'
              }`}
            >
              Favoris ({favoriteProducts.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('addresses')}
              className={`px-4 py-2 text-xs font-medium cursor-pointer transition-colors ${
                tab === 'addresses'
                  ? 'bg-[#171513] text-white'
                  : 'bg-white border border-[#E7E2DA] text-[#4D4740] hover:text-[#171513]'
              }`}
            >
              Profil &amp; Adresses ({addresses.length})
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setTab('tracking')}
          className={`px-4 py-2 text-xs font-medium cursor-pointer transition-colors ${
            tab === 'tracking'
              ? 'bg-[#171513] text-white'
              : 'bg-white border border-[#E7E2DA] text-[#4D4740] hover:text-[#171513]'
          }`}
        >
          Suivi de commande
        </button>
      </div>

      {tab === 'orders' && user && (
        <div className="space-y-4">
          {retryMsg && (
            <div className="p-3 bg-white border border-[#9A7235] text-xs text-[#171513]">
              {retryMsg}
            </div>
          )}
          {orders.length === 0 ? (
            <div className="p-10 bg-white border border-[#E7E2DA] text-center space-y-2">
              <p className="font-display text-2xl text-[#171513]">Aucune commande enregistrée</p>
              <p className="text-sm text-[#6B645C]">
                Vos achats et leur suivi horodaté apparaîtront ici dès votre première commande.
              </p>
            </div>
          ) : (
            orders.map((order) => (
              <div key={order.id} className="bg-white border border-[#E7E2DA] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E7E2DA] pb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#6B645C]">
                      <span className="font-mono font-semibold text-[#171513]">
                        {order.orderNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(order.createdAt).toLocaleString('fr-FR')}</span>
                    </div>
                    <p className="text-xs text-[#4D4740] mt-1">
                      {order.deliveryCity} — {order.deliveryZone} ({order.deliveryAddress})
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-semibold tabular-nums text-[#171513]">
                      {formatXaf(order.totalXaf)}
                    </div>
                    <div className="text-xs text-[#6B645C] mt-0.5">
                      {ORDER_STATUS_LABELS[order.orderStatus] || order.orderStatus} ·{' '}
                      {PAYMENT_STATUS_LABELS[order.paymentStatus] || order.paymentStatus}
                    </div>
                  </div>
                </div>

                {/* Items */}
                <div className="space-y-1.5 text-xs">
                  {order.items.map((it) => (
                    <div key={it.id} className="flex justify-between text-[#4D4740]">
                      <span>
                        {it.quantity}× {it.productName} ({it.variantLabel})
                      </span>
                      <span className="tabular-nums font-medium">
                        {formatXaf(it.unitSalePrice * it.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Retry Mobile Money if pending/failed */}
                {['en_attente', 'echec'].includes(order.paymentStatus) &&
                  order.paymentMethod !== 'cash_on_delivery' && (
                    <div className="p-3.5 bg-[#FAF8F5] border border-[#E7E2DA] flex flex-wrap items-center gap-3">
                      <span className="text-xs font-medium text-[#B91C1C]">
                        Paiement {PAYMENT_METHOD_LABELS[order.paymentMethod]} en attente :
                      </span>
                      <input
                        type="tel"
                        placeholder={order.customerPhone}
                        value={retryPhone}
                        onChange={(e) => setRetryPhone(e.target.value)}
                        className="px-3 py-1.5 text-xs bg-white border border-[#D8D1C7] font-mono"
                      />
                      <button
                        type="button"
                        disabled={retryingOrderId === order.id}
                        onClick={() => handleRetryMomo(order)}
                        className="px-4 py-1.5 bg-[#171513] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        {retryingOrderId === order.id ? 'Vérification...' : 'Finaliser le paiement'}
                      </button>
                    </div>
                  )}

                {/* Chronological Events */}
                {order.events && order.events.length > 0 && (
                  <div className="pt-3 border-t border-[#E7E2DA] space-y-2">
                    <p className="text-xs font-semibold text-[#171513]">Historique horodaté</p>
                    {order.events.map((ev) => (
                      <div key={ev.id} className="flex items-start justify-between gap-4 text-xs">
                        <span className="text-[#4D4740]">{ev.note}</span>
                        <span className="text-[#6B645C] font-mono text-[11px] shrink-0">
                          {new Date(ev.createdAt).toLocaleString('fr-FR')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'favorites' && user && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {favoriteProducts.length === 0 ? (
            <div className="col-span-full p-10 bg-white border border-[#E7E2DA] text-center text-sm text-[#6B645C]">
              Aucun article enregistré en favori pour le moment.
            </div>
          ) : (
            favoriteProducts.map((p) => (
              <div key={p.id} className="bg-white border border-[#E7E2DA] p-4 flex flex-col">
                <img
                  src={p.imageUrl}
                  alt={p.name}
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover bg-[#EFECE6] mb-3"
                />
                <h3 className="text-sm font-semibold text-[#171513]">{p.name}</h3>
                <p className="text-sm font-semibold tabular-nums text-[#9A7235] mt-1">
                  {formatXaf(p.salePrice)}
                </p>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenProduct(p)}
                    className="flex-1 bg-[#171513] text-white py-2 text-xs font-medium cursor-pointer"
                  >
                    Voir l’article
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(p.id)}
                    className="px-3 py-2 border border-[#D8D1C7] text-xs cursor-pointer"
                    aria-label="Retirer des favoris"
                  >
                    <Heart className="w-4 h-4 fill-[#9A7235] text-[#9A7235]" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'addresses' && user && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          <form
            onSubmit={handleSaveProfile}
            className="md:col-span-5 bg-white border border-[#E7E2DA] p-6 space-y-4 h-fit"
          >
            <h3 className="font-display text-2xl font-semibold text-[#171513]">
              Informations personnelles
            </h3>
            <div>
              <label className="block text-xs text-[#4D4740] mb-1">Nom complet</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D8D1C7]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#4D4740] mb-1">Téléphone principal</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+237 6XX XX XX XX"
                className="w-full px-3 py-2 text-sm border border-[#D8D1C7]"
              />
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="w-full bg-[#171513] text-white py-2.5 text-xs font-medium cursor-pointer"
            >
              {savingProfile ? 'Enregistrement...' : 'Enregistrer le profil'}
            </button>
          </form>

          <div className="md:col-span-7 space-y-6">
            <form
              onSubmit={handleAddAddress}
              className="bg-white border border-[#E7E2DA] p-6 space-y-3"
            >
              <h3 className="font-display text-2xl font-semibold text-[#171513]">
                Ajouter une adresse à Yaoundé
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Libellé (Domicile, Bureau)"
                  className="px-3 py-2 text-sm border border-[#D8D1C7]"
                />
                <input
                  type="text"
                  value={newNeighborhood}
                  onChange={(e) => setNewNeighborhood(e.target.value)}
                  placeholder="Quartier (Bastos, Essos, Mvan...)"
                  className="px-3 py-2 text-sm border border-[#D8D1C7]"
                />
                <input
                  type="text"
                  value={newStreet}
                  onChange={(e) => setNewStreet(e.target.value)}
                  placeholder="Rue / Résidence"
                  className="px-3 py-2 text-sm border border-[#D8D1C7]"
                />
                <input
                  type="tel"
                  value={newAddrPhone}
                  onChange={(e) => setNewAddrPhone(e.target.value)}
                  placeholder="Téléphone contact"
                  className="px-3 py-2 text-sm border border-[#D8D1C7]"
                />
              </div>
              <input
                type="text"
                value={newLandmark}
                onChange={(e) => setNewLandmark(e.target.value)}
                placeholder="Point de repère (facultatif)"
                className="w-full px-3 py-2 text-sm border border-[#D8D1C7]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 bg-[#171513] text-white px-4 py-2 text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Enregistrer l’adresse
              </button>
            </form>

            <div className="space-y-3">
              {addresses.map((addr) => (
                <div
                  key={addr.id}
                  className="bg-white border border-[#E7E2DA] p-4 flex items-start justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <MapPin className="w-4 h-4 text-[#9A7235] mt-0.5 shrink-0" />
                    <div className="text-xs space-y-0.5">
                      <p className="font-semibold text-[#171513]">
                        {addr.label} · {addr.neighborhood} ({addr.city})
                      </p>
                      <p className="text-[#4D4740]">{addr.streetDetails}</p>
                      {addr.landmark && (
                        <p className="text-[#6B645C]">Repère : {addr.landmark}</p>
                      )}
                      <p className="font-mono text-[#6B645C]">{addr.phone}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAddress(addr.id)}
                    className="p-1.5 text-[#6B645C] hover:text-[#B91C1C] cursor-pointer"
                    aria-label="Supprimer l'adresse"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'tracking' && (
        <div className="bg-white border border-[#E7E2DA] p-6 sm:p-8 space-y-6">
          <div className="max-w-xl space-y-2">
            <h3 className="font-display text-2xl font-semibold text-[#171513]">
              Suivre une livraison NICAISE.A
            </h3>
            <p className="text-xs text-[#4D4740]">
              Saisissez votre numéro de commande (ex. <span className="font-mono">NCA-2026-...</span>) pour consulter l’avancement de préparation et de livraison à Yaoundé.
            </p>
            <form onSubmit={handleTrackOrder} className="flex gap-2 pt-2">
              <input
                type="text"
                value={trackQuery}
                onChange={(e) => setTrackQuery(e.target.value)}
                placeholder="NCA-2026-..."
                className="flex-1 px-3.5 py-2.5 text-sm border border-[#D8D1C7] font-mono uppercase focus:border-[#171513] outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-2 bg-[#171513] text-white px-5 py-2.5 text-xs font-medium cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                Rechercher
              </button>
            </form>
            {trackError && <p className="text-xs text-[#B91C1C] pt-1">{trackError}</p>}
          </div>

          {trackedOrder && (
            <div className="border-t border-[#E7E2DA] pt-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <PackageCheck className="w-5 h-5 text-[#9A7235]" />
                  <div>
                    <div className="font-mono text-base font-semibold text-[#171513]">
                      {trackedOrder.orderNumber}
                    </div>
                    <div className="text-xs text-[#6B645C]">
                      {trackedOrder.deliveryCity} · {trackedOrder.deliveryZone}
                    </div>
                  </div>
                </div>
                <div className="text-right text-xs">
                  <div className="font-semibold text-[#171513]">
                    {ORDER_STATUS_LABELS[trackedOrder.orderStatus] || trackedOrder.orderStatus}
                  </div>
                  <div className="text-[#6B645C]">
                    {PAYMENT_STATUS_LABELS[trackedOrder.paymentStatus] || trackedOrder.paymentStatus}
                  </div>
                </div>
              </div>

              {trackedOrder.courierName && (
                <p className="text-xs text-[#4D4740]">
                  Livreur assigné : <strong>{trackedOrder.courierName}</strong> ({trackedOrder.courierVehicle})
                </p>
              )}

              <div className="space-y-2 border-t border-[#E7E2DA] pt-4">
                {trackedOrder.events.map((ev) => (
                  <div key={ev.id} className="flex justify-between gap-4 text-xs">
                    <span className="text-[#171513]">{ev.note}</span>
                    <span className="font-mono text-[#6B645C] shrink-0">
                      {new Date(ev.createdAt).toLocaleString('fr-FR')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

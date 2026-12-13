import React, { useEffect, useState } from 'react';
import { CheckCircle2, MapPin, Navigation, Phone, RefreshCw, XCircle } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  formatXaf,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  type Courier,
  type CourierMission,
} from '../types.ts';

export const CourierSpace: React.FC = () => {
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [missions, setMissions] = useState<CourierMission[]>([]);
  const [selectedCourierId, setSelectedCourierId] = useState<number | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [proofNotes, setProofNotes] = useState<Record<number, string>>({});
  const [failReasons, setFailReasons] = useState<Record<number, string>>({});

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/courier/missions');
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Accès livreur indisponible.');
      } else {
        setCouriers(json.couriers || []);
        setMissions(json.missions || []);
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

  const handleUpdateMission = async (
    orderId: number,
    orderStatus: 'en_livraison' | 'livree' | 'echec_livraison',
  ) => {
    await authFetch(`/api/courier/missions/${orderId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        orderStatus,
        deliveryProofNote: proofNotes[orderId] || 'Remis en main propre',
        failureReason: failReasons[orderId] || 'Client injoignable au point de livraison',
      }),
    });
    await load();
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12 text-sm text-[#6B645C]">
        Chargement des tournées de livraison Yaoundé...
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12">
        <div className="p-6 bg-white border border-[#FECACA] text-sm text-[#991B1B]">{error}</div>
      </div>
    );
  }

  const visibleMissions =
    selectedCourierId === 'all'
      ? missions
      : missions.filter((m) => m.courierId === selectedCourierId);

  const activeMissions = visibleMissions.filter((m) =>
    ['assignee_livreur', 'en_livraison'].includes(m.orderStatus),
  );
  const historyMissions = visibleMissions.filter((m) =>
    ['livree', 'echec_livraison', 'cloturee'].includes(m.orderStatus),
  );

  const totalCashHeld = couriers
    .filter((c) => selectedCourierId === 'all' || c.id === selectedCourierId)
    .reduce((s, c) => s + c.cashHeldXaf, 0);

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E7E2DA] pb-6">
        <div>
          <p className="text-xs text-[#6B645C]">
            Service interne de livraison NICAISE.A · Yaoundé
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#171513] mt-1">
            Missions &amp; Remise de Colis
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-4 py-2 bg-white border border-[#E7E2DA] text-xs">
            Espèces à reverser caisse :{' '}
            <strong className="font-mono tabular-nums text-[#9A7235]">
              {formatXaf(totalCashHeld)}
            </strong>
          </div>
          <select
            value={selectedCourierId}
            onChange={(e) =>
              setSelectedCourierId(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="px-3 py-2 text-xs bg-white border border-[#D8D1C7]"
          >
            <option value="all">Tous les livreurs ({couriers.length})</option>
            {couriers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName} — {c.zoneAssigned}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={load}
            className="p-2 border border-[#D8D1C7] bg-white hover:border-[#171513] cursor-pointer"
            aria-label="Actualiser"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Active Missions */}
      <div className="space-y-4">
        <h3 className="font-display text-2xl font-semibold text-[#171513]">
          Tournées en cours ({activeMissions.length})
        </h3>
        {activeMissions.length === 0 ? (
          <div className="p-8 bg-white border border-[#E7E2DA] text-sm text-[#6B645C]">
            Aucune mission en cours d’acheminement. Assignez une commande depuis l’espace Administrateur pour démarrer une livraison.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {activeMissions.map((m) => (
              <div key={m.id} className="bg-white border border-[#E7E2DA] p-5 space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-[#E7E2DA] pb-3">
                  <div>
                    <div className="font-mono text-sm font-semibold text-[#171513]">
                      {m.orderNumber}
                    </div>
                    <div className="text-xs text-[#6B645C] mt-0.5">
                      {ORDER_STATUS_LABELS[m.orderStatus] || m.orderStatus}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold tabular-nums text-[#171513]">
                      {m.paymentMethod === 'cash_on_delivery'
                        ? `À encaisser : ${formatXaf(m.totalXaf)}`
                        : 'Déjà payé'}
                    </div>
                    <div className="text-[11px] text-[#6B645C]">
                      {PAYMENT_METHOD_LABELS[m.paymentMethod]}
                    </div>
                  </div>
                </div>

                {/* Scoped customer info necessary for delivery only */}
                <div className="space-y-1.5 text-xs text-[#4D4740]">
                  <p className="font-semibold text-[#171513]">{m.customerName}</p>
                  <p className="flex items-center gap-1.5 font-mono">
                    <Phone className="w-3.5 h-3.5 text-[#9A7235]" />
                    {m.customerPhone}
                  </p>
                  <p className="flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#9A7235] mt-0.5 shrink-0" />
                    <span>
                      <strong>{m.deliveryZone}</strong> — {m.deliveryAddress}
                      {m.deliveryLandmark ? ` (Repère : ${m.deliveryLandmark})` : ''}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#6B645C] pt-1">
                    Colis : {m.itemsSummary.join(' · ')}
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#E7E2DA]">
                  <input
                    type="text"
                    placeholder="Preuve de remise (ex. Signé par Mme Kamga, CNI vérifiée)"
                    value={proofNotes[m.id] ?? ''}
                    onChange={(e) => setProofNotes({ ...proofNotes, [m.id]: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-[#D8D1C7]"
                  />
                  <div className="flex flex-wrap gap-2">
                    {m.orderStatus === 'assignee_livreur' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateMission(m.id, 'en_livraison')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#171513] text-white text-xs font-medium cursor-pointer"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        Démarrer tournée
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleUpdateMission(m.id, 'livree')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#15803D] text-white text-xs font-medium cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Confirmer remise
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateMission(m.id, 'echec_livraison')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#B91C1C] text-[#B91C1C] text-xs font-medium cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Signaler échec
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Motif d'échec (si client absent / adresse introuvable)"
                    value={failReasons[m.id] ?? ''}
                    onChange={(e) => setFailReasons({ ...failReasons, [m.id]: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-[#E7E2DA]"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Mission History */}
      <div className="bg-white border border-[#E7E2DA]">
        <div className="px-6 py-4 border-b border-[#E7E2DA]">
          <h3 className="font-display text-2xl font-semibold text-[#171513]">
            Historique des missions ({historyMissions.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E7E2DA] bg-[#FAF8F5] text-[#6B645C]">
                <th className="py-3 px-4 font-medium">Commande</th>
                <th className="py-3 px-4 font-medium">Zone Yaoundé</th>
                <th className="py-3 px-4 font-medium">Statut</th>
                <th className="py-3 px-4 font-medium">Preuve / Motif</th>
                <th className="py-3 px-4 font-medium text-right">Espèces collectées</th>
                <th className="py-3 px-4 font-medium text-right">Caisse</th>
              </tr>
            </thead>
            <tbody>
              {historyMissions.map((m) => (
                <tr key={m.id} className="border-b border-[#E7E2DA]">
                  <td className="py-3 px-4 font-mono font-semibold">{m.orderNumber}</td>
                  <td className="py-3 px-4">{m.deliveryZone}</td>
                  <td className="py-3 px-4 font-medium">
                    {ORDER_STATUS_LABELS[m.orderStatus] || m.orderStatus}
                  </td>
                  <td className="py-3 px-4 text-[#4D4740]">
                    {m.orderStatus === 'echec_livraison'
                      ? m.failureReason
                      : m.deliveryProofNote || 'Remise confirmée'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatXaf(m.cashCollectedXaf)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {m.paymentMethod !== 'cash_on_delivery'
                      ? 'Mobile Money'
                      : m.cashReconciled
                        ? 'Rapproché'
                        : 'À reverser'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};

import React, { useEffect, useState } from 'react';
import { Check, Package, RefreshCw } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  CATEGORY_LABELS,
  formatXaf,
  type Product,
  type Supplier,
  type SupplyOrder,
} from '../types.ts';

interface SupplierPortalData {
  suppliers: Supplier[];
  products: Product[];
  supplyOrders: SupplyOrder[];
}

export const SupplierSpace: React.FC = () => {
  const [data, setData] = useState<SupplierPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<number | 'all'>('all');
  const [savingId, setSavingId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/supplier/portal');
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Accès fournisseur indisponible.');
      } else {
        setData(json);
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

  const handleToggleAvailability = async (p: Product) => {
    setSavingId(p.id);
    try {
      await authFetch(`/api/supplier/products/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ supplierConfirmed: !p.supplierConfirmed }),
      });
      await load();
    } finally {
      setSavingId(null);
    }
  };

  const handleUpdateStockDecl = async (p: Product, nextStock: number) => {
    setSavingId(p.id);
    try {
      await authFetch(`/api/supplier/products/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stockQuantity: Math.max(0, nextStock) }),
      });
      await load();
    } finally {
      setSavingId(null);
    }
  };

  const handleSupplyOrderAction = async (soId: number, status: 'confirme_fournisseur' | 'recu') => {
    await authFetch(`/api/supplier/supply-orders/${soId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await load();
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12 text-sm text-[#6B645C]">
        Chargement de l’espace fournisseur...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12">
        <div className="p-6 bg-white border border-[#FECACA] text-sm text-[#991B1B]">
          {error || 'Impossible de charger l’espace fournisseur.'}
        </div>
      </div>
    );
  }

  const visibleProducts =
    selectedSupplierId === 'all'
      ? data.products
      : data.products.filter((p) => p.supplierId === selectedSupplierId);

  const visibleSupplyOrders =
    selectedSupplierId === 'all'
      ? data.supplyOrders
      : data.supplyOrders.filter((so) => so.supplierId === selectedSupplierId);

  const supplierMap = new Map(data.suppliers.map((s) => [s.id, s]));
  const productMap = new Map(data.products.map((p) => [p.id, p]));

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E7E2DA] pb-6">
        <div>
          <p className="text-xs text-[#6B645C]">Espace partenaire fournisseur · Accès restreint</p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#171513] mt-1">
            Catalogue, Tarifs &amp; Approvisionnements
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedSupplierId}
            onChange={(e) =>
              setSelectedSupplierId(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="px-3 py-2 text-xs bg-white border border-[#D8D1C7]"
          >
            <option value="all">Tous les partenaires ({data.suppliers.length})</option>
            {data.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.city} · {s.leadTimeDays} j)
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

      {/* Suppliers Directory Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {data.suppliers.map((s) => (
          <div key={s.id} className="bg-white border border-[#E7E2DA] p-4 space-y-1.5">
            <div className="text-xs text-[#6B645C]">
              {s.city} · Délai {s.leadTimeDays} jours
            </div>
            <div className="text-sm font-semibold text-[#171513]">{s.name}</div>
            <div className="text-xs text-[#4D4740]">
              {s.contactName} · <span className="font-mono">{s.phone}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Catalog & Availability Declaration */}
      <div className="bg-white border border-[#E7E2DA]">
        <div className="px-6 py-4 border-b border-[#E7E2DA] flex items-center justify-between">
          <h3 className="font-display text-2xl font-semibold text-[#171513]">
            Produits associés &amp; disponibilités déclarées
          </h3>
          <span className="text-xs text-[#6B645C] tabular-nums">
            {visibleProducts.length} références
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E7E2DA] bg-[#FAF8F5] text-[#6B645C]">
                <th className="py-3 px-4 font-medium">SKU / Produit</th>
                <th className="py-3 px-4 font-medium">Partenaire</th>
                <th className="py-3 px-4 font-medium">Origine</th>
                <th className="py-3 px-4 font-medium text-right">Prix d’achat</th>
                <th className="py-3 px-4 font-medium text-right">Qté déclarée</th>
                <th className="py-3 px-4 font-medium">Disponibilité</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleProducts.map((p) => {
                const sup = p.supplierId ? supplierMap.get(p.supplierId) : null;
                return (
                  <tr key={p.id} className="border-b border-[#E7E2DA] hover:bg-[#FAF8F5]">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#171513]">{p.name}</div>
                      <div className="font-mono text-[11px] text-[#6B645C]">
                        {p.sku} · {CATEGORY_LABELS[p.category]}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#4D4740]">
                      {sup ? `${sup.name} (${sup.leadTimeDays} j)` : '—'}
                    </td>
                    <td className="py-3 px-4 text-[#4D4740]">
                      {p.stockOrigin === 'stock_fournisseur' ? 'Stock fournisseur' : 'Stock propre'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                      {formatXaf(p.purchasePrice ?? 0)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleUpdateStockDecl(p, p.stockQuantity - 1)}
                          className="px-2 py-0.5 border border-[#D8D1C7] hover:bg-[#F2EFE9] cursor-pointer"
                        >
                          −
                        </button>
                        <span className="font-mono tabular-nums w-8 text-center">
                          {p.stockQuantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUpdateStockDecl(p, p.stockQuantity + 1)}
                          className="px-2 py-0.5 border border-[#D8D1C7] hover:bg-[#F2EFE9] cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-medium ${
                          p.supplierConfirmed ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {p.supplierConfirmed ? 'Confirmée disponible' : 'À confirmer'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={savingId === p.id}
                        onClick={() => handleToggleAvailability(p)}
                        className="px-3 py-1.5 border border-[#171513] text-[#171513] hover:bg-[#171513] hover:text-white transition-colors cursor-pointer"
                      >
                        {p.supplierConfirmed ? 'Suspendre' : 'Confirmer dispo'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Supply Orders History */}
      <div className="bg-white border border-[#E7E2DA]">
        <div className="px-6 py-4 border-b border-[#E7E2DA] flex items-center gap-2">
          <Package className="w-4 h-4 text-[#9A7235]" />
          <h3 className="font-display text-2xl font-semibold text-[#171513]">
            Historique des approvisionnements
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E7E2DA] bg-[#FAF8F5] text-[#6B645C]">
                <th className="py-3 px-4 font-medium">Réf.</th>
                <th className="py-3 px-4 font-medium">Fournisseur</th>
                <th className="py-3 px-4 font-medium">Produit</th>
                <th className="py-3 px-4 font-medium text-right">Qté</th>
                <th className="py-3 px-4 font-medium text-right">Coût unitaire</th>
                <th className="py-3 px-4 font-medium">Statut</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleSupplyOrders.map((so) => {
                const sup = supplierMap.get(so.supplierId);
                const prod = productMap.get(so.productId);
                return (
                  <tr key={so.id} className="border-b border-[#E7E2DA]">
                    <td className="py-3 px-4 font-mono">SUP-{so.id}</td>
                    <td className="py-3 px-4">{sup?.name || 'Partenaire'}</td>
                    <td className="py-3 px-4 font-medium text-[#171513]">
                      {prod?.name || `Produit #${so.productId}`}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {so.quantityOrdered}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatXaf(so.unitPurchasePrice)}
                    </td>
                    <td className="py-3 px-4 font-medium">
                      {so.status === 'en_attente' && 'En attente fournisseur'}
                      {so.status === 'confirme_fournisseur' && 'Confirmé par fournisseur'}
                      {so.status === 'recu' && 'Reçu en stock NICAISE.A'}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {so.status === 'en_attente' && (
                        <button
                          type="button"
                          onClick={() => handleSupplyOrderAction(so.id, 'confirme_fournisseur')}
                          className="px-3 py-1 bg-[#171513] text-white cursor-pointer"
                        >
                          Confirmer envoi
                        </button>
                      )}
                      {so.status === 'confirme_fournisseur' && (
                        <button
                          type="button"
                          onClick={() => handleSupplyOrderAction(so.id, 'recu')}
                          className="inline-flex items-center gap-1 px-3 py-1 border border-[#15803D] text-[#15803D] hover:bg-[#15803D] hover:text-white cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Valider réception stock
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};

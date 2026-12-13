import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  Smartphone,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  formatXaf,
  PAYMENT_METHOD_LABELS,
  type Address,
  type CartItem,
  type DeliveryZone,
  type OrderRecord,
  type UserProfile,
} from '../types.ts';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  zones: DeliveryZone[];
  user: UserProfile | null;
  addresses: Address[];
  onClose: () => void;
  onUpdateQty: (productId: number, variantId: number | null, delta: number) => void;
  onRemoveItem: (productId: number, variantId: number | null) => void;
  onClearCart: () => void;
  onSignIn: () => Promise<void>;
  onOrderCompleted: () => Promise<void>;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  open,
  items,
  zones,
  user,
  addresses,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onSignIn,
  onOrderCompleted,
}) => {
  const [step, setStep] = useState<'cart' | 'checkout' | 'payment' | 'receipt'>('cart');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryZoneId, setDeliveryZoneId] = useState<number>(zones[0]?.id ?? 0);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLandmark, setDeliveryLandmark] = useState('');
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    description: string;
    discountXaf: number;
  } | null>(null);
  const [promoError, setPromoError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'mtn_momo' | 'orange_money' | 'cash_on_delivery'>('mtn_momo');
  const [momoPhone, setMomoPhone] = useState('');
  const [simulateFailure, setSimulateFailure] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [createdOrder, setCreatedOrder] = useState<OrderRecord | null>(null);
  const [paymentRef, setPaymentRef] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');

  useEffect(() => {
    if (zones.length > 0 && !zones.some((z) => z.id === deliveryZoneId)) {
      setDeliveryZoneId(zones[0].id);
    }
  }, [zones, deliveryZoneId]);

  useEffect(() => {
    if (user) {
      if (!customerName) setCustomerName(user.fullName || '');
      if (!customerPhone && user.phone) setCustomerPhone(user.phone);
      if (!momoPhone && user.phone) setMomoPhone(user.phone);
    }
    const defAddr = addresses.find((a) => a.isDefault) ?? addresses[0];
    if (defAddr && !deliveryAddress) {
      setDeliveryAddress(`${defAddr.neighborhood} — ${defAddr.streetDetails}`);
      setDeliveryLandmark(defAddr.landmark || '');
      if (!customerPhone) setCustomerPhone(defAddr.phone);
    }
  }, [user, addresses, customerName, customerPhone, momoPhone, deliveryAddress]);

  if (!open) return null;

  const subtotalXaf = items.reduce((s, it) => s + it.product.salePrice * it.quantity, 0);
  const selectedZone = zones.find((z) => z.id === deliveryZoneId) ?? zones[0];
  const deliveryFeeXaf = selectedZone ? selectedZone.feeXaf : 1500;
  const discountXaf = appliedPromo ? appliedPromo.discountXaf : 0;
  const totalXaf = Math.max(0, subtotalXaf - discountXaf + deliveryFeeXaf);

  const handleApplyPromo = async () => {
    setPromoError('');
    if (!promoCodeInput.trim()) return;
    try {
      const res = await fetch('/api/promotions/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: promoCodeInput.trim(), subtotalXaf }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAppliedPromo(null);
        setPromoError(data.error || 'Code invalide.');
        return;
      }
      setAppliedPromo(data);
    } catch {
      setPromoError('Impossible de vérifier le code promotionnel.');
    }
  };

  const handleCreateOrder = async () => {
    setErrorMsg('');
    if (!user) {
      await onSignIn();
      return;
    }
    if (!customerName.trim() || !customerPhone.trim() || !deliveryAddress.trim()) {
      setErrorMsg('Veuillez renseigner votre nom, téléphone et adresse de livraison à Yaoundé.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          deliveryZoneId: selectedZone.id,
          deliveryAddress: deliveryAddress.trim(),
          deliveryLandmark: deliveryLandmark.trim(),
          paymentMethod,
          promoCode: appliedPromo?.code ?? '',
          items: items.map((it) => ({
            productId: it.product.id,
            variantId: it.variant?.id ?? null,
            quantity: it.quantity,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Erreur lors de la création de la commande.');
        setSubmitting(false);
        return;
      }

      const order: OrderRecord = data.order;
      setCreatedOrder(order);
      setIdempotencyKey(`PAY-${order.orderNumber}-${Date.now()}`);

      if (paymentMethod === 'cash_on_delivery') {
        onClearCart();
        await onOrderCompleted();
        setStep('receipt');
      } else {
        setStep('payment');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur réseau.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMobileMoney = async () => {
    if (!createdOrder) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await authFetch('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          orderId: createdOrder.id,
          provider: paymentMethod,
          phoneNumber: momoPhone || customerPhone,
          idempotencyKey,
          simulateFailure,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Transaction refusée.');
        // Rotate idempotencyKey so the user can retry cleanly after a failed payment
        setIdempotencyKey(`PAY-${createdOrder.orderNumber}-${Date.now()}`);
        setSubmitting(false);
        return;
      }

      setPaymentRef(data.payment?.externalRef ?? '');
      setCreatedOrder(data.order);
      onClearCart();
      await onOrderCompleted();
      setStep('receipt');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur de vérification.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setStep('cart');
    setErrorMsg('');
    setCreatedOrder(null);
    setPaymentRef('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={resetAndClose}>
      <div
        className="w-full max-w-lg bg-[#FAF8F5] h-full flex flex-col border-l border-[#E7E2DA]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E7E2DA] flex items-center justify-between bg-white">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#171513]">
              {step === 'cart' && `Votre panier (${items.reduce((s, i) => s + i.quantity, 0)})`}
              {step === 'checkout' && 'Livraison & Paiement'}
              {step === 'payment' && 'Validation Mobile Money'}
              {step === 'receipt' && 'Commande confirmée'}
            </h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="p-2 text-[#6B645C] hover:text-[#171513] cursor-pointer"
            aria-label="Fermer le panier"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="p-3.5 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 'cart' && (
            <>
              {items.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <p className="font-display text-2xl text-[#171513]">Votre panier est vide</p>
                  <p className="text-sm text-[#6B645C]">
                    Parcourez nos collections parfumerie, mode, horlogerie et accessoires.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {items.map((it) => (
                    <div
                      key={`${it.product.id}-${it.variant?.id ?? 'std'}`}
                      className="flex gap-4 p-3.5 bg-white border border-[#E7E2DA]"
                    >
                      <img
                        src={it.product.imageUrl}
                        alt={it.product.name}
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 object-cover bg-[#EFECE6] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[#171513] leading-snug">
                            {it.product.name}
                          </h3>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(it.product.id, it.variant?.id ?? null)}
                            className="p-1 text-[#6B645C] hover:text-[#B91C1C] cursor-pointer"
                            aria-label="Retirer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        {it.variant && (
                          <p className="text-xs text-[#6B645C] mt-0.5">
                            Variante : {it.variant.size} · {it.variant.color}
                          </p>
                        )}
                        <div className="mt-3 flex items-center justify-between">
                          <div className="flex items-center border border-[#D8D1C7]">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(it.product.id, it.variant?.id ?? null, -1)}
                              className="p-1.5 hover:bg-[#F2EFE9] cursor-pointer"
                              aria-label="Moins"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-3 text-xs font-semibold tabular-nums">
                              {it.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(it.product.id, it.variant?.id ?? null, 1)}
                              className="p-1.5 hover:bg-[#F2EFE9] cursor-pointer"
                              aria-label="Plus"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="text-sm font-semibold tabular-nums text-[#171513]">
                            {formatXaf(it.product.salePrice * it.quantity)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {step === 'checkout' && (
            <div className="space-y-5">
              {!user && (
                <div className="p-4 bg-white border border-[#9A7235] space-y-2.5">
                  <p className="text-xs font-semibold text-[#171513]">
                    Connexion requise pour finaliser la commande
                  </p>
                  <p className="text-xs text-[#4D4740]">
                    Connectez-vous en un clic avec Google pour suivre votre livraison à Yaoundé et cumuler vos points fidélité.
                  </p>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="w-full bg-[#171513] text-white py-2.5 text-xs font-medium hover:bg-[#2E2A26] cursor-pointer"
                  >
                    Se connecter avec Google
                  </button>
                </div>
              )}

              {addresses.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[#171513] mb-1.5">
                    Adresses enregistrées
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {addresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => {
                          setDeliveryAddress(`${addr.neighborhood} — ${addr.streetDetails}`);
                          setDeliveryLandmark(addr.landmark);
                          setCustomerPhone(addr.phone);
                        }}
                        className="px-3 py-1.5 text-xs bg-white border border-[#D8D1C7] hover:border-[#171513] cursor-pointer"
                      >
                        {addr.label} ({addr.neighborhood})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4D4740] mb-1">
                    Nom complet
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ex. Nadège Kamga"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#D8D1C7] focus:border-[#171513] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4D4740] mb-1">
                    Téléphone (WhatsApp / Appel)
                  </label>
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="677 12 34 56"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#D8D1C7] focus:border-[#171513] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4D4740] mb-1">
                  Zone de livraison (Yaoundé &amp; expéditions)
                </label>
                <select
                  value={deliveryZoneId}
                  onChange={(e) => setDeliveryZoneId(Number(e.target.value))}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#D8D1C7] focus:border-[#171513] outline-none"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.city} — {z.zoneName} ({formatXaf(z.feeXaf)} · ~{z.estimatedMinutes < 120 ? `${z.estimatedMinutes} min` : '24h'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4D4740] mb-1">
                    Quartier &amp; rue précise
                  </label>
                  <input
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Ex. Bastos, Rue 1.790 derrière l'ambassade"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#D8D1C7] focus:border-[#171513] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4D4740] mb-1">
                    Point de repère (facilite le passage du livreur)
                  </label>
                  <input
                    type="text"
                    value={deliveryLandmark}
                    onChange={(e) => setDeliveryLandmark(e.target.value)}
                    placeholder="Ex. Portail noir face pharmacie"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#D8D1C7] focus:border-[#171513] outline-none"
                  />
                </div>
              </div>

              {/* Code Promo */}
              <div>
                <label className="block text-xs font-medium text-[#4D4740] mb-1">
                  Code promotionnel (ex. BIENVENUE10, VIP5000)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={promoCodeInput}
                    onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                    placeholder="CODE PROMO"
                    className="flex-1 px-3 py-2 text-sm bg-white border border-[#D8D1C7] font-mono uppercase focus:border-[#171513] outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    className="px-4 py-2 text-xs font-medium border border-[#171513] text-[#171513] hover:bg-[#171513] hover:text-white transition-colors cursor-pointer"
                  >
                    Appliquer
                  </button>
                </div>
                {promoError && <p className="text-xs text-[#B91C1C] mt-1">{promoError}</p>}
                {appliedPromo && (
                  <p className="text-xs text-[#15803D] mt-1">
                    Code {appliedPromo.code} appliqué : −{formatXaf(appliedPromo.discountXaf)}
                  </p>
                )}
              </div>

              {/* Mode de paiement */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#171513]">
                  Mode de paiement
                </label>
                {(['mtn_momo', 'orange_money', 'cash_on_delivery'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`w-full flex items-center justify-between p-3.5 border text-left transition-colors cursor-pointer ${
                      paymentMethod === method
                        ? 'border-[#171513] bg-white'
                        : 'border-[#E7E2DA] bg-[#FAF8F5] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {method === 'cash_on_delivery' ? (
                        <Truck className="w-4 h-4 text-[#9A7235]" />
                      ) : (
                        <Smartphone className="w-4 h-4 text-[#9A7235]" />
                      )}
                      <div>
                        <div className="text-sm font-medium text-[#171513]">
                          {PAYMENT_METHOD_LABELS[method]}
                        </div>
                        <div className="text-[11px] text-[#6B645C]">
                          {method === 'mtn_momo' && 'Préfixes 67x, 68x, 650-654 · Vérification serveur'}
                          {method === 'orange_money' && 'Préfixes 69x, 655-659 · Vérification serveur'}
                          {method === 'cash_on_delivery' && 'Réglez en espèces directement au livreur NICAISE.A'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        paymentMethod === method ? 'border-[#171513]' : 'border-[#C4BDB3]'
                      }`}
                    >
                      {paymentMethod === method && (
                        <span className="w-2 h-2 rounded-full bg-[#171513]" />
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 'payment' && createdOrder && (
            <div className="space-y-5">
              <div className="p-4 bg-white border border-[#E7E2DA] space-y-2">
                <div className="flex items-center justify-between text-xs text-[#6B645C]">
                  <span>Commande enregistrée</span>
                  <span className="font-mono font-semibold text-[#171513]">
                    {createdOrder.orderNumber}
                  </span>
                </div>
                <div className="text-2xl font-semibold tabular-nums text-[#171513]">
                  {formatXaf(createdOrder.totalXaf)}
                </div>
                <p className="text-xs text-[#4D4740]">
                  Stock réservé pour 15 minutes. Confirmez votre numéro{' '}
                  <strong>{PAYMENT_METHOD_LABELS[paymentMethod]}</strong> pour déclencher la vérification serveur sécurisée.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4D4740] mb-1">
                  Numéro {PAYMENT_METHOD_LABELS[paymentMethod]}
                </label>
                <input
                  type="tel"
                  value={momoPhone}
                  onChange={(e) => setMomoPhone(e.target.value)}
                  placeholder={paymentMethod === 'mtn_momo' ? '677 12 34 56' : '699 12 34 56'}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D8D1C7] font-mono focus:border-[#171513] outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[#6B645C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateFailure}
                  onChange={(e) => setSimulateFailure(e.target.checked)}
                />
                <span>Tester le scénario d’échec de transaction Mobile Money</span>
              </label>

              <div className="flex items-center gap-2 text-xs text-[#4D4740] bg-[#F2EFE9] p-3">
                <ShieldCheck className="w-4 h-4 text-[#9A7235] shrink-0" />
                <span>
                  Clé d’idempotence active : aucune double facturation possible en cas de coupure réseau.
                </span>
              </div>
            </div>
          )}

          {step === 'receipt' && createdOrder && (
            <div className="space-y-5">
              <div className="p-6 bg-white border border-[#E7E2DA] space-y-4">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-7 h-7 text-[#15803D]" />
                  <div>
                    <p className="text-xs text-[#6B645C]">Reçu horodaté NICAISE.A</p>
                    <h3 className="font-mono text-lg font-semibold text-[#171513]">
                      {createdOrder.orderNumber}
                    </h3>
                  </div>
                </div>

                <div className="border-t border-[#E7E2DA] pt-4 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#6B645C]">Destinataire</span>
                    <span className="font-medium text-[#171513]">{createdOrder.customerName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#6B645C]">Zone de livraison</span>
                    <span className="font-medium text-[#171513]">
                      {createdOrder.deliveryCity} · {createdOrder.deliveryZone}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#6B645C]">Mode de paiement</span>
                    <span className="font-medium text-[#171513]">
                      {PAYMENT_METHOD_LABELS[createdOrder.paymentMethod]}
                    </span>
                  </div>
                  {paymentRef && (
                    <div className="flex justify-between">
                      <span className="text-[#6B645C]">Référence transaction</span>
                      <span className="font-mono font-medium text-[#15803D]">{paymentRef}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-[#E7E2DA] text-sm font-semibold">
                    <span>Total</span>
                    <span className="tabular-nums">{formatXaf(createdOrder.totalXaf)}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 text-xs text-[#4D4740] p-4 bg-[#F2EFE9]">
                <MapPin className="w-4 h-4 text-[#9A7235] shrink-0 mt-0.5" />
                <span>
                  Votre commande est maintenant visible dans <strong>Mon Compte</strong> et sur la page{' '}
                  <strong>Suivi commande</strong> avec son historique horodaté.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer Totals & CTA */}
        {step !== 'receipt' && items.length > 0 && (
          <div className="px-6 py-5 border-t border-[#E7E2DA] bg-white space-y-4">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#4D4740]">
                <span>Sous-total articles</span>
                <span className="tabular-nums font-medium">{formatXaf(subtotalXaf)}</span>
              </div>
              {discountXaf > 0 && (
                <div className="flex justify-between text-[#15803D]">
                  <span>Remise ({appliedPromo?.code})</span>
                  <span className="tabular-nums font-medium">−{formatXaf(discountXaf)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#4D4740]">
                <span>Livraison ({selectedZone?.zoneName || 'Yaoundé'})</span>
                <span className="tabular-nums font-medium">{formatXaf(deliveryFeeXaf)}</span>
              </div>
              <div className="flex justify-between text-base font-semibold text-[#171513] pt-2 border-t border-[#E7E2DA]">
                <span>Total à régler</span>
                <span className="tabular-nums">{formatXaf(totalXaf)}</span>
              </div>
            </div>

            {step === 'cart' && (
              <button
                type="button"
                onClick={() => setStep('checkout')}
                className="w-full bg-[#171513] text-white py-3.5 text-sm font-medium hover:bg-[#2E2A26] transition-colors cursor-pointer"
              >
                Passer la commande
              </button>
            )}

            {step === 'checkout' && (
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep('cart')}
                  className="px-4 py-3 text-sm font-medium border border-[#D8D1C7] text-[#171513] hover:border-[#171513] cursor-pointer"
                >
                  Retour
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCreateOrder}
                  className="flex-1 bg-[#171513] text-white py-3 text-sm font-medium hover:bg-[#2E2A26] disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? 'Vérification des stocks...'
                    : !user
                      ? 'Se connecter & Commander'
                      : paymentMethod === 'cash_on_delivery'
                        ? 'Confirmer la commande'
                        : 'Valider & Payer via Mobile Money'}
                </button>
              </div>
            )}

            {step === 'payment' && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleVerifyMobileMoney}
                className="w-full bg-[#171513] text-white py-3.5 text-sm font-medium hover:bg-[#2E2A26] disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? 'Vérification serveur en cours...'
                  : `Confirmer le paiement (${formatXaf(createdOrder?.totalXaf ?? totalXaf)})`}
              </button>
            )}
          </div>
        )}

        {step === 'receipt' && (
          <div className="px-6 py-4 border-t border-[#E7E2DA] bg-white">
            <button
              type="button"
              onClick={resetAndClose}
              className="w-full bg-[#171513] text-white py-3 text-sm font-medium hover:bg-[#2E2A26] cursor-pointer"
            >
              Continuer mes achats
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { Check, Heart, Package, Sparkles, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  formatXaf,
  type Product,
  type ProductVariant,
} from '../types.ts';

interface ProductModalProps {
  product: Product;
  allProducts: Product[];
  isFavorited: boolean;
  onToggleFavorite: (productId: number) => void;
  onAddToCart: (product: Product, variant: ProductVariant | null, qty: number) => void;
  onSelectProduct: (product: Product) => void;
  onClose: () => void;
}

export const ProductModal: React.FC<ProductModalProps> = ({
  product,
  allProducts,
  isFavorited,
  onToggleFavorite,
  onAddToCart,
  onSelectProduct,
  onClose,
}) => {
  const [activeImage, setActiveImage] = useState(product.imageUrl);
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(
    product.hasVariants && product.variants.length > 0
      ? (product.variants.find((v) => v.stockQuantity > 0)?.id ?? product.variants[0].id)
      : null,
  );
  const [quantity, setQuantity] = useState(1);
  const [addedFeedback, setAddedFeedback] = useState(false);

  const selectedVariant = useMemo(
    () => product.variants.find((v) => v.id === selectedVariantId) ?? null,
    [product.variants, selectedVariantId],
  );

  const maxStock = product.hasVariants
    ? (selectedVariant?.stockQuantity ?? 0)
    : product.stockQuantity;

  const isAvailable =
    maxStock > 0 && (product.stockOrigin === 'stock_propre' || product.supplierConfirmed);

  // "Complète ton look" & "Suggestions de parfums"
  const recommendations = useMemo(() => {
    const others = allProducts.filter((p) => p.id !== product.id && p.stockQuantity > 0);
    const perfumePick = others.find(
      (p) => p.category === 'parfumerie' && product.category !== 'parfumerie',
    );
    const accessoryOrLook = others.filter((p) => {
      if (product.category === 'parfumerie') {
        return ['bijouterie', 'horlogerie', 'beaute_cadeaux', 'accessoires'].includes(p.category);
      }
      if (product.category === 'vetements_femme' || product.category === 'vetements_homme') {
        return ['accessoires', 'horlogerie', 'bijouterie'].includes(p.category);
      }
      return p.category !== product.category;
    });
    const combined = [
      ...(perfumePick ? [perfumePick] : []),
      ...accessoryOrLook.filter((a) => a.id !== perfumePick?.id),
    ];
    return combined.slice(0, 3);
  }, [allProducts, product]);

  const galleryImages = useMemo(() => {
    const imgs = [product.imageUrl, ...(product.gallery || [])].filter(Boolean);
    return Array.from(new Set(imgs));
  }, [product]);

  const handleAdd = () => {
    if (!isAvailable || quantity <= 0 || quantity > maxStock) return;
    onAddToCart(product, selectedVariant, quantity);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-[#FAF8F5] border border-[#E7E2DA] max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-[#FAF8F5]/95 backdrop-blur border-b border-[#E7E2DA]">
          <div className="flex items-center gap-2 text-xs text-[#6B645C]">
            <span>{CATEGORY_LABELS[product.category]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{product.sku}</span>
            <span aria-hidden="true">·</span>
            <span>{product.tier === 'premium' ? 'Gamme Premium' : 'Gamme Accessible'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#4D4740] hover:text-[#171513] cursor-pointer"
            aria-label="Fermer la fiche produit"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 p-6 sm:p-8 items-start">
          {/* Left Gallery */}
          <div className="md:col-span-6 space-y-3">
            <div className="aspect-[4/3] w-full bg-[#EFECE6] overflow-hidden border border-[#E7E2DA]">
              <img
                src={activeImage}
                alt={product.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            {galleryImages.length > 1 && (
              <div className="flex items-center gap-3">
                {galleryImages.map((img) => (
                  <button
                    key={img}
                    type="button"
                    onClick={() => setActiveImage(img)}
                    className={`w-16 h-12 overflow-hidden border cursor-pointer transition-opacity ${
                      activeImage === img
                        ? 'border-[#171513] opacity-100'
                        : 'border-[#E7E2DA] opacity-65 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={img}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Contiguous Purchase Module */}
          <div className="md:col-span-6 space-y-5">
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#171513] leading-tight">
                {product.name}
              </h2>
              <div className="mt-3 flex items-baseline justify-between gap-4">
                <p className="text-2xl font-semibold tabular-nums text-[#171513]">
                  {formatXaf(product.salePrice)}
                </p>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(product.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4D4740] hover:text-[#171513] cursor-pointer py-1.5 px-2.5 border border-[#E7E2DA] bg-white"
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${
                      isFavorited ? 'fill-[#9A7235] text-[#9A7235]' : ''
                    }`}
                  />
                  {isFavorited ? 'Dans mes favoris' : 'Ajouter aux favoris'}
                </button>
              </div>
            </div>

            <p className="text-sm text-[#4D4740] leading-relaxed">{product.description}</p>

            {/* Origin & Availability */}
            <div className="py-3 border-y border-[#E7E2DA] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[#4D4740]">
                <Package className="w-4 h-4 text-[#9A7235]" />
                <span>
                  {product.stockOrigin === 'stock_propre'
                    ? 'Stock boutique NICAISE.A (Yaoundé)'
                    : `Stock partenaire (${product.supplierName || 'Fournisseur agréé'}) · Délai ${product.supplierLeadDays} j`}
                </span>
              </div>
              <span
                className={`font-medium tabular-nums ${
                  isAvailable ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {isAvailable ? `Disponible (${maxStock} en stock)` : 'Rupture temporaire'}
              </span>
            </div>

            {/* Variants (Tailles & Couleurs) */}
            {product.hasVariants && product.variants.length > 0 && (
              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-[#171513]">
                  Taille &amp; Couleur
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {product.variants.map((v) => {
                    const active = v.id === selectedVariantId;
                    const out = v.stockQuantity <= 0 || !v.supplierConfirmed;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={out}
                        onClick={() => {
                          setSelectedVariantId(v.id);
                          setQuantity(1);
                        }}
                        className={`px-3 py-2 text-left border text-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                          active
                            ? 'border-[#171513] bg-[#171513] text-white'
                            : 'border-[#D8D1C7] bg-white text-[#171513] hover:border-[#171513]'
                        }`}
                      >
                        <div className="font-semibold">
                          {v.size} · {v.color}
                        </div>
                        <div
                          className={`text-[11px] tabular-nums ${
                            active ? 'text-white/80' : 'text-[#6B645C]'
                          }`}
                        >
                          {out ? 'Épuisé' : `${v.stockQuantity} disp.`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quantity & Primary CTA */}
            <div className="flex items-center gap-3 pt-1">
              <div className="flex items-center border border-[#D8D1C7] bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3.5 py-2.5 text-sm font-medium text-[#171513] hover:bg-[#F2EFE9] cursor-pointer"
                  aria-label="Diminuer la quantité"
                >
                  −
                </button>
                <span className="px-4 py-2.5 text-sm font-semibold tabular-nums min-w-[3rem] text-center">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(Math.max(1, maxStock), q + 1))}
                  className="px-3.5 py-2.5 text-sm font-medium text-[#171513] hover:bg-[#F2EFE9] cursor-pointer"
                  aria-label="Augmenter la quantité"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={!isAvailable}
                onClick={handleAdd}
                className="flex-1 inline-flex items-center justify-center gap-2 bg-[#171513] text-white py-3 px-6 text-sm font-medium hover:bg-[#2E2A26] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {addedFeedback ? (
                  <>
                    <Check className="w-4 h-4 text-[#D8B26E]" />
                    Ajouté au panier
                  </>
                ) : isAvailable ? (
                  'Ajouter au panier'
                ) : (
                  'Indisponible'
                )}
              </button>
            </div>

            <p className="text-xs text-[#6B645C]">
              Paiement accepté : MTN Mobile Money, Orange Money ou Espèces à la livraison (Yaoundé).
            </p>
          </div>
        </div>

        {/* Complète ton look & Suggestions de parfums */}
        {recommendations.length > 0 && (
          <div className="px-6 sm:px-8 pb-8 pt-6 border-t border-[#E7E2DA] bg-[#F2EFE9]/60">
            <div className="flex items-center gap-2 mb-4">
              <Sparkles className="w-4 h-4 text-[#9A7235]" />
              <h3 className="font-display text-2xl font-semibold text-[#171513]">
                {product.category === 'parfumerie'
                  ? 'Complétez votre coffret'
                  : 'Complète ton look & Suggestions de parfums'}
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {recommendations.map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => {
                    onSelectProduct(rec);
                    setActiveImage(rec.imageUrl);
                  }}
                  className="flex items-center gap-3 p-3 bg-white border border-[#E7E2DA] hover:border-[#171513] text-left transition-colors cursor-pointer"
                >
                  <img
                    src={rec.imageUrl}
                    alt={rec.name}
                    referrerPolicy="no-referrer"
                    className="w-16 h-14 object-cover bg-[#EFECE6] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#6B645C]">
                      {CATEGORY_LABELS[rec.category]}
                    </div>
                    <div className="text-xs font-semibold text-[#171513] truncate">
                      {rec.name}
                    </div>
                    <div className="text-xs font-medium tabular-nums text-[#9A7235] mt-0.5">
                      {formatXaf(rec.salePrice)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

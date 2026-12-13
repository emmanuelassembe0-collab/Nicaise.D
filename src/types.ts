export type CategoryKey =
  | 'parfumerie'
  | 'bijouterie'
  | 'horlogerie'
  | 'vetements_femme'
  | 'vetements_homme'
  | 'accessoires'
  | 'beaute_cadeaux';

export const CATEGORY_LABELS: Record<CategoryKey, string> = {
  parfumerie: 'Parfumerie',
  bijouterie: 'Bijouterie',
  horlogerie: 'Horlogerie',
  vetements_femme: 'Vêtements femme',
  vetements_homme: 'Vêtements homme',
  accessoires: 'Accessoires',
  beaute_cadeaux: 'Beauté & cadeaux',
};

export const ORDER_STATUS_LABELS: Record<string, string> = {
  confirmee: 'Confirmée',
  en_preparation: 'En préparation',
  assignee_livreur: 'Assignée au livreur',
  en_livraison: 'En cours de livraison',
  livree: 'Livrée',
  echec_livraison: 'Échec de livraison',
  cloturee: 'Clôturée',
  annulee: 'Annulée',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  mtn_momo: 'MTN Mobile Money',
  orange_money: 'Orange Money',
  cash_on_delivery: 'Espèces à la livraison',
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  en_attente: 'En attente',
  paye: 'Payé',
  echec: 'Échec transaction',
  a_collecter: 'À collecter à la livraison',
  collecte_livreur: 'Encaissé par le livreur',
  rapproche: 'Rapproché en caisse',
};

export interface ProductVariant {
  id: number;
  productId: number;
  sku: string;
  size: string;
  color: string;
  stockQuantity: number;
  supplierConfirmed: boolean;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  category: CategoryKey;
  tier: 'accessible' | 'premium';
  description: string;
  imageUrl: string;
  gallery: string[];
  salePrice: number;
  purchasePrice?: number;
  stockOrigin: 'stock_propre' | 'stock_fournisseur';
  supplierId: number | null;
  supplierName: string | null;
  supplierLeadDays: number;
  stockQuantity: number;
  rawStockQuantity: number;
  lowStockThreshold: number;
  hasVariants: boolean;
  supplierConfirmed: boolean;
  status: string;
  featured: boolean;
  variants: ProductVariant[];
}

export interface DeliveryZone {
  id: number;
  city: string;
  zoneName: string;
  feeXaf: number;
  estimatedMinutes: number;
}

export interface Promotion {
  id?: number;
  code: string;
  description: string;
  discountType: 'percent' | 'fixed_xaf';
  discountValue: number;
  minOrderXaf: number;
  isActive?: boolean;
}

export interface CartItem {
  product: Product;
  variant: ProductVariant | null;
  quantity: number;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: 'client' | 'admin' | 'fournisseur' | 'livreur';
  loyaltyPoints: number;
  supplierId: number | null;
}

export interface Address {
  id: number;
  label: string;
  city: string;
  neighborhood: string;
  streetDetails: string;
  landmark: string;
  phone: string;
  isDefault: boolean;
}

export interface OrderEvent {
  id: number;
  status: string;
  note: string;
  actorRole: string;
  createdAt: string;
}

export interface OrderItem {
  id: number;
  productId: number;
  productName: string;
  variantLabel: string;
  quantity: number;
  unitSalePrice: number;
  unitPurchasePrice?: number;
}

export interface PaymentRecord {
  id: number;
  orderId: number;
  provider: string;
  phoneNumber: string;
  amountXaf: number;
  externalRef: string;
  status: string;
  failureReason: string;
  createdAt: string;
}

export interface OrderRecord {
  id: number;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryCity: string;
  deliveryZone: string;
  deliveryAddress: string;
  deliveryLandmark: string;
  deliveryFeeXaf: number;
  promoCode: string;
  discountXaf: number;
  subtotalXaf: number;
  totalXaf: number;
  paymentMethod: string;
  paymentStatus: string;
  orderStatus: string;
  courierId: number | null;
  deliveryProofNote: string;
  failureReason: string;
  cashCollectedXaf: number;
  cashReconciled: boolean;
  createdAt: string;
  items: OrderItem[];
  events?: OrderEvent[];
  payments?: PaymentRecord[];
}

export interface Supplier {
  id: number;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  city: string;
  leadTimeDays: number;
  notes: string;
  isActive: boolean;
}

export interface Courier {
  id: number;
  fullName: string;
  phone: string;
  vehicleType: string;
  zoneAssigned: string;
  isActive: boolean;
  cashHeldXaf: number;
}

export interface SupplyOrder {
  id: number;
  supplierId: number;
  productId: number;
  quantityOrdered: number;
  unitPurchasePrice: number;
  expectedLeadDays: number;
  status: string;
  notes: string;
  createdAt: string;
}

export interface StockMovement {
  id: number;
  productId: number;
  variantId: number | null;
  movementType: string;
  quantityDelta: number;
  previousQty: number;
  newQty: number;
  reason: string;
  referenceCode: string;
  performedByEmail: string;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetEntity: string;
  details: string;
  createdAt: string;
}

export interface CourierMission {
  id: number;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryZone: string;
  deliveryAddress: string;
  deliveryLandmark: string;
  totalXaf: number;
  paymentMethod: string;
  paymentStatus: string;
  orderStatus: string;
  courierId: number | null;
  deliveryProofNote: string;
  failureReason: string;
  cashCollectedXaf: number;
  cashReconciled: boolean;
  updatedAt: string;
  itemsSummary: string[];
}

export function formatXaf(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR')} FCFA`;
}

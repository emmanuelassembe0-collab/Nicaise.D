import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  contactName: text('contact_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  city: text('city').notNull().default('Yaoundé'),
  leadTimeDays: integer('lead_time_days').notNull().default(3),
  notes: text('notes').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('client'), // 'client' | 'admin' | 'fournisseur' | 'livreur'
  loyaltyPoints: integer('loyalty_points').notNull().default(0),
  supplierId: integer('supplier_id').references(() => suppliers.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const addresses = pgTable('addresses', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  city: text('city').notNull().default('Yaoundé'),
  neighborhood: text('neighborhood').notNull(),
  streetDetails: text('street_details').notNull(),
  landmark: text('landmark').notNull().default(''),
  phone: text('phone').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  sku: text('sku').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(), // parfumerie | bijouterie | horlogerie | vetements_femme | vetements_homme | accessoires | beaute_cadeaux
  tier: text('tier').notNull().default('accessible'), // accessible | premium
  description: text('description').notNull(),
  imageUrl: text('image_url').notNull(),
  gallery: jsonb('gallery').$type<string[]>().notNull().default([]),
  salePrice: integer('sale_price').notNull(), // FCFA
  purchasePrice: integer('purchase_price').notNull(), // FCFA (admin/supplier only)
  stockOrigin: text('stock_origin').notNull().default('stock_propre'), // stock_propre | stock_fournisseur
  supplierId: integer('supplier_id').references(() => suppliers.id),
  stockQuantity: integer('stock_quantity').notNull().default(0),
  lowStockThreshold: integer('low_stock_threshold').notNull().default(4),
  hasVariants: boolean('has_variants').notNull().default(false),
  supplierConfirmed: boolean('supplier_confirmed').notNull().default(true),
  status: text('status').notNull().default('published'), // published | draft | archived
  featured: boolean('featured').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productVariants = pgTable('product_variants', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  sku: text('sku').notNull().unique(),
  size: text('size').notNull(),
  color: text('color').notNull(),
  stockQuantity: integer('stock_quantity').notNull().default(0),
  supplierConfirmed: boolean('supplier_confirmed').notNull().default(true),
});

export const stockMovements = pgTable('stock_movements', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  variantId: integer('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
  movementType: text('movement_type').notNull(), // entree | sortie_commande | inventaire | retour | approvisionnement_fournisseur
  quantityDelta: integer('quantity_delta').notNull(),
  previousQty: integer('previous_qty').notNull(),
  newQty: integer('new_qty').notNull(),
  reason: text('reason').notNull(),
  referenceCode: text('reference_code').notNull().default(''),
  performedByEmail: text('performed_by_email').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supplyOrders = pgTable('supply_orders', {
  id: serial('id').primaryKey(),
  supplierId: integer('supplier_id')
    .references(() => suppliers.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  quantityOrdered: integer('quantity_ordered').notNull(),
  unitPurchasePrice: integer('unit_purchase_price').notNull(),
  expectedLeadDays: integer('expected_lead_days').notNull().default(3),
  status: text('status').notNull().default('en_attente'), // en_attente | confirme_fournisseur | recu | annule
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const favorites = pgTable('favorites', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const deliveryZones = pgTable('delivery_zones', {
  id: serial('id').primaryKey(),
  city: text('city').notNull().default('Yaoundé'),
  zoneName: text('zone_name').notNull(),
  feeXaf: integer('fee_xaf').notNull(),
  estimatedMinutes: integer('estimated_minutes').notNull().default(45),
  isActive: boolean('is_active').notNull().default(true),
});

export const couriers = pgTable('couriers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  vehicleType: text('vehicle_type').notNull().default('Moto Yaoundé'),
  zoneAssigned: text('zone_assigned').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  cashHeldXaf: integer('cash_held_xaf').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const promotions = pgTable('promotions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull(),
  discountType: text('discount_type').notNull().default('percent'), // percent | fixed_xaf
  discountValue: integer('discount_value').notNull(),
  minOrderXaf: integer('min_order_xaf').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  deliveryCity: text('delivery_city').notNull().default('Yaoundé'),
  deliveryZone: text('delivery_zone').notNull(),
  deliveryAddress: text('delivery_address').notNull(),
  deliveryLandmark: text('delivery_landmark').notNull().default(''),
  deliveryFeeXaf: integer('delivery_fee_xaf').notNull(),
  promoCode: text('promo_code').notNull().default(''),
  discountXaf: integer('discount_xaf').notNull().default(0),
  subtotalXaf: integer('subtotal_xaf').notNull(),
  totalXaf: integer('total_xaf').notNull(),
  paymentMethod: text('payment_method').notNull(), // mtn_momo | orange_money | cash_on_delivery
  paymentStatus: text('payment_status').notNull().default('en_attente'), // en_attente | paye | echec | a_collecter | collecte_livreur | rapproche
  orderStatus: text('order_status').notNull().default('confirmee'), // confirmee | en_preparation | assignee_livreur | en_livraison | livree | echec_livraison | cloturee | annulee
  courierId: integer('courier_id').references(() => couriers.id),
  deliveryProofNote: text('delivery_proof_note').notNull().default(''),
  failureReason: text('failure_reason').notNull().default(''),
  cashCollectedXaf: integer('cash_collected_xaf').notNull().default(0),
  cashReconciled: boolean('cash_reconciled').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  variantId: integer('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
  productName: text('product_name').notNull(),
  variantLabel: text('variant_label').notNull().default('Standard'),
  quantity: integer('quantity').notNull(),
  unitSalePrice: integer('unit_sale_price').notNull(),
  unitPurchasePrice: integer('unit_purchase_price').notNull(),
  stockOrigin: text('stock_origin').notNull(),
});

export const orderEvents = pgTable('order_events', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull(),
  note: text('note').notNull(),
  actorRole: text('actor_role').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  provider: text('provider').notNull(), // mtn_momo | orange_money | cash_on_delivery
  phoneNumber: text('phone_number').notNull().default(''),
  amountXaf: integer('amount_xaf').notNull(),
  externalRef: text('external_ref').notNull(),
  status: text('status').notNull().default('initiated'), // initiated | verified | failed | reconciled
  failureReason: text('failure_reason').notNull().default(''),
  verifiedAt: timestamp('verified_at'),
  reconciledAt: timestamp('reconciled_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  targetEntity: text('target_entity').notNull(),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  addresses,
  auditLogs,
  couriers,
  deliveryZones,
  favorites,
  orderEvents,
  orderItems,
  orders,
  payments,
  products,
  productVariants,
  promotions,
  stockMovements,
  suppliers,
  supplyOrders,
  users,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import {
  optionalAuth,
  requireAuth,
  requireRole,
  type AuthRequest,
} from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

function sanitizePublicProduct(
  p: typeof products.$inferSelect,
  includeCosts: boolean,
  variants: (typeof productVariants.$inferSelect)[],
  supplierMap: Map<number, { id: number; name: string; leadTimeDays: number }>,
) {
  const totalVariantStock = p.hasVariants
    ? variants.reduce((sum, v) => sum + (v.supplierConfirmed ? v.stockQuantity : 0), 0)
    : p.stockQuantity;
  const availableQty = p.stockOrigin === 'stock_fournisseur' && !p.supplierConfirmed ? 0 : totalVariantStock;
  const supplier = p.supplierId ? supplierMap.get(p.supplierId) ?? null : null;

  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: p.category,
    tier: p.tier,
    description: p.description,
    imageUrl: p.imageUrl,
    gallery: p.gallery,
    salePrice: p.salePrice,
    ...(includeCosts ? { purchasePrice: p.purchasePrice } : {}),
    stockOrigin: p.stockOrigin,
    supplierId: p.supplierId,
    supplierName: supplier?.name ?? null,
    supplierLeadDays: supplier?.leadTimeDays ?? 1,
    stockQuantity: availableQty,
    rawStockQuantity: p.stockQuantity,
    lowStockThreshold: p.lowStockThreshold,
    hasVariants: p.hasVariants,
    supplierConfirmed: p.supplierConfirmed,
    status: p.status,
    featured: p.featured,
    variants: variants.map((v) => ({
      id: v.id,
      productId: v.productId,
      sku: v.sku,
      size: v.size,
      color: v.color,
      stockQuantity: v.supplierConfirmed ? v.stockQuantity : 0,
      supplierConfirmed: v.supplierConfirmed,
    })),
  };
}

function normalizeCameroonPhone(raw: string): string {
  return raw.replace(/[\s\-()]/g, '').replace(/^\+?237/, '');
}

function validateMobileMoneyNumber(provider: string, phone: string): { valid: boolean; message?: string } {
  const digits = normalizeCameroonPhone(phone);
  if (!/^6\d{8}$/.test(digits)) {
    return {
      valid: false,
      message: 'Numéro camerounais invalide (format attendu : 9 chiffres commençant par 6, ex. 677123456).',
    };
  }
  if (provider === 'mtn_momo') {
    const ok = /^(67\d|68\d|650|651|652|653|654)/.test(digits);
    if (!ok) {
      return {
        valid: false,
        message: 'Ce numéro ne correspond pas à un préfixe MTN Mobile Money Cameroun (67x, 68x, 650-654).',
      };
    }
  }
  if (provider === 'orange_money') {
    const ok = /^(69\d|655|656|657|658|659)/.test(digits);
    if (!ok) {
      return {
        valid: false,
        message: 'Ce numéro ne correspond pas à un préfixe Orange Money Cameroun (69x, 655-659).',
      };
    }
  }
  return { valid: true };
}

// ============================================================================
// PUBLIC CATALOG & ORDER TRACKING
// ============================================================================

app.get('/api/catalog', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const isAdminOrSupplier =
      req.dbUser?.role === 'admin' || req.dbUser?.role === 'fournisseur';

    const [allProducts, allVariants, allZones, allSuppliers, activePromos] = await Promise.all([
      db.select().from(products).orderBy(desc(products.featured), products.id),
      db.select().from(productVariants).orderBy(productVariants.id),
      db.select().from(deliveryZones).where(eq(deliveryZones.isActive, true)).orderBy(deliveryZones.id),
      db.select().from(suppliers),
      db.select().from(promotions).where(eq(promotions.isActive, true)).orderBy(promotions.id),
    ]);

    const supplierMap = new Map(
      allSuppliers.map((s) => [s.id, { id: s.id, name: s.name, leadTimeDays: s.leadTimeDays }]),
    );

    const variantsByProduct = new Map<number, (typeof productVariants.$inferSelect)[]>();
    for (const v of allVariants) {
      const list = variantsByProduct.get(v.productId) ?? [];
      list.push(v);
      variantsByProduct.set(v.productId, list);
    }

    const visibleProducts = allProducts
      .filter((p) => (req.dbUser?.role === 'admin' ? true : p.status === 'published'))
      .map((p) =>
        sanitizePublicProduct(
          p,
          isAdminOrSupplier,
          variantsByProduct.get(p.id) ?? [],
          supplierMap,
        ),
      );

    res.json({
      products: visibleProducts,
      deliveryZones: allZones,
      promotions: activePromos.map((pr) => ({
        code: pr.code,
        description: pr.description,
        discountType: pr.discountType,
        discountValue: pr.discountValue,
        minOrderXaf: pr.minOrderXaf,
      })),
    });
  } catch (error) {
    console.error('Failed to load catalog:', error);
    res.status(500).json({ error: 'Impossible de charger le catalogue pour le moment.' });
  }
});

app.get('/api/orders/track/:orderNumber', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
    if (!orderNumber) {
      res.status(400).json({ error: 'Numéro de commande requis.' });
      return;
    }

    const found = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);

    if (found.length === 0) {
      res.status(404).json({ error: 'Aucune commande trouvée avec ce numéro.' });
      return;
    }

    const order = found[0];
    const [items, events, courierRows] = await Promise.all([
      db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      db
        .select()
        .from(orderEvents)
        .where(eq(orderEvents.orderId, order.id))
        .orderBy(orderEvents.createdAt),
      order.courierId
        ? db.select().from(couriers).where(eq(couriers.id, order.courierId)).limit(1)
        : Promise.resolve([]),
    ]);

    res.json({
      orderNumber: order.orderNumber,
      deliveryCity: order.deliveryCity,
      deliveryZone: order.deliveryZone,
      subtotalXaf: order.subtotalXaf,
      deliveryFeeXaf: order.deliveryFeeXaf,
      discountXaf: order.discountXaf,
      totalXaf: order.totalXaf,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      orderStatus: order.orderStatus,
      courierName: courierRows[0]?.fullName ?? null,
      courierVehicle: courierRows[0]?.vehicleType ?? null,
      createdAt: order.createdAt,
      items: items.map((i) => ({
        productName: i.productName,
        variantLabel: i.variantLabel,
        quantity: i.quantity,
        unitSalePrice: i.unitSalePrice,
      })),
      events,
    });
  } catch (error) {
    console.error('Order tracking error:', error);
    res.status(500).json({ error: 'Erreur lors du suivi de commande.' });
  }
});

app.post('/api/promotions/validate', async (req, res) => {
  try {
    await ensureSeeded();
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    const subtotalXaf = Number(req.body?.subtotalXaf ?? 0);

    if (!code) {
      res.status(400).json({ error: 'Veuillez saisir un code promotionnel.' });
      return;
    }

    const found = await db
      .select()
      .from(promotions)
      .where(and(eq(promotions.code, code), eq(promotions.isActive, true)))
      .limit(1);

    if (found.length === 0) {
      res.status(404).json({ error: 'Code promotionnel invalide ou expiré.' });
      return;
    }

    const promo = found[0];
    if (subtotalXaf < promo.minOrderXaf) {
      res.status(400).json({
        error: `Ce code nécessite un minimum de ${promo.minOrderXaf.toLocaleString('fr-FR')} FCFA d'achats.`,
      });
      return;
    }

    const discountXaf =
      promo.discountType === 'percent'
        ? Math.round((subtotalXaf * promo.discountValue) / 100)
        : Math.min(subtotalXaf, promo.discountValue);

    res.json({
      code: promo.code,
      description: promo.description,
      discountXaf,
    });
  } catch (error) {
    console.error('Promo validation error:', error);
    res.status(500).json({ error: 'Erreur lors de la vérification du code promo.' });
  }
});

// ============================================================================
// CLIENT SPACE (AUTHENTICATED)
// ============================================================================

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const me = req.dbUser!;

    const [userAddresses, userFavs, userOrders] = await Promise.all([
      db.select().from(addresses).where(eq(addresses.userId, me.id)).orderBy(desc(addresses.isDefault), addresses.id),
      db.select().from(favorites).where(eq(favorites.userId, me.id)),
      db.select().from(orders).where(eq(orders.userId, me.id)).orderBy(desc(orders.createdAt)),
    ]);

    const orderIds = userOrders.map((o) => o.id);
    const [allOrderItems, allOrderEvents, allPayments] =
      orderIds.length > 0
        ? await Promise.all([
            db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
            db.select().from(orderEvents).where(inArray(orderEvents.orderId, orderIds)).orderBy(orderEvents.createdAt),
            db.select().from(payments).where(inArray(payments.orderId, orderIds)),
          ])
        : [[], [], []];

    res.json({
      user: me,
      addresses: userAddresses,
      favoriteIds: userFavs.map((f) => f.productId),
      orders: userOrders.map((o) => ({
        ...o,
        items: allOrderItems
          .filter((i) => i.orderId === o.id)
          .map((i) => ({
            id: i.id,
            productId: i.productId,
            productName: i.productName,
            variantLabel: i.variantLabel,
            quantity: i.quantity,
            unitSalePrice: i.unitSalePrice,
          })),
        events: allOrderEvents.filter((e) => e.orderId === o.id),
        payments: allPayments.filter((p) => p.orderId === o.id),
      })),
    });
  } catch (error) {
    console.error('Failed to load profile:', error);
    res.status(500).json({ error: 'Impossible de charger votre espace client.' });
  }
});

app.patch('/api/me/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const fullName = String(req.body?.fullName ?? '').trim().slice(0, 120);
    const phone = String(req.body?.phone ?? '').trim().slice(0, 30);

    if (!fullName) {
      res.status(400).json({ error: 'Le nom complet est requis.' });
      return;
    }

    const updated = await db
      .update(users)
      .set({ fullName, phone })
      .where(eq(users.id, me.id))
      .returning();

    res.json({ user: updated[0] });
  } catch (error) {
    console.error('Profile update failed:', error);
    res.status(500).json({ error: 'Erreur lors de la mise à jour du profil.' });
  }
});

app.post('/api/me/addresses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const label = String(req.body?.label ?? '').trim();
    const city = String(req.body?.city ?? 'Yaoundé').trim();
    const neighborhood = String(req.body?.neighborhood ?? '').trim();
    const streetDetails = String(req.body?.streetDetails ?? '').trim();
    const landmark = String(req.body?.landmark ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const isDefault = Boolean(req.body?.isDefault);

    if (!label || !neighborhood || !streetDetails || !phone) {
      res.status(400).json({ error: 'Veuillez renseigner libellé, quartier, rue et téléphone.' });
      return;
    }

    if (isDefault) {
      await db.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, me.id));
    }

    const inserted = await db
      .insert(addresses)
      .values({
        userId: me.id,
        label,
        city,
        neighborhood,
        streetDetails,
        landmark,
        phone,
        isDefault,
      })
      .returning();

    res.status(201).json({ address: inserted[0] });
  } catch (error) {
    console.error('Add address failed:', error);
    res.status(500).json({ error: 'Impossible d’enregistrer cette adresse.' });
  }
});

app.delete('/api/me/addresses/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Identifiant d’adresse invalide.' });
      return;
    }

    await db.delete(addresses).where(and(eq(addresses.id, id), eq(addresses.userId, me.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete address failed:', error);
    res.status(500).json({ error: 'Impossible de supprimer cette adresse.' });
  }
});

app.post('/api/me/favorites/:productId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId)) {
      res.status(400).json({ error: 'Identifiant produit invalide.' });
      return;
    }

    const existing = await db
      .select()
      .from(favorites)
      .where(and(eq(favorites.userId, me.id), eq(favorites.productId, productId)))
      .limit(1);

    if (existing.length > 0) {
      await db.delete(favorites).where(eq(favorites.id, existing[0].id));
      res.json({ favorited: false });
      return;
    }

    await db.insert(favorites).values({ userId: me.id, productId });
    res.json({ favorited: true });
  } catch (error) {
    console.error('Toggle favorite failed:', error);
    res.status(500).json({ error: 'Impossible de mettre à jour les favoris.' });
  }
});

// ============================================================================
// CHECKOUT, STOCK RESERVATION & PAYMENT VERIFICATION
// ============================================================================

app.post('/api/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const me = req.dbUser!;
    const customerName = String(req.body?.customerName ?? '').trim();
    const customerPhone = String(req.body?.customerPhone ?? '').trim();
    const deliveryZoneId = Number(req.body?.deliveryZoneId);
    const deliveryAddress = String(req.body?.deliveryAddress ?? '').trim();
    const deliveryLandmark = String(req.body?.deliveryLandmark ?? '').trim();
    const paymentMethod = String(req.body?.paymentMethod ?? '').trim();
    const promoCode = String(req.body?.promoCode ?? '').trim().toUpperCase();
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    if (!customerName || !customerPhone || !deliveryAddress || !Number.isInteger(deliveryZoneId)) {
      res.status(400).json({ error: 'Veuillez compléter toutes les coordonnées de livraison.' });
      return;
    }
    if (!['mtn_momo', 'orange_money', 'cash_on_delivery'].includes(paymentMethod)) {
      res.status(400).json({ error: 'Mode de paiement non reconnu.' });
      return;
    }
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Votre panier est vide.' });
      return;
    }

    const createdOrder = await db.transaction(async (tx) => {
      const zones = await tx
        .select()
        .from(deliveryZones)
        .where(and(eq(deliveryZones.id, deliveryZoneId), eq(deliveryZones.isActive, true)))
        .limit(1);

      if (zones.length === 0) {
        throw new Error('ZONE_INVALID:Zone de livraison invalide.');
      }
      const zone = zones[0];

      let subtotalXaf = 0;
      const preparedItems: {
        productId: number;
        variantId: number | null;
        productName: string;
        variantLabel: string;
        quantity: number;
        unitSalePrice: number;
        unitPurchasePrice: number;
        stockOrigin: string;
      }[] = [];

      for (const item of rawItems) {
        const productId = Number(item?.productId);
        const variantId = item?.variantId ? Number(item.variantId) : null;
        const quantity = Number(item?.quantity);

        if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity <= 0 || quantity > 50) {
          throw new Error('QTY_INVALID:Quantité d’article invalide.');
        }

        const prodRows = await tx
          .select()
          .from(products)
          .where(eq(products.id, productId))
          .limit(1);

        if (prodRows.length === 0 || prodRows[0].status !== 'published') {
          throw new Error('PROD_UNAVAILABLE:Un article du panier n’est plus disponible.');
        }
        const prod = prodRows[0];

        if (prod.stockOrigin === 'stock_fournisseur' && !prod.supplierConfirmed) {
          throw new Error(
            `STOCK_ERR:Disponibilité fournisseur non confirmée pour « ${prod.name} ».`,
          );
        }

        let variantLabel = 'Standard';
        if (prod.hasVariants) {
          if (!variantId) {
            throw new Error(`VAR_REQ:Veuillez sélectionner une taille/couleur pour « ${prod.name} ».`);
          }
          const varRows = await tx
            .select()
            .from(productVariants)
            .where(and(eq(productVariants.id, variantId), eq(productVariants.productId, prod.id)))
            .limit(1);

          if (varRows.length === 0) {
            throw new Error(`VAR_INVALID:Variante introuvable pour « ${prod.name} ».`);
          }
          const variant = varRows[0];
          if (!variant.supplierConfirmed || variant.stockQuantity < quantity) {
            throw new Error(
              `STOCK_ERR:Stock insuffisant pour « ${prod.name} » (${variant.size} / ${variant.color}). Disponible : ${variant.stockQuantity}.`,
            );
          }

          const updatedVar = await tx
            .update(productVariants)
            .set({ stockQuantity: sql`${productVariants.stockQuantity} - ${quantity}` })
            .where(
              and(
                eq(productVariants.id, variant.id),
                sql`${productVariants.stockQuantity} >= ${quantity}`,
              ),
            )
            .returning();

          if (updatedVar.length === 0) {
            throw new Error(`STOCK_ERR:Stock épuisé pour « ${prod.name} » (${variant.size}).`);
          }

          const newProdStock = Math.max(0, prod.stockQuantity - quantity);
          await tx
            .update(products)
            .set({ stockQuantity: newProdStock })
            .where(eq(products.id, prod.id));

          await tx.insert(stockMovements).values({
            productId: prod.id,
            variantId: variant.id,
            movementType: 'sortie_commande',
            quantityDelta: -quantity,
            previousQty: variant.stockQuantity,
            newQty: updatedVar[0].stockQuantity,
            reason: `Réservation commande client (${variant.size} / ${variant.color})`,
            referenceCode: prod.sku,
            performedByEmail: me.email,
          });

          variantLabel = `${variant.size} · ${variant.color}`;
        } else {
          if (prod.stockQuantity < quantity) {
            throw new Error(
              `STOCK_ERR:Stock insuffisant pour « ${prod.name} ». Disponible : ${prod.stockQuantity}.`,
            );
          }

          const updatedProd = await tx
            .update(products)
            .set({ stockQuantity: sql`${products.stockQuantity} - ${quantity}` })
            .where(and(eq(products.id, prod.id), sql`${products.stockQuantity} >= ${quantity}`))
            .returning();

          if (updatedProd.length === 0) {
            throw new Error(`STOCK_ERR:Stock insuffisant pour « ${prod.name} ».`);
          }

          await tx.insert(stockMovements).values({
            productId: prod.id,
            variantId: null,
            movementType: 'sortie_commande',
            quantityDelta: -quantity,
            previousQty: prod.stockQuantity,
            newQty: updatedProd[0].stockQuantity,
            reason: 'Réservation commande client',
            referenceCode: prod.sku,
            performedByEmail: me.email,
          });
        }

        subtotalXaf += prod.salePrice * quantity;
        preparedItems.push({
          productId: prod.id,
          variantId,
          productName: prod.name,
          variantLabel,
          quantity,
          unitSalePrice: prod.salePrice,
          unitPurchasePrice: prod.purchasePrice,
          stockOrigin: prod.stockOrigin,
        });
      }

      let discountXaf = 0;
      let appliedPromo = '';
      if (promoCode) {
        const promoRows = await tx
          .select()
          .from(promotions)
          .where(and(eq(promotions.code, promoCode), eq(promotions.isActive, true)))
          .limit(1);
        if (promoRows.length > 0 && subtotalXaf >= promoRows[0].minOrderXaf) {
          const p = promoRows[0];
          discountXaf =
            p.discountType === 'percent'
              ? Math.round((subtotalXaf * p.discountValue) / 100)
              : Math.min(subtotalXaf, p.discountValue);
          appliedPromo = p.code;
        }
      }

      const totalXaf = Math.max(0, subtotalXaf - discountXaf + zone.feeXaf);
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      const orderNumber = `NCA-2026-${randomSuffix}`;

      const initialPaymentStatus = paymentMethod === 'cash_on_delivery' ? 'a_collecter' : 'en_attente';
      const initialOrderStatus = paymentMethod === 'cash_on_delivery' ? 'en_preparation' : 'confirmee';

      const [orderRow] = await tx
        .insert(orders)
        .values({
          orderNumber,
          userId: me.id,
          customerName,
          customerPhone,
          deliveryCity: zone.city,
          deliveryZone: zone.zoneName,
          deliveryAddress,
          deliveryLandmark,
          deliveryFeeXaf: zone.feeXaf,
          promoCode: appliedPromo,
          discountXaf,
          subtotalXaf,
          totalXaf,
          paymentMethod,
          paymentStatus: initialPaymentStatus,
          orderStatus: initialOrderStatus,
        })
        .returning();

      await tx.insert(orderItems).values(
        preparedItems.map((it) => ({
          orderId: orderRow.id,
          ...it,
        })),
      );

      await tx.insert(orderEvents).values({
        orderId: orderRow.id,
        status: initialOrderStatus,
        note:
          paymentMethod === 'cash_on_delivery'
            ? 'Commande confirmée (paiement en espèces à la livraison) — mise en préparation.'
            : 'Commande créée et stock réservé — en attente de confirmation Mobile Money.',
        actorRole: 'client',
      });

      if (paymentMethod === 'cash_on_delivery') {
        await tx.insert(payments).values({
          orderId: orderRow.id,
          idempotencyKey: `COD-${orderRow.orderNumber}`,
          provider: 'cash_on_delivery',
          phoneNumber: customerPhone,
          amountXaf: totalXaf,
          externalRef: `COD-${orderRow.orderNumber}`,
          status: 'initiated',
        });
      }

      return orderRow;
    });

    res.status(201).json({ order: createdOrder });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Erreur lors de la création de commande.';
    if (msg.includes(':')) {
      const [code, humanMsg] = msg.split(':', 2);
      if (['ZONE_INVALID', 'QTY_INVALID', 'PROD_UNAVAILABLE', 'VAR_REQ', 'VAR_INVALID', 'STOCK_ERR'].includes(code)) {
        res.status(409).json({ error: humanMsg });
        return;
      }
    }
    console.error('Order creation failed:', error);
    res.status(500).json({ error: 'Impossible de valider la commande. Aucun débit effectué.' });
  }
});

app.post('/api/payments/verify', requireAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const orderId = Number(req.body?.orderId);
    const provider = String(req.body?.provider ?? '').trim();
    const phoneNumber = String(req.body?.phoneNumber ?? '').trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? '').trim();
    const simulateFailure = Boolean(req.body?.simulateFailure);

    if (!Number.isInteger(orderId) || !idempotencyKey || !['mtn_momo', 'orange_money'].includes(provider)) {
      res.status(400).json({ error: 'Paramètres de transaction Mobile Money incomplets.' });
      return;
    }

    const phoneValidation = validateMobileMoneyNumber(provider, phoneNumber);
    if (!phoneValidation.valid) {
      res.status(400).json({ error: phoneValidation.message });
      return;
    }

    const orderRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (orderRows.length === 0) {
      res.status(404).json({ error: 'Commande introuvable.' });
      return;
    }
    const order = orderRows[0];
    if (order.userId !== me.id && me.role !== 'admin') {
      res.status(403).json({ error: 'Accès non autorisé à cette commande.' });
      return;
    }

    // Idempotency protection against duplicate payments
    const existingPayment = await db
      .select()
      .from(payments)
      .where(eq(payments.idempotencyKey, idempotencyKey))
      .limit(1);

    if (existingPayment.length > 0) {
      res.json({ payment: existingPayment[0], order, deduplicated: true });
      return;
    }

    if (order.paymentStatus === 'paye' || order.paymentStatus === 'rapproche') {
      res.status(409).json({
        error: 'Cette commande est déjà réglée (protection anti-double paiement active).',
      });
      return;
    }

    const normalizedDigits = normalizeCameroonPhone(phoneNumber);
    const isFailedTx = simulateFailure || normalizedDigits.endsWith('0000');
    const prefix = provider === 'mtn_momo' ? 'MOMO' : 'OM';
    const externalRef = `${prefix}-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    if (isFailedTx) {
      const [failedPay] = await db
        .insert(payments)
        .values({
          orderId: order.id,
          idempotencyKey,
          provider,
          phoneNumber: normalizedDigits,
          amountXaf: order.totalXaf,
          externalRef,
          status: 'failed',
          failureReason: 'Solde insuffisant ou validation USSD annulée par le porteur.',
        })
        .returning();

      await db
        .update(orders)
        .set({ paymentStatus: 'echec', updatedAt: new Date() })
        .where(eq(orders.id, order.id));

      await db.insert(orderEvents).values({
        orderId: order.id,
        status: 'paiement_echec',
        note: `Échec transaction ${provider === 'mtn_momo' ? 'MTN Mobile Money' : 'Orange Money'} (${externalRef}).`,
        actorRole: 'system',
      });

      res.status(402).json({
        error: 'Transaction Mobile Money non aboutie (solde insuffisant ou délai dépassé). Vous pouvez réessayer.',
        payment: failedPay,
      });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [verifiedPay] = await tx
        .insert(payments)
        .values({
          orderId: order.id,
          idempotencyKey,
          provider,
          phoneNumber: normalizedDigits,
          amountXaf: order.totalXaf,
          externalRef,
          status: 'verified',
          verifiedAt: new Date(),
        })
        .returning();

      const [updatedOrder] = await tx
        .update(orders)
        .set({
          paymentMethod: provider,
          paymentStatus: 'paye',
          orderStatus: 'en_preparation',
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id))
        .returning();

      await tx.insert(orderEvents).values({
        orderId: order.id,
        status: 'en_preparation',
        note: `Paiement ${provider === 'mtn_momo' ? 'MTN Mobile Money' : 'Orange Money'} vérifié côté serveur (${externalRef}) — commande en préparation.`,
        actorRole: 'system',
      });

      const earnedPoints = Math.max(1, Math.floor(order.totalXaf / 1000));
      await tx
        .update(users)
        .set({ loyaltyPoints: sql`${users.loyaltyPoints} + ${earnedPoints}` })
        .where(eq(users.id, order.userId));

      return { payment: verifiedPay, order: updatedOrder, earnedPoints };
    });

    res.json(result);
  } catch (error) {
    console.error('Payment verification failed:', error);
    res.status(500).json({ error: 'Erreur lors de la vérification serveur du paiement.' });
  }
});

// ============================================================================
// ADMIN SPACE
// ============================================================================

app.get('/api/admin/overview', requireAuth, requireRole(['admin']), async (_req, res) => {
  try {
    await ensureSeeded();
    const [
      allProducts,
      allVariants,
      allSuppliers,
      allCouriers,
      allOrders,
      allOrderItems,
      allPayments,
      allMovements,
      allSupplyOrders,
      allPromos,
      allUsers,
      allAudits,
    ] = await Promise.all([
      db.select().from(products).orderBy(products.id),
      db.select().from(productVariants).orderBy(productVariants.id),
      db.select().from(suppliers).orderBy(suppliers.id),
      db.select().from(couriers).orderBy(couriers.id),
      db.select().from(orders).orderBy(desc(orders.createdAt)),
      db.select().from(orderItems),
      db.select().from(payments).orderBy(desc(payments.createdAt)),
      db.select().from(stockMovements).orderBy(desc(stockMovements.createdAt)).limit(60),
      db.select().from(supplyOrders).orderBy(desc(supplyOrders.createdAt)),
      db.select().from(promotions).orderBy(desc(promotions.createdAt)),
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(40),
    ]);

    const supplierMap = new Map(
      allSuppliers.map((s) => [s.id, { id: s.id, name: s.name, leadTimeDays: s.leadTimeDays }]),
    );
    const variantsByProduct = new Map<number, (typeof productVariants.$inferSelect)[]>();
    for (const v of allVariants) {
      const list = variantsByProduct.get(v.productId) ?? [];
      list.push(v);
      variantsByProduct.set(v.productId, list);
    }

    const enrichedProducts = allProducts.map((p) =>
      sanitizePublicProduct(p, true, variantsByProduct.get(p.id) ?? [], supplierMap),
    );

    const validOrders = allOrders.filter((o) => o.orderStatus !== 'annulee');
    const totalRevenueXaf = validOrders.reduce((s, o) => s + o.totalXaf, 0);
    const validOrderIdSet = new Set(validOrders.map((o) => o.id));
    const validItems = allOrderItems.filter((it) => validOrderIdSet.has(it.orderId));

    const grossMarginXaf = validItems.reduce(
      (s, it) => s + (it.unitSalePrice - it.unitPurchasePrice) * it.quantity,
      0,
    );
    const totalCostXaf = validItems.reduce((s, it) => s + it.unitPurchasePrice * it.quantity, 0);

    const productDemandMap = new Map<number, { productId: number; name: string; qty: number; revenue: number; margin: number }>();
    for (const it of validItems) {
      const cur = productDemandMap.get(it.productId) ?? {
        productId: it.productId,
        name: it.productName,
        qty: 0,
        revenue: 0,
        margin: 0,
      };
      cur.qty += it.quantity;
      cur.revenue += it.unitSalePrice * it.quantity;
      cur.margin += (it.unitSalePrice - it.unitPurchasePrice) * it.quantity;
      productDemandMap.set(it.productId, cur);
    }

    const lowStockAlerts = enrichedProducts.filter((p) => p.stockQuantity <= p.lowStockThreshold);
    const pendingCashReconciliation = allOrders.filter(
      (o) => o.paymentMethod === 'cash_on_delivery' && o.cashCollectedXaf > 0 && !o.cashReconciled,
    );

    res.json({
      kpis: {
        totalRevenueXaf,
        grossMarginXaf,
        totalCostXaf,
        ordersCount: allOrders.length,
        activeDeliveriesCount: allOrders.filter((o) =>
          ['en_preparation', 'assignee_livreur', 'en_livraison'].includes(o.orderStatus),
        ).length,
        lowStockCount: lowStockAlerts.length,
        pendingCashXaf: pendingCashReconciliation.reduce((s, o) => s + o.cashCollectedXaf, 0),
      },
      topDemandedProducts: Array.from(productDemandMap.values()).sort((a, b) => b.qty - a.qty),
      lowStockAlerts,
      products: enrichedProducts,
      suppliers: allSuppliers,
      couriers: allCouriers,
      orders: allOrders.map((o) => ({
        ...o,
        items: allOrderItems.filter((i) => i.orderId === o.id),
      })),
      payments: allPayments,
      stockMovements: allMovements,
      supplyOrders: allSupplyOrders,
      promotions: allPromos,
      users: allUsers,
      auditLogs: allAudits,
    });
  } catch (error) {
    console.error('Admin overview failed:', error);
    res.status(500).json({ error: 'Impossible de charger le tableau de bord administrateur.' });
  }
});

app.post('/api/admin/products', requireAuth, requireRole(['admin']), async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const name = String(req.body?.name ?? '').trim();
    const sku = String(req.body?.sku ?? '').trim().toUpperCase();
    const category = String(req.body?.category ?? 'parfumerie').trim();
    const tier = String(req.body?.tier ?? 'accessible').trim();
    const description = String(req.body?.description ?? '').trim();
    const imageUrl =
      String(req.body?.imageUrl ?? '').trim() ||
      '/src/assets/images/product_parfum_elixir_1797168270825.jpg';
    const salePrice = Number(req.body?.salePrice);
    const purchasePrice = Number(req.body?.purchasePrice);
    const stockOrigin = String(req.body?.stockOrigin ?? 'stock_propre').trim();
    const supplierId = req.body?.supplierId ? Number(req.body.supplierId) : null;
    const stockQuantity = Number(req.body?.stockQuantity ?? 0);
    const lowStockThreshold = Number(req.body?.lowStockThreshold ?? 4);
    const hasVariants = Boolean(req.body?.hasVariants);
    const status = String(req.body?.status ?? 'published').trim();
    const variantsInput = Array.isArray(req.body?.variants) ? req.body.variants : [];

    if (!name || !sku || !description || !Number.isFinite(salePrice) || !Number.isFinite(purchasePrice)) {
      res.status(400).json({ error: 'Champs obligatoires manquants (nom, SKU, description, prix).' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const totalVariantQty =
        hasVariants && variantsInput.length > 0
          ? variantsInput.reduce((s: number, v: { stockQuantity?: number }) => s + Number(v.stockQuantity ?? 0), 0)
          : stockQuantity;

      const [prod] = await tx
        .insert(products)
        .values({
          sku,
          name,
          category,
          tier,
          description,
          imageUrl,
          gallery: [imageUrl],
          salePrice: Math.round(salePrice),
          purchasePrice: Math.round(purchasePrice),
          stockOrigin,
          supplierId,
          stockQuantity: Math.max(0, Math.round(totalVariantQty)),
          lowStockThreshold: Math.max(1, Math.round(lowStockThreshold)),
          hasVariants,
          supplierConfirmed: true,
          status,
        })
        .returning();

      if (hasVariants && variantsInput.length > 0) {
        await tx.insert(productVariants).values(
          variantsInput.map((v: { size?: string; color?: string; stockQuantity?: number }, idx: number) => ({
            productId: prod.id,
            sku: `${sku}-V${idx + 1}`,
            size: String(v.size ?? 'M').trim(),
            color: String(v.color ?? 'Standard').trim(),
            stockQuantity: Math.max(0, Number(v.stockQuantity ?? 0)),
            supplierConfirmed: true,
          })),
        );
      }

      if (totalVariantQty > 0) {
        await tx.insert(stockMovements).values({
          productId: prod.id,
          movementType: 'entree',
          quantityDelta: totalVariantQty,
          previousQty: 0,
          newQty: totalVariantQty,
          reason: 'Création fiche produit',
          referenceCode: sku,
          performedByEmail: me.email,
        });
      }

      await tx.insert(auditLogs).values({
        actorEmail: me.email,
        actorRole: me.role,
        action: 'CREATE_PRODUCT',
        targetEntity: sku,
        details: `Création produit ${name} (${salePrice} FCFA)`,
      });

      return prod;
    });

    res.status(201).json({ product: created });
  } catch (error) {
    console.error('Create product failed:', error);
    res.status(500).json({ error: 'Erreur lors de la création du produit (vérifiez que le SKU est unique).' });
  }
});

app.patch('/api/admin/products/:id', requireAuth, requireRole(['admin']), async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID produit invalide.' });
      return;
    }

    const existing = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }

    const cur = existing[0];
    const salePrice = req.body?.salePrice !== undefined ? Number(req.body.salePrice) : cur.salePrice;
    const purchasePrice = req.body?.purchasePrice !== undefined ? Number(req.body.purchasePrice) : cur.purchasePrice;
    const status = req.body?.status ? String(req.body.status) : cur.status;
    const stockOrigin = req.body?.stockOrigin ? String(req.body.stockOrigin) : cur.stockOrigin;
    const supplierConfirmed =
      req.body?.supplierConfirmed !== undefined ? Boolean(req.body.supplierConfirmed) : cur.supplierConfirmed;

    const [updated] = await db
      .update(products)
      .set({ salePrice, purchasePrice, status, stockOrigin, supplierConfirmed })
      .where(eq(products.id, id))
      .returning();

    await db.insert(auditLogs).values({
      actorEmail: me.email,
      actorRole: me.role,
      action: 'UPDATE_PRODUCT',
      targetEntity: cur.sku,
      details: `MAJ prix vente ${salePrice} FCFA / statut ${status}`,
    });

    res.json({ product: updated });
  } catch (error) {
    console.error('Update product failed:', error);
    res.status(500).json({ error: 'Erreur lors de la mise à jour du produit.' });
  }
});

app.post('/api/admin/stock/adjust', requireAuth, requireRole(['admin']), async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const productId = Number(req.body?.productId);
    const variantId = req.body?.variantId ? Number(req.body.variantId) : null;
    const movementType = String(req.body?.movementType ?? 'entree').trim();
    const quantityDelta = Number(req.body?.quantityDelta);
    const reason = String(req.body?.reason ?? 'Ajustement manuel').trim();

    if (
      !Number.isInteger(productId) ||
      !Number.isInteger(quantityDelta) ||
      quantityDelta === 0 ||
      !['entree', 'inventaire', 'retour', 'approvisionnement_fournisseur'].includes(movementType)
    ) {
      res.status(400).json({ error: 'Paramètres de mouvement de stock invalides.' });
      return;
    }

    await db.transaction(async (tx) => {
      const prodRows = await tx.select().from(products).where(eq(products.id, productId)).limit(1);
      if (prodRows.length === 0) throw new Error('NOT_FOUND');
      const prod = prodRows[0];

      if (variantId) {
        const varRows = await tx
          .select()
          .from(productVariants)
          .where(and(eq(productVariants.id, variantId), eq(productVariants.productId, productId)))
          .limit(1);
        if (varRows.length === 0) throw new Error('NOT_FOUND');
        const v = varRows[0];
        const nextVarQty = Math.max(0, v.stockQuantity + quantityDelta);
        await tx
          .update(productVariants)
          .set({ stockQuantity: nextVarQty })
          .where(eq(productVariants.id, v.id));

        const nextProdQty = Math.max(0, prod.stockQuantity + (nextVarQty - v.stockQuantity));
        await tx.update(products).set({ stockQuantity: nextProdQty }).where(eq(products.id, prod.id));

        await tx.insert(stockMovements).values({
          productId: prod.id,
          variantId: v.id,
          movementType,
          quantityDelta: nextVarQty - v.stockQuantity,
          previousQty: v.stockQuantity,
          newQty: nextVarQty,
          reason,
          referenceCode: v.sku,
          performedByEmail: me.email,
        });
      } else {
        const nextQty = Math.max(0, prod.stockQuantity + quantityDelta);
        await tx.update(products).set({ stockQuantity: nextQty }).where(eq(products.id, prod.id));

        await tx.insert(stockMovements).values({
          productId: prod.id,
          variantId: null,
          movementType,
          quantityDelta: nextQty - prod.stockQuantity,
          previousQty: prod.stockQuantity,
          newQty: nextQty,
          reason,
          referenceCode: prod.sku,
          performedByEmail: me.email,
        });
      }
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Stock adjust failed:', error);
    res.status(500).json({ error: 'Erreur lors de la mise à jour du stock.' });
  }
});

app.post('/api/admin/orders/:id/status', requireAuth, requireRole(['admin']), async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const orderId = Number(req.params.id);
    const orderStatus = String(req.body?.orderStatus ?? '').trim();
    const courierId = req.body?.courierId ? Number(req.body.courierId) : null;
    const note = String(req.body?.note ?? '').trim();

    if (!Number.isInteger(orderId) || !orderStatus) {
      res.status(400).json({ error: 'Paramètres invalides.' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const rows = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (rows.length === 0) throw new Error('NOT_FOUND');
      const cur = rows[0];

      let courierLabel = '';
      if (courierId) {
        const cRows = await tx.select().from(couriers).where(eq(couriers.id, courierId)).limit(1);
        if (cRows.length > 0) courierLabel = ` (${cRows[0].fullName})`;
      }

      if (orderStatus === 'annulee' && cur.orderStatus !== 'annulee') {
        const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, cur.id));
        for (const it of items) {
          const prodRows = await tx.select().from(products).where(eq(products.id, it.productId)).limit(1);
          if (prodRows.length > 0) {
            const p = prodRows[0];
            await tx
              .update(products)
              .set({ stockQuantity: p.stockQuantity + it.quantity })
              .where(eq(products.id, p.id));
            if (it.variantId) {
              await tx
                .update(productVariants)
                .set({ stockQuantity: sql`${productVariants.stockQuantity} + ${it.quantity}` })
                .where(eq(productVariants.id, it.variantId));
            }
            await tx.insert(stockMovements).values({
              productId: p.id,
              variantId: it.variantId,
              movementType: 'retour',
              quantityDelta: it.quantity,
              previousQty: p.stockQuantity,
              newQty: p.stockQuantity + it.quantity,
              reason: `Annulation commande ${cur.orderNumber}`,
              referenceCode: cur.orderNumber,
              performedByEmail: me.email,
            });
          }
        }
      }

      const [nextOrder] = await tx
        .update(orders)
        .set({
          orderStatus,
          courierId: courierId ?? cur.courierId,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, cur.id))
        .returning();

      await tx.insert(orderEvents).values({
        orderId: cur.id,
        status: orderStatus,
        note: note || `Statut mis à jour : ${orderStatus}${courierLabel}`,
        actorRole: 'admin',
      });

      await tx.insert(auditLogs).values({
        actorEmail: me.email,
        actorRole: me.role,
        action: 'UPDATE_ORDER_STATUS',
        targetEntity: cur.orderNumber,
        details: `Statut -> ${orderStatus}${courierLabel}`,
      });

      return nextOrder;
    });

    res.json({ order: updated });
  } catch (error) {
    console.error('Admin order status failed:', error);
    res.status(500).json({ error: 'Impossible de mettre à jour la commande.' });
  }
});

app.post('/api/admin/orders/:id/reconcile-cash', requireAuth, requireRole(['admin']), async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId)) {
      res.status(400).json({ error: 'ID commande invalide.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const rows = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (rows.length === 0) throw new Error('NOT_FOUND');
      const cur = rows[0];

      if (cur.cashReconciled) {
        return cur;
      }

      const [updated] = await tx
        .update(orders)
        .set({
          cashReconciled: true,
          paymentStatus: 'rapproche',
          orderStatus: 'cloturee',
          updatedAt: new Date(),
        })
        .where(eq(orders.id, cur.id))
        .returning();

      if (cur.courierId && cur.cashCollectedXaf > 0) {
        await tx
          .update(couriers)
          .set({
            cashHeldXaf: sql`GREATEST(0, ${couriers.cashHeldXaf} - ${cur.cashCollectedXaf})`,
          })
          .where(eq(couriers.id, cur.courierId));
      }

      await tx
        .update(payments)
        .set({ status: 'reconciled', reconciledAt: new Date() })
        .where(eq(payments.orderId, cur.id));

      await tx.insert(orderEvents).values({
        orderId: cur.id,
        status: 'cloturee',
        note: `Espèces rapprochées en caisse (${cur.cashCollectedXaf.toLocaleString('fr-FR')} FCFA) — commande clôturée.`,
        actorRole: 'admin',
      });

      await tx.insert(auditLogs).values({
        actorEmail: me.email,
        actorRole: me.role,
        action: 'RECONCILE_COD_CASH',
        targetEntity: cur.orderNumber,
        details: `Rapprochement caisse ${cur.cashCollectedXaf} FCFA`,
      });

      return updated;
    });

    res.json({ order: result });
  } catch (error) {
    console.error('Reconcile cash failed:', error);
    res.status(500).json({ error: 'Erreur lors du rapprochement de caisse.' });
  }
});

app.post('/api/admin/suppliers', requireAuth, requireRole(['admin']), async (req: AuthRequest, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const contactName = String(req.body?.contactName ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const email = String(req.body?.email ?? '').trim();
    const city = String(req.body?.city ?? 'Yaoundé').trim();
    const leadTimeDays = Number(req.body?.leadTimeDays ?? 3);

    if (!name || !contactName || !phone) {
      res.status(400).json({ error: 'Nom, contact et téléphone requis.' });
      return;
    }

    const [created] = await db
      .insert(suppliers)
      .values({ name, contactName, phone, email, city, leadTimeDays })
      .returning();
    res.status(201).json({ supplier: created });
  } catch (error) {
    console.error('Create supplier failed:', error);
    res.status(500).json({ error: 'Impossible de créer le fournisseur.' });
  }
});

app.post('/api/admin/supply-orders', requireAuth, requireRole(['admin']), async (req: AuthRequest, res) => {
  try {
    const supplierId = Number(req.body?.supplierId);
    const productId = Number(req.body?.productId);
    const quantityOrdered = Number(req.body?.quantityOrdered);
    const unitPurchasePrice = Number(req.body?.unitPurchasePrice);
    const expectedLeadDays = Number(req.body?.expectedLeadDays ?? 3);
    const notes = String(req.body?.notes ?? '').trim();

    if (!Number.isInteger(supplierId) || !Number.isInteger(productId) || quantityOrdered <= 0) {
      res.status(400).json({ error: 'Données d’approvisionnement invalides.' });
      return;
    }

    const [created] = await db
      .insert(supplyOrders)
      .values({
        supplierId,
        productId,
        quantityOrdered,
        unitPurchasePrice,
        expectedLeadDays,
        notes,
        status: 'en_attente',
      })
      .returning();

    res.status(201).json({ supplyOrder: created });
  } catch (error) {
    console.error('Create supply order failed:', error);
    res.status(500).json({ error: 'Impossible de créer la commande d’approvisionnement.' });
  }
});

app.post('/api/admin/couriers', requireAuth, requireRole(['admin']), async (req: AuthRequest, res) => {
  try {
    const fullName = String(req.body?.fullName ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const vehicleType = String(req.body?.vehicleType ?? 'Moto Livraison').trim();
    const zoneAssigned = String(req.body?.zoneAssigned ?? 'Yaoundé Centre').trim();

    if (!fullName || !phone) {
      res.status(400).json({ error: 'Nom et téléphone requis.' });
      return;
    }

    const [created] = await db
      .insert(couriers)
      .values({ fullName, phone, vehicleType, zoneAssigned })
      .returning();
    res.status(201).json({ courier: created });
  } catch (error) {
    console.error('Create courier failed:', error);
    res.status(500).json({ error: 'Impossible d’enregistrer le livreur.' });
  }
});

app.post('/api/admin/promotions', requireAuth, requireRole(['admin']), async (req: AuthRequest, res) => {
  try {
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    const description = String(req.body?.description ?? '').trim();
    const discountType = String(req.body?.discountType ?? 'percent');
    const discountValue = Number(req.body?.discountValue);
    const minOrderXaf = Number(req.body?.minOrderXaf ?? 0);

    if (!code || !description || discountValue <= 0) {
      res.status(400).json({ error: 'Code, description et valeur requis.' });
      return;
    }

    const [created] = await db
      .insert(promotions)
      .values({ code, description, discountType, discountValue, minOrderXaf })
      .returning();
    res.status(201).json({ promotion: created });
  } catch (error) {
    console.error('Create promotion failed:', error);
    res.status(500).json({ error: 'Impossible de créer le code promotionnel.' });
  }
});

app.patch('/api/admin/users/:id/role', requireAuth, requireRole(['admin']), async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const targetId = Number(req.params.id);
    const role = String(req.body?.role ?? '').trim();
    const supplierId = req.body?.supplierId ? Number(req.body.supplierId) : null;

    if (!['client', 'admin', 'fournisseur', 'livreur'].includes(role)) {
      res.status(400).json({ error: 'Rôle invalide.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({ role, supplierId })
      .where(eq(users.id, targetId))
      .returning();

    await db.insert(auditLogs).values({
      actorEmail: me.email,
      actorRole: me.role,
      action: 'UPDATE_USER_ROLE',
      targetEntity: updated.email,
      details: `Rôle attribué : ${role}`,
    });

    res.json({ user: updated });
  } catch (error) {
    console.error('Update user role failed:', error);
    res.status(500).json({ error: 'Impossible de modifier le rôle utilisateur.' });
  }
});

// ============================================================================
// SUPPLIER SPACE
// ============================================================================

app.get('/api/supplier/portal', requireAuth, requireRole(['fournisseur', 'admin']), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const me = req.dbUser!;
    const [allSuppliers, allProducts, allVariants, allSupplyOrders] = await Promise.all([
      db.select().from(suppliers).orderBy(suppliers.id),
      db.select().from(products).orderBy(products.id),
      db.select().from(productVariants).orderBy(productVariants.id),
      db.select().from(supplyOrders).orderBy(desc(supplyOrders.createdAt)),
    ]);

    const scopedSupplierId = me.role === 'fournisseur' ? me.supplierId : null;
    const filteredProducts = scopedSupplierId
      ? allProducts.filter((p) => p.supplierId === scopedSupplierId)
      : allProducts;
    const filteredSupplyOrders = scopedSupplierId
      ? allSupplyOrders.filter((so) => so.supplierId === scopedSupplierId)
      : allSupplyOrders;

    res.json({
      suppliers: allSuppliers,
      products: filteredProducts.map((p) => ({
        ...p,
        variants: allVariants.filter((v) => v.productId === p.id),
      })),
      supplyOrders: filteredSupplyOrders,
    });
  } catch (error) {
    console.error('Supplier portal error:', error);
    res.status(500).json({ error: 'Impossible de charger l’espace fournisseur.' });
  }
});

app.patch('/api/supplier/products/:id', requireAuth, requireRole(['fournisseur', 'admin']), async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const productId = Number(req.params.id);
    const rows = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (rows.length === 0) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    const prod = rows[0];
    if (me.role === 'fournisseur' && me.supplierId && prod.supplierId !== me.supplierId) {
      res.status(403).json({ error: 'Produit rattaché à un autre fournisseur.' });
      return;
    }

    const supplierConfirmed =
      req.body?.supplierConfirmed !== undefined ? Boolean(req.body.supplierConfirmed) : prod.supplierConfirmed;
    const stockQuantity =
      req.body?.stockQuantity !== undefined ? Math.max(0, Number(req.body.stockQuantity)) : prod.stockQuantity;
    const purchasePrice =
      req.body?.purchasePrice !== undefined ? Math.max(0, Number(req.body.purchasePrice)) : prod.purchasePrice;

    const [updated] = await db
      .update(products)
      .set({ supplierConfirmed, stockQuantity, purchasePrice })
      .where(eq(products.id, prod.id))
      .returning();

    res.json({ product: updated });
  } catch (error) {
    console.error('Supplier update product failed:', error);
    res.status(500).json({ error: 'Erreur lors de la déclaration fournisseur.' });
  }
});

app.patch('/api/supplier/supply-orders/:id', requireAuth, requireRole(['fournisseur', 'admin']), async (req: AuthRequest, res) => {
  try {
    const me = req.dbUser!;
    const id = Number(req.params.id);
    const status = String(req.body?.status ?? '').trim();

    if (!['confirme_fournisseur', 'recu', 'annule'].includes(status)) {
      res.status(400).json({ error: 'Statut d’approvisionnement invalide.' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const rows = await tx.select().from(supplyOrders).where(eq(supplyOrders.id, id)).limit(1);
      if (rows.length === 0) throw new Error('NOT_FOUND');
      const so = rows[0];

      if (me.role === 'fournisseur' && me.supplierId && so.supplierId !== me.supplierId) {
        throw new Error('FORBIDDEN');
      }

      const [nextSo] = await tx
        .update(supplyOrders)
        .set({ status })
        .where(eq(supplyOrders.id, so.id))
        .returning();

      if (status === 'recu' && so.status !== 'recu') {
        const prodRows = await tx.select().from(products).where(eq(products.id, so.productId)).limit(1);
        if (prodRows.length > 0) {
          const p = prodRows[0];
          await tx
            .update(products)
            .set({ stockQuantity: p.stockQuantity + so.quantityOrdered, supplierConfirmed: true })
            .where(eq(products.id, p.id));

          await tx.insert(stockMovements).values({
            productId: p.id,
            movementType: 'approvisionnement_fournisseur',
            quantityDelta: so.quantityOrdered,
            previousQty: p.stockQuantity,
            newQty: p.stockQuantity + so.quantityOrdered,
            reason: `Réception approvisionnement fournisseur #${so.id}`,
            referenceCode: `SUP-${so.id}`,
            performedByEmail: me.email,
          });
        }
      }

      return nextSo;
    });

    res.json({ supplyOrder: updated });
  } catch (error) {
    console.error('Update supply order failed:', error);
    res.status(500).json({ error: 'Impossible de mettre à jour la demande d’approvisionnement.' });
  }
});

// ============================================================================
// COURIER SPACE (STRICT PII MINIMIZATION)
// ============================================================================

app.get('/api/courier/missions', requireAuth, requireRole(['livreur', 'admin']), async (_req, res) => {
  try {
    await ensureSeeded();
    const [allCouriers, allOrders, allItems] = await Promise.all([
      db.select().from(couriers).orderBy(couriers.id),
      db
        .select()
        .from(orders)
        .where(
          inArray(orders.orderStatus, [
            'assignee_livreur',
            'en_livraison',
            'livree',
            'echec_livraison',
            'cloturee',
          ]),
        )
        .orderBy(desc(orders.updatedAt)),
      db.select().from(orderItems),
    ]);

    // Strictly scoped mission payload: no email, no purchase prices, no customer history
    const missions = allOrders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      deliveryZone: o.deliveryZone,
      deliveryAddress: o.deliveryAddress,
      deliveryLandmark: o.deliveryLandmark,
      totalXaf: o.totalXaf,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      orderStatus: o.orderStatus,
      courierId: o.courierId,
      deliveryProofNote: o.deliveryProofNote,
      failureReason: o.failureReason,
      cashCollectedXaf: o.cashCollectedXaf,
      cashReconciled: o.cashReconciled,
      updatedAt: o.updatedAt,
      itemsSummary: allItems
        .filter((i) => i.orderId === o.id)
        .map((i) => `${i.quantity}× ${i.productName} (${i.variantLabel})`),
    }));

    res.json({ couriers: allCouriers, missions });
  } catch (error) {
    console.error('Courier missions error:', error);
    res.status(500).json({ error: 'Impossible de charger les missions de livraison.' });
  }
});

app.patch('/api/courier/missions/:id', requireAuth, requireRole(['livreur', 'admin']), async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    const nextStatus = String(req.body?.orderStatus ?? '').trim();
    const deliveryProofNote = String(req.body?.deliveryProofNote ?? '').trim();
    const failureReason = String(req.body?.failureReason ?? '').trim();

    if (!['en_livraison', 'livree', 'echec_livraison'].includes(nextStatus)) {
      res.status(400).json({ error: 'Statut livreur non autorisé.' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const rows = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (rows.length === 0) throw new Error('NOT_FOUND');
      const cur = rows[0];

      let paymentStatus = cur.paymentStatus;
      let cashCollectedXaf = cur.cashCollectedXaf;

      if (nextStatus === 'livree' && cur.paymentMethod === 'cash_on_delivery' && cur.cashCollectedXaf === 0) {
        cashCollectedXaf = cur.totalXaf;
        paymentStatus = 'collecte_livreur';
        if (cur.courierId) {
          await tx
            .update(couriers)
            .set({ cashHeldXaf: sql`${couriers.cashHeldXaf} + ${cur.totalXaf}` })
            .where(eq(couriers.id, cur.courierId));
        }
      }

      const [nextOrder] = await tx
        .update(orders)
        .set({
          orderStatus: nextStatus,
          paymentStatus,
          cashCollectedXaf,
          deliveryProofNote: deliveryProofNote || cur.deliveryProofNote,
          failureReason: failureReason || cur.failureReason,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, cur.id))
        .returning();

      await tx.insert(orderEvents).values({
        orderId: cur.id,
        status: nextStatus,
        note:
          nextStatus === 'livree'
            ? `Colis remis au client${deliveryProofNote ? ` (${deliveryProofNote})` : ''}${
                cashCollectedXaf > 0 ? ` — ${cashCollectedXaf.toLocaleString('fr-FR')} FCFA encaissés.` : '.'
              }`
            : nextStatus === 'echec_livraison'
              ? `Échec de livraison : ${failureReason || 'Client indisponible'}`
              : 'Livreur en route vers le point de livraison.',
        actorRole: 'livreur',
      });

      return nextOrder;
    });

    res.json({ mission: updated });
  } catch (error) {
    console.error('Courier mission update failed:', error);
    res.status(500).json({ error: 'Impossible de mettre à jour la mission.' });
  }
});

// ============================================================================
// VITE / STATIC SPA SERVING (PORT 3000)
// ============================================================================

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`NICAISE.A server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

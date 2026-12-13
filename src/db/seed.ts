import { count } from 'drizzle-orm';
import { db } from './index.ts';
import {
  couriers,
  deliveryZones,
  products,
  productVariants,
  promotions,
  stockMovements,
  suppliers,
  supplyOrders,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const [{ value: existingProducts }] = await db.select({ value: count() }).from(products);
  if (Number(existingProducts) > 0) {
    return;
  }

  const insertedSuppliers = await db
    .insert(suppliers)
    .values([
      {
        name: 'Maison Ébène Parfums',
        contactName: 'Clarisse Ndi',
        phone: '+237 677 41 20 88',
        email: 'appro@maisonebene.cm',
        city: 'Douala',
        leadTimeDays: 2,
        notes: 'Distributeur officiel fragrances orientales, ambrées et coffrets cadeaux.',
      },
      {
        name: 'Atelier Kmer Couture',
        contactName: 'Hervé Fotso',
        phone: '+237 699 54 19 03',
        email: 'production@kmercouture.cm',
        city: 'Yaoundé',
        leadTimeDays: 4,
        notes: 'Prêt-à-porter lin, soie et coupes tailleur confectionnés à Yaoundé.',
      },
      {
        name: 'Comptoir Horloger & Or Bastos',
        contactName: 'Mireille Tchoumi',
        phone: '+237 655 82 40 15',
        email: 'comptoir@horlogeriebastos.cm',
        city: 'Yaoundé',
        leadTimeDays: 3,
        notes: 'Montres de précision, plaqué or 18k et maroquinerie sélective.',
      },
    ])
    .returning();

  const sParfum = insertedSuppliers[0];
  const sCouture = insertedSuppliers[1];
  const sHorlogerie = insertedSuppliers[2];

  const imgParfum = '/src/assets/images/product_parfum_elixir_1797168270825.jpg';
  const imgBijoux = '/src/assets/images/product_bijoux_or_1797168271197.jpg';
  const imgMontre = '/src/assets/images/product_horlogerie_montre_1797168270642.jpg';
  const imgMode = '/src/assets/images/product_mode_couture_1797168272423.jpg';
  const imgBeaute = '/src/assets/images/product_beaute_coffret_1797168270995.jpg';
  const imgHero = '/src/assets/images/hero_nicaisa_atelier_1797168271407.jpg';

  const seededProducts = await db
    .insert(products)
    .values([
      {
        sku: 'NCA-PAR-001',
        name: 'Ambre Impérial — Eau de Parfum 100 ml',
        category: 'parfumerie',
        tier: 'premium',
        description:
          'Flacon facetté en verre ambré et bouchon en laiton brossé. Notes de tête bergamote et poivre rose, cœur ambre chaud et fève tonka, fond musc boisé longue tenue adapté au climat tropical.',
        imageUrl: imgParfum,
        gallery: [imgParfum, imgHero],
        salePrice: 48000,
        purchasePrice: 27500,
        stockOrigin: 'stock_propre',
        supplierId: sParfum.id,
        stockQuantity: 18,
        lowStockThreshold: 4,
        hasVariants: false,
        supplierConfirmed: true,
        status: 'published',
        featured: true,
      },
      {
        sku: 'NCA-PAR-002',
        name: 'Brume Soyeuse Néroli & Vanille 150 ml',
        category: 'parfumerie',
        tier: 'accessible',
        description:
          'Brume parfumée légère pour le corps et les cheveux, idéale au quotidien à Yaoundé. Sillage floral solaire et frais sans alcool desséchant.',
        imageUrl: imgHero,
        gallery: [imgHero, imgParfum],
        salePrice: 14500,
        purchasePrice: 7800,
        stockOrigin: 'stock_propre',
        supplierId: sParfum.id,
        stockQuantity: 26,
        lowStockThreshold: 5,
        hasVariants: false,
        supplierConfirmed: true,
        status: 'published',
        featured: false,
      },
      {
        sku: 'NCA-PAR-003',
        name: 'Coffret Duo Signature Homme & Femme',
        category: 'parfumerie',
        tier: 'premium',
        description:
          'Deux flacons spray 50 ml présentés dans un écrin lin crème : Bois d’Oud Intense pour lui et Jasmin Ambré pour elle.',
        imageUrl: imgParfum,
        gallery: [imgParfum, imgBeaute],
        salePrice: 62000,
        purchasePrice: 36000,
        stockOrigin: 'stock_fournisseur',
        supplierId: sParfum.id,
        stockQuantity: 9,
        lowStockThreshold: 3,
        hasVariants: false,
        supplierConfirmed: true,
        status: 'published',
        featured: true,
      },
      {
        sku: 'NCA-BIJ-001',
        name: 'Parure Solaire — Collier Médaillon & Gourmette 18k',
        category: 'bijouterie',
        tier: 'premium',
        description:
          'Acier inoxydable doré à l’or fin 18 carats, résistant à l’humidité et à l’eau. Comprend une gourmette maille cubaine et un collier médaillon gravé.',
        imageUrl: imgBijoux,
        gallery: [imgBijoux],
        salePrice: 34000,
        purchasePrice: 17500,
        stockOrigin: 'stock_propre',
        supplierId: sHorlogerie.id,
        stockQuantity: 14,
        lowStockThreshold: 3,
        hasVariants: false,
        supplierConfirmed: true,
        status: 'published',
        featured: true,
      },
      {
        sku: 'NCA-BIJ-002',
        name: 'Bague Chevalière Minimaliste Or Champagne',
        category: 'bijouterie',
        tier: 'accessible',
        description:
          'Anneau poli miroir en plaqué or durable avec profil ergonomique. Convient aux tenues de ville et de cérémonie.',
        imageUrl: imgBijoux,
        gallery: [imgBijoux],
        salePrice: 16500,
        purchasePrice: 8200,
        stockOrigin: 'stock_propre',
        supplierId: sHorlogerie.id,
        stockQuantity: 11,
        lowStockThreshold: 4,
        hasVariants: false,
        supplierConfirmed: true,
        status: 'published',
        featured: false,
      },
      {
        sku: 'NCA-HOR-001',
        name: 'Montre Aeterna Chronographe Cadran Obsidienne',
        category: 'horlogerie',
        tier: 'premium',
        description:
          'Boîtier 40 mm finition or champagne, verre saphir traité antireflet, mouvement quartz suisse haute précision et bracelet cuir pleine fleur surpiqué.',
        imageUrl: imgMontre,
        gallery: [imgMontre, imgHero],
        salePrice: 85000,
        purchasePrice: 49000,
        stockOrigin: 'stock_propre',
        supplierId: sHorlogerie.id,
        stockQuantity: 7,
        lowStockThreshold: 2,
        hasVariants: false,
        supplierConfirmed: true,
        status: 'published',
        featured: true,
      },
      {
        sku: 'NCA-HOR-002',
        name: 'Montre Femme Cadran Nacré Maille Milanaise',
        category: 'horlogerie',
        tier: 'accessible',
        description:
          'Boîtier fin 32 mm, bracelet ajustable en maille acier dorée et index minimalistes. Élégance discrète pour le bureau et les soirées.',
        imageUrl: imgMontre,
        gallery: [imgMontre],
        salePrice: 39500,
        purchasePrice: 21500,
        stockOrigin: 'stock_fournisseur',
        supplierId: sHorlogerie.id,
        stockQuantity: 8,
        lowStockThreshold: 3,
        hasVariants: false,
        supplierConfirmed: true,
        status: 'published',
        featured: false,
      },
      {
        sku: 'NCA-FEM-001',
        name: 'Ensemble Tailleur Lin & Soie Ivoire',
        category: 'vetements_femme',
        tier: 'premium',
        description:
          'Veste croisée fluide et pantalon taille haute coupe droite en lin lavé respirant. Finitions intérieures gansées, confection locale de précision.',
        imageUrl: imgMode,
        gallery: [imgMode],
        salePrice: 54000,
        purchasePrice: 31000,
        stockOrigin: 'stock_propre',
        supplierId: sCouture.id,
        stockQuantity: 15,
        lowStockThreshold: 4,
        hasVariants: true,
        supplierConfirmed: true,
        status: 'published',
        featured: true,
      },
      {
        sku: 'NCA-FEM-002',
        name: 'Robe Midi Drapée Coton Satiné',
        category: 'vetements_femme',
        tier: 'accessible',
        description:
          'Coupe portefeuille flatteuse avec ceinture nouée et manches légèrement bouffantes. Tissu léger agréable toute la journée.',
        imageUrl: imgMode,
        gallery: [imgMode],
        salePrice: 28500,
        purchasePrice: 15000,
        stockOrigin: 'stock_fournisseur',
        supplierId: sCouture.id,
        stockQuantity: 12,
        lowStockThreshold: 3,
        hasVariants: true,
        supplierConfirmed: true,
        status: 'published',
        featured: false,
      },
      {
        sku: 'NCA-HOM-001',
        name: 'Chemise Popeline Structurée Col Italien',
        category: 'vetements_homme',
        tier: 'accessible',
        description:
          'Coton peigné double retors infroissable, coupe ajustée contemporaine et boutons en nacre véritable. Indispensable du vestiaire masculin.',
        imageUrl: imgMode,
        gallery: [imgMode],
        salePrice: 24000,
        purchasePrice: 12500,
        stockOrigin: 'stock_propre',
        supplierId: sCouture.id,
        stockQuantity: 20,
        lowStockThreshold: 5,
        hasVariants: true,
        supplierConfirmed: true,
        status: 'published',
        featured: false,
      },
      {
        sku: 'NCA-HOM-002',
        name: 'Costume Deux-Pièces Coupe Tailleur Anthracite',
        category: 'vetements_homme',
        tier: 'premium',
        description:
          'Laine froide respirante et doublure viscose, épaule naturelle et pantalon à plis. Livré avec housse de protection.',
        imageUrl: imgMode,
        gallery: [imgMode],
        salePrice: 115000,
        purchasePrice: 68000,
        stockOrigin: 'stock_fournisseur',
        supplierId: sCouture.id,
        stockQuantity: 6,
        lowStockThreshold: 2,
        hasVariants: true,
        supplierConfirmed: true,
        status: 'published',
        featured: true,
      },
      {
        sku: 'NCA-ACC-001',
        name: 'Sac Structuré Cuir Grainé Camel',
        category: 'accessoires',
        tier: 'premium',
        description:
          'Cuir de veau grainé pleine fleur, fermoir laiton doré et bandoulière amovible. Contient aisément téléphone, portefeuille et flacon de poche.',
        imageUrl: imgHero,
        gallery: [imgHero],
        salePrice: 68000,
        purchasePrice: 39000,
        stockOrigin: 'stock_propre',
        supplierId: sHorlogerie.id,
        stockQuantity: 8,
        lowStockThreshold: 3,
        hasVariants: false,
        supplierConfirmed: true,
        status: 'published',
        featured: true,
      },
      {
        sku: 'NCA-ACC-002',
        name: 'Lunettes Solaires Acétate Écaille',
        category: 'accessoires',
        tier: 'accessible',
        description:
          'Monture acétate sculptée à la main, verres polarisés UV400 teinte ambre fumé et étui rigide en lin.',
        imageUrl: imgBeaute,
        gallery: [imgBeaute],
        salePrice: 22000,
        purchasePrice: 10500,
        stockOrigin: 'stock_propre',
        supplierId: sHorlogerie.id,
        stockQuantity: 15,
        lowStockThreshold: 4,
        hasVariants: false,
        supplierConfirmed: true,
        status: 'published',
        featured: false,
      },
      {
        sku: 'NCA-BEA-001',
        name: 'Coffret Éclat Botanique — Sérum & Lunettes',
        category: 'beaute_cadeaux',
        tier: 'premium',
        description:
          'Coffret cadeau signature réunissant notre huile visage revitalisante au moringa et baobab (50 ml) et nos lunettes solaires écaille dans un écrin lin.',
        imageUrl: imgBeaute,
        gallery: [imgBeaute, imgParfum],
        salePrice: 42000,
        purchasePrice: 23000,
        stockOrigin: 'stock_propre',
        supplierId: sParfum.id,
        stockQuantity: 10,
        lowStockThreshold: 3,
        hasVariants: false,
        supplierConfirmed: true,
        status: 'published',
        featured: true,
      },
    ])
    .returning();

  // Add clothing variants (size + color + per-variant stock)
  const fem1 = seededProducts.find((p) => p.sku === 'NCA-FEM-001')!;
  const fem2 = seededProducts.find((p) => p.sku === 'NCA-FEM-002')!;
  const hom1 = seededProducts.find((p) => p.sku === 'NCA-HOM-001')!;
  const hom2 = seededProducts.find((p) => p.sku === 'NCA-HOM-002')!;

  await db.insert(productVariants).values([
    { productId: fem1.id, sku: 'NCA-FEM-001-S-IV', size: 'S', color: 'Ivoire', stockQuantity: 4, supplierConfirmed: true },
    { productId: fem1.id, sku: 'NCA-FEM-001-M-IV', size: 'M', color: 'Ivoire', stockQuantity: 6, supplierConfirmed: true },
    { productId: fem1.id, sku: 'NCA-FEM-001-L-SA', size: 'L', color: 'Sable', stockQuantity: 5, supplierConfirmed: true },
    { productId: fem2.id, sku: 'NCA-FEM-002-S-TE', size: 'S', color: 'Terracotta', stockQuantity: 4, supplierConfirmed: true },
    { productId: fem2.id, sku: 'NCA-FEM-002-M-NO', size: 'M', color: 'Noir Ébène', stockQuantity: 5, supplierConfirmed: true },
    { productId: fem2.id, sku: 'NCA-FEM-002-L-NO', size: 'L', color: 'Noir Ébène', stockQuantity: 3, supplierConfirmed: true },
    { productId: hom1.id, sku: 'NCA-HOM-001-M-BL', size: 'M', color: 'Blanc Pur', stockQuantity: 8, supplierConfirmed: true },
    { productId: hom1.id, sku: 'NCA-HOM-001-L-BL', size: 'L', color: 'Blanc Pur', stockQuantity: 7, supplierConfirmed: true },
    { productId: hom1.id, sku: 'NCA-HOM-001-XL-BE', size: 'XL', color: 'Beige Lin', stockQuantity: 5, supplierConfirmed: true },
    { productId: hom2.id, sku: 'NCA-HOM-002-48-AN', size: '48', color: 'Anthracite', stockQuantity: 3, supplierConfirmed: true },
    { productId: hom2.id, sku: 'NCA-HOM-002-50-AN', size: '50', color: 'Anthracite', stockQuantity: 3, supplierConfirmed: true },
  ]);

  // Seed initial stock movements
  await db.insert(stockMovements).values(
    seededProducts.slice(0, 6).map((p) => ({
      productId: p.id,
      movementType: 'entree',
      quantityDelta: p.stockQuantity,
      previousQty: 0,
      newQty: p.stockQuantity,
      reason: 'Dotation initiale catalogue Yaoundé V1.0',
      referenceCode: `INIT-${p.sku}`,
      performedByEmail: 'system@nicaise.cm',
    })),
  );

  // Seed Yaoundé & Cameroon delivery zones
  await db.insert(deliveryZones).values([
    { city: 'Yaoundé', zoneName: 'Bastos / Nlongkak / Dragages', feeXaf: 1500, estimatedMinutes: 35 },
    { city: 'Yaoundé', zoneName: 'Centre-Ville / Messa / Hippodrome', feeXaf: 1500, estimatedMinutes: 40 },
    { city: 'Yaoundé', zoneName: 'Essos / Mvog-Ada / Kondengui', feeXaf: 2000, estimatedMinutes: 50 },
    { city: 'Yaoundé', zoneName: 'Biyem-Assi / Mendong / Ngoa-Ekellé', feeXaf: 2000, estimatedMinutes: 55 },
    { city: 'Yaoundé', zoneName: 'Omnisport / Ngousso / Etoa-Meki', feeXaf: 2000, estimatedMinutes: 50 },
    { city: 'Yaoundé', zoneName: 'Mvan / Nsam / Odza', feeXaf: 2500, estimatedMinutes: 65 },
    { city: 'Douala (Interurbain)', zoneName: 'Agence Bonanjo / Akwa (24h)', feeXaf: 3500, estimatedMinutes: 1440 },
  ]);

  // Seed internal salaried couriers
  await db.insert(couriers).values([
    {
      fullName: 'Jean-Claude Mbarga',
      phone: '+237 678 12 44 90',
      vehicleType: 'Moto Livraison Pro',
      zoneAssigned: 'Bastos / Centre-Ville / Nlongkak',
      cashHeldXaf: 0,
    },
    {
      fullName: 'Stéphane Ondoa',
      phone: '+237 694 33 71 20',
      vehicleType: 'Moto Livraison Pro',
      zoneAssigned: 'Biyem-Assi / Mendong / Mvan',
      cashHeldXaf: 0,
    },
    {
      fullName: 'Patrick Nkodo',
      phone: '+237 656 90 14 38',
      vehicleType: 'Scooter Urbain',
      zoneAssigned: 'Essos / Omnisport / Ngousso',
      cashHeldXaf: 0,
    },
  ]);

  // Seed promo codes
  await db.insert(promotions).values([
    {
      code: 'BIENVENUE10',
      description: '10 % offerts sur votre première commande à Yaoundé',
      discountType: 'percent',
      discountValue: 10,
      minOrderXaf: 15000,
    },
    {
      code: 'VIP5000',
      description: '5 000 FCFA offerts dès 50 000 FCFA d’achat',
      discountType: 'fixed_xaf',
      discountValue: 5000,
      minOrderXaf: 50000,
    },
    {
      code: 'YAOUNDE2026',
      description: '15 % privilège lancement NICAISE.A',
      discountType: 'percent',
      discountValue: 15,
      minOrderXaf: 35000,
    },
  ]);

  // Seed initial supply orders
  const par3 = seededProducts.find((p) => p.sku === 'NCA-PAR-003')!;
  const hom2Prod = seededProducts.find((p) => p.sku === 'NCA-HOM-002')!;
  await db.insert(supplyOrders).values([
    {
      supplierId: sParfum.id,
      productId: par3.id,
      quantityOrdered: 10,
      unitPurchasePrice: 36000,
      expectedLeadDays: 2,
      status: 'confirme_fournisseur',
      notes: 'Réassort coffrets fêtes — enlèvement prévu dépôt Douala.',
    },
    {
      supplierId: sCouture.id,
      productId: hom2Prod.id,
      quantityOrdered: 6,
      unitPurchasePrice: 68000,
      expectedLeadDays: 4,
      status: 'en_attente',
      notes: 'Commande tailles 48 & 50 laine froide anthracite.',
    },
  ]);
}

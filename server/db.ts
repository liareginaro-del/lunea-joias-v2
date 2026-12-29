import { Pool, type PoolClient } from 'pg';
import type {
  Order,
  Product,
  ProductCategory,
  ProductVariation,
  StockMovement,
} from '../src/types';
import type { StoreData } from './store';

let pool: Pool | null = null;
let saveQueue: Promise<unknown> = Promise.resolve();

export function isDatabaseConfigured(): boolean {
  return Boolean((process.env.DATABASE_URL || '').trim());
}

export function getPool(): Pool {
  if (pool) return pool;
  const connectionString = (process.env.DATABASE_URL || '').trim();
  if (!connectionString) {
    throw new Error('DATABASE_URL não configurada no ambiente.');
  }
  pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });
  pool.on('error', (err) => {
    console.error('Erro inesperado no pool PostgreSQL:', err.message);
  });
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string' && v.trim()) return v;
  return new Date().toISOString();
}

function toIsoOrNull(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  if (typeof v === 'string' && v.trim()) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

const VALID_CATEGORIES: ProductCategory[] = [
  'aneis',
  'colares',
  'gargantilhas',
  'pulseiras',
  'braceletes',
  'brincos',
  'conjuntos',
  'tornozeleiras',
];

export async function initDatabaseSchema(): Promise<void> {
  const db = getPool();
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        sku TEXT UNIQUE,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        short_description TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL,
        material TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '',
        size TEXT NOT NULL DEFAULT '',
        supplier TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        price NUMERIC(12,2) NOT NULL DEFAULT 0,
        promo_price NUMERIC(12,2),
        stock INTEGER NOT NULL DEFAULT 0,
        min_stock INTEGER NOT NULL DEFAULT 3,
        images JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_new BOOLEAN NOT NULL DEFAULT FALSE,
        is_best_seller BOOLEAN NOT NULL DEFAULT FALSE,
        is_featured BOOLEAN NOT NULL DEFAULT FALSE,
        sales_count INTEGER NOT NULL DEFAULT 0,
        care_notes TEXT NOT NULL DEFAULT '',
        weight_grams NUMERIC(10,2),
        dimensions_cm JSONB,
        position INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS product_variations (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        sku TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '',
        size TEXT NOT NULL DEFAULT '',
        finish TEXT NOT NULL DEFAULT '',
        stock INTEGER NOT NULL DEFAULT 0,
        min_stock INTEGER,
        cost_override NUMERIC(12,2),
        price_override NUMERIC(12,2),
        active BOOLEAN NOT NULL DEFAULT TRUE,
        position INTEGER NOT NULL DEFAULT 0
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS stock_movements (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL,
        product_sku TEXT NOT NULL DEFAULT '',
        product_name TEXT NOT NULL,
        variation_id TEXT,
        variation_sku TEXT,
        variation_label TEXT,
        type TEXT NOT NULL,
        quantity_delta INTEGER NOT NULL,
        previous_stock INTEGER NOT NULL,
        new_stock INTEGER NOT NULL,
        reference_order_id TEXT,
        reference_order_code TEXT,
        unit_cost NUMERIC(12,2),
        reason TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL DEFAULT 'system',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS sku_sequences (
        category TEXT PRIMARY KEY,
        last_number INTEGER NOT NULL DEFAULT 0
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS reserved_skus (
        sku TEXT PRIMARY KEY,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        txid TEXT NOT NULL,
        customer_id TEXT,
        customer_name TEXT NOT NULL,
        customer_email TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        customer_cpf TEXT,
        address JSONB NOT NULL,
        items JSONB NOT NULL,
        subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
        discount NUMERIC(12,2) NOT NULL DEFAULT 0,
        coupon_code TEXT,
        shipping_option JSONB,
        shipping_cost NUMERIC(12,2),
        total NUMERIC(12,2) NOT NULL DEFAULT 0,
        delivery_method TEXT NOT NULL DEFAULT 'shipping',
        pickup_snapshot JSONB,
        payment_method TEXT NOT NULL DEFAULT 'pix',
        payment_status TEXT NOT NULL DEFAULT 'awaiting_payment',
        fulfillment_status TEXT NOT NULL DEFAULT 'pending',
        tracking_code TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        lgpd_accepted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS product_costs (
        product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS uploaded_images (
        filename TEXT PRIMARY KEY,
        mime_type TEXT NOT NULL,
        content BYTEA NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS store_documents (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_product_variations_product_id ON product_variations(product_id);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_stock_movements_product_id ON stock_movements(product_id);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_stock_movements_created_at ON stock_movements(created_at DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON orders(customer_email);`);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw new Error('Falha ao inicializar esquema do banco de dados PostgreSQL.', { cause: err });
  } finally {
    client.release();
  }
}

export async function loadStoreFromPostgres(fallback: StoreData): Promise<{
  store: StoreData;
  isBrandNew: boolean;
}> {
  const db = getPool();
  try {
    const [
      docsRes,
      productsRes,
      variationsRes,
      movementsRes,
      seqRes,
      reservedRes,
      ordersRes,
      costsRes,
    ] = await Promise.all([
      db.query<{ key: string; value: unknown }>('SELECT key, value FROM store_documents'),
      db.query('SELECT * FROM products ORDER BY position ASC, created_at DESC'),
      db.query('SELECT * FROM product_variations ORDER BY position ASC, id ASC'),
      db.query('SELECT * FROM stock_movements ORDER BY created_at DESC'),
      db.query<{ category: string; last_number: number }>('SELECT category, last_number FROM sku_sequences'),
      db.query<{ sku: string }>('SELECT sku FROM reserved_skus'),
      db.query('SELECT * FROM orders ORDER BY created_at DESC'),
      db.query<{ product_id: string; data: Record<string, unknown> }>('SELECT product_id, data FROM product_costs'),
    ]);

    const docs = new Map<string, unknown>();
    for (const row of docsRes.rows) {
      docs.set(row.key, row.value);
    }

    const isInitialized = docs.get('initialized') === true;
    const isBrandNew =
      !isInitialized &&
      productsRes.rows.length === 0 &&
      ordersRes.rows.length === 0 &&
      reservedRes.rows.length === 0 &&
      docs.size === 0;

    if (isBrandNew) {
      return { store: fallback, isBrandNew: true };
    }

    const variationsByProduct = new Map<string, ProductVariation[]>();
    for (const r of variationsRes.rows) {
      const list = variationsByProduct.get(r.product_id) || [];
      list.push({
        id: r.id,
        sku: r.sku,
        label: r.label,
        color: r.color || '',
        size: r.size || '',
        finish: r.finish || '',
        stock: Math.max(0, Math.trunc(toNum(r.stock, 0))),
        minStock: toNullableNum(r.min_stock),
        costOverride: toNullableNum(r.cost_override),
        priceOverride: toNullableNum(r.price_override),
        active: Boolean(r.active),
      });
      variationsByProduct.set(r.product_id, list);
    }

    const products: Product[] = productsRes.rows.map((r) => ({
      id: r.id,
      sku: r.sku || undefined,
      slug: r.slug,
      name: r.name,
      shortDescription: r.short_description || '',
      description: r.description || '',
      category: VALID_CATEGORIES.includes(r.category) ? r.category : 'colares',
      material: r.material === 'Prata 925 banhada a ouro 18k' ? 'Prata 925 banhada a ouro 18k' : 'Prata 925',
      color: r.color || '',
      size: r.size || '',
      supplier: r.supplier || '',
      status: r.status === 'inactive' ? 'inactive' : 'active',
      price: toNum(r.price, 0),
      promoPrice: toNullableNum(r.promo_price),
      stock: Math.max(0, Math.trunc(toNum(r.stock, 0))),
      minStock: Math.max(0, Math.trunc(toNum(r.min_stock, 3))),
      variations: variationsByProduct.get(r.id) || [],
      images: Array.isArray(r.images) ? r.images : [],
      isNew: Boolean(r.is_new),
      isBestSeller: Boolean(r.is_best_seller),
      isFeatured: Boolean(r.is_featured),
      salesCount: Math.max(0, Math.trunc(toNum(r.sales_count, 0))),
      careNotes: r.care_notes || '',
      weightGrams: toNullableNum(r.weight_grams),
      dimensionsCm: r.dimensions_cm ?? null,
      createdAt: toIso(r.created_at),
      updatedAt: toIso(r.updated_at),
    }));

    const stockMovements: StockMovement[] = movementsRes.rows.map((r) => ({
      id: r.id,
      productId: r.product_id,
      productSku: r.product_sku || '',
      productName: r.product_name,
      variationId: r.variation_id || null,
      variationSku: r.variation_sku || null,
      variationLabel: r.variation_label || null,
      type: r.type,
      quantityDelta: Math.trunc(toNum(r.quantity_delta, 0)),
      previousStock: Math.max(0, Math.trunc(toNum(r.previous_stock, 0))),
      newStock: Math.max(0, Math.trunc(toNum(r.new_stock, 0))),
      referenceOrderId: r.reference_order_id || null,
      referenceOrderCode: r.reference_order_code || null,
      unitCost: toNullableNum(r.unit_cost),
      reason: r.reason || '',
      createdBy: r.created_by || 'system',
      createdAt: toIso(r.created_at),
    }));

    const skuSequences: Record<ProductCategory, number> = { ...fallback.skuSequences };
    for (const r of seqRes.rows) {
      if (VALID_CATEGORIES.includes(r.category as ProductCategory)) {
        skuSequences[r.category as ProductCategory] = Math.max(0, Math.trunc(toNum(r.last_number, 0)));
      }
    }

    const reservedSkus = reservedRes.rows.map((r) => r.sku);

    const orders: Order[] = ordersRes.rows.map((r) => ({
      id: r.id,
      code: r.code,
      txid: r.txid,
      customerId: r.customer_id || null,
      customerName: r.customer_name,
      customerEmail: r.customer_email,
      customerPhone: r.customer_phone,
      customerCpf: r.customer_cpf || undefined,
      address: r.address || { cep: '', street: '', number: '', neighborhood: '', city: '', state: '' },
      items: Array.isArray(r.items) ? r.items : [],
      subtotal: toNum(r.subtotal, 0),
      discount: toNum(r.discount, 0),
      couponCode: r.coupon_code || null,
      shippingOption: r.shipping_option ?? null,
      shippingCost: toNullableNum(r.shipping_cost),
      total: toNum(r.total, 0),
      deliveryMethod: r.delivery_method === 'pickup' ? 'pickup' : 'shipping',
      pickupSnapshot: r.pickup_snapshot ?? null,
      paymentMethod: r.payment_method,
      paymentStatus: r.payment_status,
      fulfillmentStatus: r.fulfillment_status,
      trackingCode: r.tracking_code || '',
      notes: r.notes || '',
      lgpdAcceptedAt: toIso(r.lgpd_accepted_at || r.created_at),
      createdAt: toIso(r.created_at),
      updatedAt: toIso(r.updated_at),
    }));

    const productCosts: StoreData['productCosts'] = {};
    for (const r of costsRes.rows) {
      if (r.data && typeof r.data === 'object') {
        productCosts[r.product_id] = r.data as unknown as StoreData['productCosts'][string];
      }
    }

    const rawPricing = (docs.get('pricing_settings') || {}) as Partial<StoreData['pricingSettings']>;
    const rawFinance = (docs.get('finance_config') || {}) as Partial<StoreData['financeConfig']>;
    const rawSettings = (docs.get('settings') || {}) as Partial<StoreData['settings']>;

    const store: StoreData = {
      ...fallback,
      products,
      orders,
      stockMovements,
      skuSequences,
      reservedSkus,
      productCosts,
      customers: Array.isArray(docs.get('customers')) ? (docs.get('customers') as StoreData['customers']) : [],
      coupons: Array.isArray(docs.get('coupons')) ? (docs.get('coupons') as StoreData['coupons']) : fallback.coupons,
      reviews: Array.isArray(docs.get('reviews')) ? (docs.get('reviews') as StoreData['reviews']) : fallback.reviews,
      banners: Array.isArray(docs.get('banners')) ? (docs.get('banners') as StoreData['banners']) : fallback.banners,
      newsletter: Array.isArray(docs.get('newsletter')) ? (docs.get('newsletter') as StoreData['newsletter']) : [],
      settings: {
        ...fallback.settings,
        ...rawSettings,
      },
      admin: (docs.get('admin') as StoreData['admin']) ?? null,
      orderSequence: typeof docs.get('order_sequence') === 'number' ? (docs.get('order_sequence') as number) : 1001,
      packagingMaterials: Array.isArray(docs.get('packaging_materials'))
        ? (docs.get('packaging_materials') as StoreData['packagingMaterials'])
        : [],
      competitorPrices: Array.isArray(docs.get('competitor_prices'))
        ? (docs.get('competitor_prices') as StoreData['competitorPrices'])
        : [],
      priceHistory: Array.isArray(docs.get('price_history'))
        ? (docs.get('price_history') as StoreData['priceHistory'])
        : [],
      pricingSettings: {
        ...fallback.pricingSettings,
        ...rawPricing,
        finishingTiers: {
          ...fallback.pricingSettings.finishingTiers,
          ...(rawPricing.finishingTiers || {}),
        },
        complexityLevels: {
          ...fallback.pricingSettings.complexityLevels,
          ...(rawPricing.complexityLevels || {}),
        },
        packaging: {
          ...fallback.pricingSettings.packaging,
          ...(rawPricing.packaging || {}),
        },
      },
      orderFinancials: Array.isArray(docs.get('order_financials'))
        ? (docs.get('order_financials') as StoreData['orderFinancials'])
        : [],
      expenses: Array.isArray(docs.get('expenses')) ? (docs.get('expenses') as StoreData['expenses']) : [],
      profitDistributions: Array.isArray(docs.get('profit_distributions'))
        ? (docs.get('profit_distributions') as StoreData['profitDistributions'])
        : [],
      manualCashFlow: Array.isArray(docs.get('manual_cash_flow'))
        ? (docs.get('manual_cash_flow') as StoreData['manualCashFlow'])
        : [],
      financeConfig: {
        initialCashBalance:
          typeof rawFinance.initialCashBalance === 'number' ? rawFinance.initialCashBalance : 0,
        distribution: {
          ...fallback.financeConfig.distribution,
          ...(rawFinance.distribution || {}),
        },
      },
    };

    return { store, isBrandNew: false };
  } catch (err) {
    throw new Error('Falha ao carregar dados do banco de dados PostgreSQL.', { cause: err });
  }
}

async function upsertDoc(client: PoolClient, key: string, value: unknown): Promise<void> {
  await client.query(
    `INSERT INTO store_documents (key, value, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, JSON.stringify(value)],
  );
}

export async function saveStoreToPostgres(data: StoreData): Promise<void> {
  const run = async (): Promise<void> => {
    const db = getPool();
    const client = await db.connect();
    try {
      await client.query('BEGIN');

      // 1. Products
      const productIds: string[] = [];
      for (let idx = 0; idx < data.products.length; idx++) {
        const p = data.products[idx];
        productIds.push(p.id);
        await client.query(
          `INSERT INTO products (
            id, sku, slug, name, short_description, description, category, material,
            color, size, supplier, status, price, promo_price, stock, min_stock,
            images, is_new, is_best_seller, is_featured, sales_count, care_notes,
            weight_grams, dimensions_cm, position, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            $9, $10, $11, $12, $13, $14, $15, $16,
            $17::jsonb, $18, $19, $20, $21, $22,
            $23, $24::jsonb, $25, $26, $27
          )
          ON CONFLICT (id) DO UPDATE SET
            sku = EXCLUDED.sku,
            slug = EXCLUDED.slug,
            name = EXCLUDED.name,
            short_description = EXCLUDED.short_description,
            description = EXCLUDED.description,
            category = EXCLUDED.category,
            material = EXCLUDED.material,
            color = EXCLUDED.color,
            size = EXCLUDED.size,
            supplier = EXCLUDED.supplier,
            status = EXCLUDED.status,
            price = EXCLUDED.price,
            promo_price = EXCLUDED.promo_price,
            stock = EXCLUDED.stock,
            min_stock = EXCLUDED.min_stock,
            images = EXCLUDED.images,
            is_new = EXCLUDED.is_new,
            is_best_seller = EXCLUDED.is_best_seller,
            is_featured = EXCLUDED.is_featured,
            sales_count = EXCLUDED.sales_count,
            care_notes = EXCLUDED.care_notes,
            weight_grams = EXCLUDED.weight_grams,
            dimensions_cm = EXCLUDED.dimensions_cm,
            position = EXCLUDED.position,
            updated_at = EXCLUDED.updated_at`,
          [
            p.id,
            p.sku || null,
            p.slug,
            p.name,
            p.shortDescription || '',
            p.description || '',
            p.category,
            p.material,
            p.color || '',
            p.size || '',
            p.supplier || '',
            p.status === 'inactive' ? 'inactive' : 'active',
            p.price,
            p.promoPrice ?? null,
            Math.max(0, Math.trunc(p.stock || 0)),
            typeof p.minStock === 'number' ? Math.max(0, Math.trunc(p.minStock)) : 3,
            JSON.stringify(Array.isArray(p.images) ? p.images : []),
            Boolean(p.isNew),
            Boolean(p.isBestSeller),
            Boolean(p.isFeatured),
            Math.max(0, Math.trunc(p.salesCount || 0)),
            p.careNotes || '',
            p.weightGrams ?? null,
            p.dimensionsCm ? JSON.stringify(p.dimensionsCm) : null,
            idx,
            toIso(p.createdAt),
            toIso(p.updatedAt),
          ],
        );
      }

      if (productIds.length > 0) {
        await client.query('DELETE FROM products WHERE NOT (id = ANY($1::text[]))', [productIds]);
      } else {
        await client.query('DELETE FROM products');
      }

      // 2. Product Variations
      const variationIds: string[] = [];
      for (const p of data.products) {
        const vars = Array.isArray(p.variations) ? p.variations : [];
        for (let vIdx = 0; vIdx < vars.length; vIdx++) {
          const v = vars[vIdx];
          variationIds.push(v.id);
          await client.query(
            `INSERT INTO product_variations (
              id, product_id, sku, label, color, size, finish,
              stock, min_stock, cost_override, price_override, active, position
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
            ON CONFLICT (id) DO UPDATE SET
              product_id = EXCLUDED.product_id,
              sku = EXCLUDED.sku,
              label = EXCLUDED.label,
              color = EXCLUDED.color,
              size = EXCLUDED.size,
              finish = EXCLUDED.finish,
              stock = EXCLUDED.stock,
              min_stock = EXCLUDED.min_stock,
              cost_override = EXCLUDED.cost_override,
              price_override = EXCLUDED.price_override,
              active = EXCLUDED.active,
              position = EXCLUDED.position`,
            [
              v.id,
              p.id,
              v.sku,
              v.label,
              v.color || '',
              v.size || '',
              v.finish || '',
              Math.max(0, Math.trunc(v.stock || 0)),
              v.minStock ?? null,
              v.costOverride ?? null,
              v.priceOverride ?? null,
              v.active !== false,
              vIdx,
            ],
          );
        }
      }

      if (variationIds.length > 0) {
        await client.query('DELETE FROM product_variations WHERE NOT (id = ANY($1::text[]))', [variationIds]);
      } else {
        await client.query('DELETE FROM product_variations');
      }

      // 3. SKU Sequences (strictly monotonic)
      for (const cat of VALID_CATEGORIES) {
        const seqVal = Math.max(0, Math.trunc(data.skuSequences?.[cat] || 0));
        await client.query(
          `INSERT INTO sku_sequences (category, last_number)
           VALUES ($1, $2)
           ON CONFLICT (category) DO UPDATE SET last_number = GREATEST(sku_sequences.last_number, EXCLUDED.last_number)`,
          [cat, seqVal],
        );
      }

      // 4. Reserved SKUs (append-only, never deleted)
      for (const sku of data.reservedSkus || []) {
        if (!sku) continue;
        await client.query(
          `INSERT INTO reserved_skus (sku) VALUES ($1) ON CONFLICT (sku) DO NOTHING`,
          [sku.toUpperCase()],
        );
      }

      // 5. Stock Movements (append-only audit ledger)
      for (const m of data.stockMovements || []) {
        await client.query(
          `INSERT INTO stock_movements (
            id, product_id, product_sku, product_name, variation_id, variation_sku, variation_label,
            type, quantity_delta, previous_stock, new_stock, reference_order_id, reference_order_code,
            unit_cost, reason, created_by, created_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7,
            $8, $9, $10, $11, $12, $13,
            $14, $15, $16, $17
          )
          ON CONFLICT (id) DO NOTHING`,
          [
            m.id,
            m.productId,
            m.productSku || '',
            m.productName,
            m.variationId || null,
            m.variationSku || null,
            m.variationLabel || null,
            m.type,
            Math.trunc(m.quantityDelta || 0),
            Math.max(0, Math.trunc(m.previousStock || 0)),
            Math.max(0, Math.trunc(m.newStock || 0)),
            m.referenceOrderId || null,
            m.referenceOrderCode || null,
            m.unitCost ?? null,
            m.reason || '',
            m.createdBy || 'system',
            toIso(m.createdAt),
          ],
        );
      }

      // 6. Orders
      for (const o of data.orders || []) {
        await client.query(
          `INSERT INTO orders (
            id, code, txid, customer_id, customer_name, customer_email, customer_phone, customer_cpf,
            address, items, subtotal, discount, coupon_code, shipping_option, shipping_cost, total,
            delivery_method, pickup_snapshot, payment_method, payment_status, fulfillment_status,
            tracking_code, notes, lgpd_accepted_at, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            $9::jsonb, $10::jsonb, $11, $12, $13, $14::jsonb, $15, $16,
            $17, $18::jsonb, $19, $20, $21,
            $22, $23, $24, $25, $26
          )
          ON CONFLICT (id) DO UPDATE SET
            payment_status = EXCLUDED.payment_status,
            fulfillment_status = EXCLUDED.fulfillment_status,
            tracking_code = EXCLUDED.tracking_code,
            notes = EXCLUDED.notes,
            updated_at = EXCLUDED.updated_at`,
          [
            o.id,
            o.code,
            o.txid,
            o.customerId || null,
            o.customerName,
            o.customerEmail,
            o.customerPhone,
            o.customerCpf || null,
            JSON.stringify(o.address || {}),
            JSON.stringify(Array.isArray(o.items) ? o.items : []),
            o.subtotal,
            o.discount || 0,
            o.couponCode || null,
            o.shippingOption ? JSON.stringify(o.shippingOption) : null,
            o.shippingCost ?? null,
            o.total,
            o.deliveryMethod || 'shipping',
            o.pickupSnapshot ? JSON.stringify(o.pickupSnapshot) : null,
            o.paymentMethod || 'pix',
            o.paymentStatus || 'awaiting_payment',
            o.fulfillmentStatus || 'pending',
            o.trackingCode || '',
            o.notes || '',
            toIsoOrNull(o.lgpdAcceptedAt),
            toIso(o.createdAt),
            toIso(o.updatedAt),
          ],
        );
      }

      // 7. Product Costs (only for existing products to respect FK)
      const validProductSet = new Set(productIds);
      const costProductIds: string[] = [];
      for (const [productId, costCfg] of Object.entries(data.productCosts || {})) {
        if (!validProductSet.has(productId)) continue;
        costProductIds.push(productId);
        await client.query(
          `INSERT INTO product_costs (product_id, data, updated_at)
           VALUES ($1, $2::jsonb, NOW())
           ON CONFLICT (product_id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
          [productId, JSON.stringify(costCfg)],
        );
      }
      if (costProductIds.length > 0) {
        await client.query('DELETE FROM product_costs WHERE NOT (product_id = ANY($1::text[]))', [costProductIds]);
      } else {
        await client.query('DELETE FROM product_costs');
      }

      // 8. Supporting Store Documents (persisted cleanly in PostgreSQL — zero local files)
      await upsertDoc(client, 'initialized', true);
      await upsertDoc(client, 'customers', data.customers || []);
      await upsertDoc(client, 'coupons', data.coupons || []);
      await upsertDoc(client, 'reviews', data.reviews || []);
      await upsertDoc(client, 'banners', data.banners || []);
      await upsertDoc(client, 'newsletter', data.newsletter || []);
      await upsertDoc(client, 'settings', data.settings || {});
      await upsertDoc(client, 'admin', data.admin ?? null);
      await upsertDoc(client, 'order_sequence', data.orderSequence || 1001);
      await upsertDoc(client, 'packaging_materials', data.packagingMaterials || []);
      await upsertDoc(client, 'competitor_prices', data.competitorPrices || []);
      await upsertDoc(client, 'price_history', data.priceHistory || []);
      await upsertDoc(client, 'pricing_settings', data.pricingSettings || {});
      await upsertDoc(client, 'order_financials', data.orderFinancials || []);
      await upsertDoc(client, 'expenses', data.expenses || []);
      await upsertDoc(client, 'profit_distributions', data.profitDistributions || []);
      await upsertDoc(client, 'manual_cash_flow', data.manualCashFlow || []);
      await upsertDoc(client, 'finance_config', data.financeConfig || {});

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error('Falha ao salvar dados no banco de dados PostgreSQL.', { cause: err });
    } finally {
      client.release();
    }
  };

  const next = saveQueue.then(run, run);
  saveQueue = next.catch(() => undefined);
  return next;
}

const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

export async function saveUploadedImageToDb(
  filename: string,
  mimeType: string,
  content: Buffer,
): Promise<void> {
  if (!SAFE_FILENAME_RE.test(filename)) {
    throw new Error('Nome de arquivo inválido.');
  }
  const db = getPool();
  try {
    await db.query(
      `INSERT INTO uploaded_images (filename, mime_type, content)
       VALUES ($1, $2, $3)
       ON CONFLICT (filename) DO UPDATE SET mime_type = EXCLUDED.mime_type, content = EXCLUDED.content`,
      [filename, mimeType, content],
    );
  } catch (err) {
    throw new Error('Falha ao salvar imagem no banco de dados.', { cause: err });
  }
}

export async function getUploadedImageFromDb(
  filename: string,
): Promise<{ mimeType: string; content: Buffer } | null> {
  if (!SAFE_FILENAME_RE.test(filename)) {
    return null;
  }
  const db = getPool();
  try {
    const res = await db.query<{ mime_type: string; content: Buffer }>(
      'SELECT mime_type, content FROM uploaded_images WHERE filename = $1',
      [filename],
    );
    if (res.rows.length === 0) return null;
    return {
      mimeType: res.rows[0].mime_type,
      content: res.rows[0].content,
    };
  } catch (err) {
    throw new Error('Falha ao buscar imagem no banco de dados.', { cause: err });
  }
}

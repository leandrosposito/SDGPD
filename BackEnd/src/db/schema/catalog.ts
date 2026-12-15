import { PRODUCT_STATUSES } from '@sdgpd/contracts'
import { sql } from 'drizzle-orm'
import { bigint, boolean, char, check, foreignKey, index, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { companies } from './companies.ts'
import { suppliers } from './masters.ts'

/**
 * Catálogo comercial (BE-3): listas de precios, productos y clientes. Alcance EMPRESA (ADR-BE-002
 * §Alcances: sin `branch_id`; el stock por sucursal llega en BE-4). Todos con RLS forzado (migración
 * 0010) y `version` para la concurrencia optimista (ADR-BE-005). Texto vacío es `''`, no NULL. El dinero
 * es `bigint` en centavos más `currency char(3)` (ADR-BE-006, consecuencias para el backend); `mode:
 * 'number'` es seguro porque el contrato solo admite enteros seguros.
 */

const productStatusList = PRODUCT_STATUSES.map(s => `'${s}'`).join(', ')

/**
 * Lista de precios: un porcentaje sobre el precio base del producto, en basis points (`10000` = 100 %).
 * Sin precios por producto (quedan para el ADR de RF-PRI). Nombre único por empresa sin distinguir
 * mayúsculas (índice único sobre `lower(name)`).
 */
export const priceLists = pgTable(
  'price_lists',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    name: text('name').notNull(),
    percentBp: integer('percent_bp').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('price_lists_empresa_id_id_uk').on(t.empresaId, t.id),
    uniqueIndex('price_lists_name_uk').on(t.empresaId, sql`lower(${t.name})`),
    check('price_lists_percent_ck', sql`${t.percentBp} between 1 and 100000`),
  ],
)

/**
 * Producto (maestro de `InventoryItem`). `sku` es editable y único por empresa (ADR-BE-007, decisión
 * 4): los documentos futuros referencian `id` y guardan el SKU como snapshot. `tax_rate_bp` es la
 * alícuota de IVA (2100 por defecto, ADR-BE-006). Sin stock ni lotes (BE-4).
 */
export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    sku: text('sku').notNull(),
    barcode: text('barcode').notNull().default(''),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    category: text('category').notNull(),
    unitOfMeasure: text('unit_of_measure').notNull(),
    status: text('status', { enum: PRODUCT_STATUSES }).notNull().default('active'),
    supplierId: uuid('supplier_id').notNull(),
    costCents: bigint('cost_cents', { mode: 'number' }).notNull(),
    priceCents: bigint('price_cents', { mode: 'number' }).notNull(),
    currency: char('currency', { length: 3 }).notNull().default('ARS'),
    taxRateBp: integer('tax_rate_bp').notNull().default(2100),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('products_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('products_sku_uk').on(t.empresaId, t.sku),
    foreignKey({ name: 'products_supplier_fk', columns: [t.empresaId, t.supplierId], foreignColumns: [suppliers.empresaId, suppliers.id] }),
    check('products_status_ck', sql.raw(`"status" in (${productStatusList})`)),
    check('products_money_ck', sql`${t.costCents} >= 0 and ${t.priceCents} >= 0`),
    check('products_tax_rate_ck', sql`${t.taxRateBp} between 0 and 10000`),
    index('products_supplier_idx').on(t.empresaId, t.supplierId),
    index('products_empresa_name_idx').on(t.empresaId, t.name),
    index('products_empresa_status_idx').on(t.empresaId, t.status),
  ],
)

/**
 * Cliente (maestro de `ClientAccount`). Sin movimientos ni saldos (cuenta corriente, BE-9). El CUIT no
 * es único: una cadena puede tener varios locales con el mismo CUIT. `price_list_id` es la lista por
 * defecto de sus pedidos (ADR-BE-006).
 */
export const clients = pgTable(
  'clients',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    clientName: text('client_name').notNull(),
    tradeName: text('trade_name').notNull().default(''),
    cuit: text('cuit').notNull(),
    address: text('address').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    zone: text('zone').notNull().default(''),
    sellerName: text('seller_name').notNull().default(''),
    creditLimitCents: bigint('credit_limit_cents', { mode: 'number' }).notNull().default(0),
    currency: char('currency', { length: 3 }).notNull().default('ARS'),
    priceListId: uuid('price_list_id').notNull(),
    saleCondition: text('sale_condition').notNull().default(''),
    ivaCondition: text('iva_condition').notNull().default(''),
    googleMapsLink: text('google_maps_link').notNull().default(''),
    deliveryAddressSameAsFiscal: boolean('delivery_address_same_as_fiscal').notNull().default(true),
    deliveryAddress: text('delivery_address').notNull().default(''),
    deliveryReferences: text('delivery_references').notNull().default(''),
    businessCategory: text('business_category').notNull().default(''),
    notes: text('notes').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('clients_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'clients_price_list_fk', columns: [t.empresaId, t.priceListId], foreignColumns: [priceLists.empresaId, priceLists.id] }),
    check('clients_credit_limit_ck', sql`${t.creditLimitCents} >= 0`),
    index('clients_price_list_idx').on(t.empresaId, t.priceListId),
    index('clients_empresa_name_idx').on(t.empresaId, t.clientName),
    index('clients_empresa_active_idx').on(t.empresaId, t.isActive),
  ],
)

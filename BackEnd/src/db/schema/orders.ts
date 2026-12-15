import { ORDER_COMMERCIAL_STATUSES, ORDER_LEGACY_STATUSES, ORDER_SOURCES, PAYMENT_METHODS } from '@sdgpd/contracts'
import { sql } from 'drizzle-orm'
import { bigint, char, check, foreignKey, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { branches } from './branches.ts'
import { clients, priceLists, products } from './catalog.ts'
import { companies } from './companies.ts'
import { users } from './identity.ts'

/**
 * Pedidos (BE-5, ADR-BE-007). Alcance EMPRESA con `branch_id` obligatorio (la sucursal de origen: de
 * ahí sale la reserva). Solo se persiste el eje comercial (`commercial_status`); el logístico y el
 * financiero se derivan (BE-6, BE-9). Las columnas `client_*`, `delivery_*`, `price_list_name` y los
 * precios de las líneas son el snapshot que se congela al confirmar. Dinero: `bigint` en centavos más
 * `currency` del documento (ADR-BE-006). RLS forzado en la migración 0016.
 */

const list = (values: readonly string[]): string => values.map(v => `'${v}'`).join(', ')

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    orderNumber: text('order_number').notNull(),
    branchId: uuid('branch_id').notNull(),
    clientId: uuid('client_id').notNull(),
    priceListId: uuid('price_list_id').notNull(),
    priceListName: text('price_list_name').notNull(),
    clientName: text('client_name').notNull(),
    clientCuit: text('client_cuit').notNull(),
    clientIvaCondition: text('client_iva_condition').notNull().default(''),
    clientZone: text('client_zone').notNull().default(''),
    sellerName: text('seller_name').notNull().default(''),
    deliveryAddress: text('delivery_address').notNull().default(''),
    deliveryReferences: text('delivery_references').notNull().default(''),
    paymentMethod: text('payment_method', { enum: PAYMENT_METHODS }).notNull(),
    source: text('source', { enum: ORDER_SOURCES }).notNull().default('manual'),
    currency: char('currency', { length: 3 }).notNull(),
    subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull(),
    discountCents: bigint('discount_cents', { mode: 'number' }).notNull(),
    taxCents: bigint('tax_cents', { mode: 'number' }).notNull(),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull(),
    notes: text('notes').notNull().default(''),
    commercialStatus: text('commercial_status', { enum: ORDER_COMMERCIAL_STATUSES }).notNull().default('confirmed'),
    createdBy: uuid('created_by').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('orders_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('orders_number_uk').on(t.empresaId, t.orderNumber),
    foreignKey({ name: 'orders_branch_fk', columns: [t.empresaId, t.branchId], foreignColumns: [branches.empresaId, branches.id] }),
    foreignKey({ name: 'orders_client_fk', columns: [t.empresaId, t.clientId], foreignColumns: [clients.empresaId, clients.id] }),
    foreignKey({ name: 'orders_price_list_fk', columns: [t.empresaId, t.priceListId], foreignColumns: [priceLists.empresaId, priceLists.id] }),
    foreignKey({ name: 'orders_created_by_fk', columns: [t.empresaId, t.createdBy], foreignColumns: [users.empresaId, users.id] }),
    check('orders_status_ck', sql.raw(`"commercial_status" in (${list(ORDER_COMMERCIAL_STATUSES)})`)),
    check('orders_payment_ck', sql.raw(`"payment_method" in (${list(PAYMENT_METHODS)})`)),
    check('orders_source_ck', sql.raw(`"source" in (${list(ORDER_SOURCES)})`)),
    check('orders_money_ck', sql`${t.subtotalCents} >= 0 and ${t.discountCents} >= 0 and ${t.taxCents} >= 0 and ${t.totalCents} >= 0`),
    index('orders_empresa_created_idx').on(t.empresaId, t.createdAt, t.id),
    index('orders_branch_idx').on(t.empresaId, t.branchId, t.createdAt),
    index('orders_client_idx').on(t.empresaId, t.clientId),
    index('orders_price_list_idx').on(t.empresaId, t.priceListId),
    index('orders_created_by_idx').on(t.empresaId, t.createdBy),
  ],
)

export const orderLines = pgTable(
  'order_lines',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    orderId: uuid('order_id').notNull(),
    lineNo: integer('line_no').notNull(),
    productId: uuid('product_id').notNull(),
    sku: text('sku').notNull(),
    name: text('name').notNull(),
    quantity: integer('quantity').notNull(),
    unitPriceCents: bigint('unit_price_cents', { mode: 'number' }).notNull(),
    unitDiscountCents: bigint('unit_discount_cents', { mode: 'number' }).notNull().default(0),
    taxRateBp: integer('tax_rate_bp').notNull(),
    grossCents: bigint('gross_cents', { mode: 'number' }).notNull(),
    discountCents: bigint('discount_cents', { mode: 'number' }).notNull(),
    netCents: bigint('net_cents', { mode: 'number' }).notNull(),
    taxCents: bigint('tax_cents', { mode: 'number' }).notNull(),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull(),
    deliveredQuantity: integer('delivered_quantity').notNull().default(0),
    /** Concurrencia optimista de la cantidad entregada (BE-6). */
    version: integer('version').notNull().default(1),
  },
  t => [
    unique('order_lines_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('order_lines_no_uk').on(t.empresaId, t.orderId, t.lineNo),
    unique('order_lines_product_uk').on(t.empresaId, t.orderId, t.productId),
    foreignKey({ name: 'order_lines_order_fk', columns: [t.empresaId, t.orderId], foreignColumns: [orders.empresaId, orders.id] }),
    foreignKey({ name: 'order_lines_product_fk', columns: [t.empresaId, t.productId], foreignColumns: [products.empresaId, products.id] }),
    check('order_lines_quantity_ck', sql`${t.quantity} > 0 and ${t.deliveredQuantity} >= 0 and ${t.deliveredQuantity} <= ${t.quantity}`),
    check('order_lines_money_ck', sql`${t.unitPriceCents} >= 0 and ${t.unitDiscountCents} >= 0 and ${t.unitDiscountCents} <= ${t.unitPriceCents}`),
    index('order_lines_product_idx').on(t.empresaId, t.productId),
  ],
)

/** Historial del pedido (ADR-BE-007, sub-decisión 6): lo escriben los comandos del pedido. */
export const orderHistory = pgTable(
  'order_history',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    orderId: uuid('order_id').notNull(),
    at: timestamp('at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    status: text('status', { enum: ORDER_LEGACY_STATUSES }).notNull(),
    description: text('description').notNull(),
    userId: uuid('user_id').notNull(),
  },
  t => [
    unique('order_history_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'order_history_order_fk', columns: [t.empresaId, t.orderId], foreignColumns: [orders.empresaId, orders.id] }),
    foreignKey({ name: 'order_history_user_fk', columns: [t.empresaId, t.userId], foreignColumns: [users.empresaId, users.id] }),
    check('order_history_status_ck', sql.raw(`"status" in (${list(ORDER_LEGACY_STATUSES)})`)),
    index('order_history_order_idx').on(t.empresaId, t.orderId, t.at),
    index('order_history_user_idx').on(t.empresaId, t.userId),
  ],
)

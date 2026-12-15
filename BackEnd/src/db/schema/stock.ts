import { ADJUSTMENT_MODES, ADJUSTMENT_REASONS, MOVEMENT_KINDS, MOVEMENT_SOURCE_TYPES, REPLENISHMENT_STATUSES } from '@sdgpd/contracts'
import { sql } from 'drizzle-orm'
import { boolean, check, date, foreignKey, index, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { branches } from './branches.ts'
import { products } from './catalog.ts'
import { companies } from './companies.ts'
import { users } from './identity.ts'

/**
 * Inventario (BE-4, ADR-BE-009). Alcance SUCURSAL (ADR-BE-002 §Alcances): toda fila lleva `branch_id`
 * con FK compuesta `(empresa_id, branch_id)` a `branches`. RLS forzado en la migración 0012.
 *
 * - `stock_balances`: el saldo por producto y sucursal (físico, reservado, tránsito de retorno,
 *   cuarentena) más el mínimo de reposición. `CHECK (reserved <= physical)` impide el stock negativo.
 * - `product_lots`: el físico repartido por lote (el lote técnico "sin lote" lleva `lot_number = ''`).
 *   La suma de `quantity` de los lotes de un producto y sucursal es `stock_balances.physical`.
 * - `inventory_movements`: el kardex, append-only (los roles de aplicación solo leen e insertan).
 */

const list = (values: readonly string[]): string => values.map(v => `'${v}'`).join(', ')

export const stockBalances = pgTable(
  'stock_balances',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    branchId: uuid('branch_id').notNull(),
    productId: uuid('product_id').notNull(),
    physical: integer('physical').notNull().default(0),
    reserved: integer('reserved').notNull().default(0),
    inReturnTransit: integer('in_return_transit').notNull().default(0),
    quarantine: integer('quarantine').notNull().default(0),
    minStock: integer('min_stock').notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('stock_balances_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('stock_balances_branch_product_uk').on(t.empresaId, t.branchId, t.productId),
    foreignKey({ name: 'stock_balances_branch_fk', columns: [t.empresaId, t.branchId], foreignColumns: [branches.empresaId, branches.id] }),
    foreignKey({ name: 'stock_balances_product_fk', columns: [t.empresaId, t.productId], foreignColumns: [products.empresaId, products.id] }),
    check('stock_balances_quantities_ck', sql`${t.physical} >= 0 and ${t.reserved} >= 0 and ${t.inReturnTransit} >= 0 and ${t.quarantine} >= 0 and ${t.minStock} >= 0`),
    check('stock_balances_reserved_ck', sql`${t.reserved} <= ${t.physical}`),
  ],
)

export const productLots = pgTable(
  'product_lots',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    branchId: uuid('branch_id').notNull(),
    productId: uuid('product_id').notNull(),
    /** Vacío en el lote técnico "sin lote". */
    lotNumber: text('lot_number').notNull().default(''),
    isUnlabeled: boolean('is_unlabeled').notNull().default(false),
    expirationDate: date('expiration_date', { mode: 'string' }),
    quantity: integer('quantity').notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('product_lots_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('product_lots_number_uk').on(t.empresaId, t.branchId, t.productId, t.lotNumber),
    foreignKey({ name: 'product_lots_branch_fk', columns: [t.empresaId, t.branchId], foreignColumns: [branches.empresaId, branches.id] }),
    foreignKey({ name: 'product_lots_product_fk', columns: [t.empresaId, t.productId], foreignColumns: [products.empresaId, products.id] }),
    check('product_lots_quantity_ck', sql`${t.quantity} >= 0`),
    check('product_lots_unlabeled_ck', sql`${t.isUnlabeled} = (${t.lotNumber} = '')`),
    index('product_lots_product_idx').on(t.empresaId, t.branchId, t.productId),
  ],
)

export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    branchId: uuid('branch_id').notNull(),
    productId: uuid('product_id').notNull(),
    lotId: uuid('lot_id'),
    kind: text('kind', { enum: MOVEMENT_KINDS }).notNull(),
    physicalDelta: integer('physical_delta').notNull().default(0),
    reservedDelta: integer('reserved_delta').notNull().default(0),
    returnTransitDelta: integer('return_transit_delta').notNull().default(0),
    quarantineDelta: integer('quarantine_delta').notNull().default(0),
    physicalAfter: integer('physical_after').notNull(),
    sourceType: text('source_type', { enum: MOVEMENT_SOURCE_TYPES }).notNull(),
    sourceId: uuid('source_id'),
    notes: text('notes').notNull().default(''),
    userId: uuid('user_id').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('inventory_movements_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'inventory_movements_branch_fk', columns: [t.empresaId, t.branchId], foreignColumns: [branches.empresaId, branches.id] }),
    foreignKey({ name: 'inventory_movements_product_fk', columns: [t.empresaId, t.productId], foreignColumns: [products.empresaId, products.id] }),
    foreignKey({ name: 'inventory_movements_lot_fk', columns: [t.empresaId, t.lotId], foreignColumns: [productLots.empresaId, productLots.id] }),
    foreignKey({ name: 'inventory_movements_user_fk', columns: [t.empresaId, t.userId], foreignColumns: [users.empresaId, users.id] }),
    check('inventory_movements_kind_ck', sql.raw(`"kind" in (${list(MOVEMENT_KINDS)})`)),
    check('inventory_movements_source_ck', sql.raw(`"source_type" in (${list(MOVEMENT_SOURCE_TYPES)})`)),
    check('inventory_movements_after_ck', sql`${t.physicalAfter} >= 0`),
    index('inventory_movements_branch_at_idx').on(t.empresaId, t.branchId, t.occurredAt, t.id),
    index('inventory_movements_product_at_idx').on(t.empresaId, t.branchId, t.productId, t.occurredAt),
  ],
)

export const stockAdjustments = pgTable(
  'stock_adjustments',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    branchId: uuid('branch_id').notNull(),
    reason: text('reason', { enum: ADJUSTMENT_REASONS }).notNull(),
    notes: text('notes').notNull().default(''),
    userId: uuid('user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('stock_adjustments_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'stock_adjustments_branch_fk', columns: [t.empresaId, t.branchId], foreignColumns: [branches.empresaId, branches.id] }),
    foreignKey({ name: 'stock_adjustments_user_fk', columns: [t.empresaId, t.userId], foreignColumns: [users.empresaId, users.id] }),
    check('stock_adjustments_reason_ck', sql.raw(`"reason" in (${list(ADJUSTMENT_REASONS)})`)),
    index('stock_adjustments_branch_at_idx').on(t.empresaId, t.branchId, t.createdAt, t.id),
  ],
)

export const stockAdjustmentLines = pgTable(
  'stock_adjustment_lines',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    adjustmentId: uuid('adjustment_id').notNull(),
    lineNo: integer('line_no').notNull(),
    productId: uuid('product_id').notNull(),
    lotId: uuid('lot_id').notNull(),
    mode: text('mode', { enum: ADJUSTMENT_MODES }).notNull(),
    quantity: integer('quantity').notNull(),
    delta: integer('delta').notNull(),
    quantityBefore: integer('quantity_before').notNull(),
    quantityAfter: integer('quantity_after').notNull(),
  },
  t => [
    unique('stock_adjustment_lines_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('stock_adjustment_lines_no_uk').on(t.empresaId, t.adjustmentId, t.lineNo),
    foreignKey({ name: 'stock_adjustment_lines_adjustment_fk', columns: [t.empresaId, t.adjustmentId], foreignColumns: [stockAdjustments.empresaId, stockAdjustments.id] }),
    foreignKey({ name: 'stock_adjustment_lines_product_fk', columns: [t.empresaId, t.productId], foreignColumns: [products.empresaId, products.id] }),
    foreignKey({ name: 'stock_adjustment_lines_lot_fk', columns: [t.empresaId, t.lotId], foreignColumns: [productLots.empresaId, productLots.id] }),
    check('stock_adjustment_lines_mode_ck', sql.raw(`"mode" in (${list(ADJUSTMENT_MODES)})`)),
    check('stock_adjustment_lines_qty_ck', sql`${t.quantity} >= 0 and ${t.quantityBefore} >= 0 and ${t.quantityAfter} >= 0`),
  ],
)

export const replenishmentRequests = pgTable(
  'replenishment_requests',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    branchId: uuid('branch_id').notNull(),
    productId: uuid('product_id').notNull(),
    status: text('status', { enum: REPLENISHMENT_STATUSES }).notNull().default('requested'),
    notes: text('notes').notNull().default(''),
    requestedBy: uuid('requested_by').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    closedAt: timestamp('closed_at', { withTimezone: true, mode: 'string' }),
    version: integer('version').notNull().default(1),
  },
  t => [
    unique('replenishment_requests_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'replenishment_requests_branch_fk', columns: [t.empresaId, t.branchId], foreignColumns: [branches.empresaId, branches.id] }),
    foreignKey({ name: 'replenishment_requests_product_fk', columns: [t.empresaId, t.productId], foreignColumns: [products.empresaId, products.id] }),
    foreignKey({ name: 'replenishment_requests_user_fk', columns: [t.empresaId, t.requestedBy], foreignColumns: [users.empresaId, users.id] }),
    check('replenishment_requests_status_ck', sql.raw(`"status" in (${list(REPLENISHMENT_STATUSES)})`)),
    // Una sola solicitud abierta por producto y sucursal.
    uniqueIndex('replenishment_requests_open_uk')
      .on(t.empresaId, t.branchId, t.productId)
      .where(sql`"status" = 'requested'`),
    index('replenishment_requests_branch_at_idx').on(t.empresaId, t.branchId, t.requestedAt),
  ],
)

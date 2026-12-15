import { DELIVERY_PRIORITIES, DELIVERY_STATUSES, RETURN_DESTINATIONS } from '@sdgpd/contracts'
import { sql } from 'drizzle-orm'
import { check, date, foreignKey, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { branches } from './branches.ts'
import { companies } from './companies.ts'
import { users } from './identity.ts'
import { orderLines, orders } from './orders.ts'
import { productLots } from './stock.ts'

/**
 * Entregas, remitos y devoluciones (BE-6, ADR-BE-005/008/009). Las líneas de la entrega (`delivery_lines`)
 * se escriben al crearla y no cambian: son lo que se cargó al camión. Remito, líneas del remito,
 * historial y recepciones de devolución son append-only por convención de la aplicación (cada cambio se
 * audita); solo `deliveries` y `stock_reservations` se actualizan. RLS forzado en la migración 0018.
 */

const list = (values: readonly string[]): string => values.map(v => `'${v}'`).join(', ')

/** Entrega: sale de `branch_id` (que puede no ser la sucursal de origen del pedido). Sin viaje hasta BE-7. */
export const deliveries = pgTable(
  'deliveries',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    orderId: uuid('order_id').notNull(),
    branchId: uuid('branch_id').notNull(),
    deliveryDate: date('delivery_date', { mode: 'string' }).notNull(),
    estimatedWindow: text('estimated_window').notNull().default(''),
    priority: text('priority', { enum: DELIVERY_PRIORITIES }).notNull().default('medium'),
    status: text('status', { enum: DELIVERY_STATUSES }).notNull().default('CREADO'),
    createdBy: uuid('created_by').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('deliveries_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'deliveries_order_fk', columns: [t.empresaId, t.orderId], foreignColumns: [orders.empresaId, orders.id] }),
    foreignKey({ name: 'deliveries_branch_fk', columns: [t.empresaId, t.branchId], foreignColumns: [branches.empresaId, branches.id] }),
    foreignKey({ name: 'deliveries_created_by_fk', columns: [t.empresaId, t.createdBy], foreignColumns: [users.empresaId, users.id] }),
    check('deliveries_status_ck', sql.raw(`"status" in (${list(DELIVERY_STATUSES)})`)),
    check('deliveries_priority_ck', sql.raw(`"priority" in (${list(DELIVERY_PRIORITIES)})`)),
    index('deliveries_order_idx').on(t.empresaId, t.orderId),
    index('deliveries_branch_date_idx').on(t.empresaId, t.branchId, t.deliveryDate),
    index('deliveries_created_by_idx').on(t.empresaId, t.createdBy),
  ],
)

export const deliveryLines = pgTable(
  'delivery_lines',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    deliveryId: uuid('delivery_id').notNull(),
    orderLineId: uuid('order_line_id').notNull(),
    dispatchedQuantity: integer('dispatched_quantity').notNull(),
  },
  t => [
    unique('delivery_lines_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('delivery_lines_order_line_uk').on(t.empresaId, t.deliveryId, t.orderLineId),
    foreignKey({ name: 'delivery_lines_delivery_fk', columns: [t.empresaId, t.deliveryId], foreignColumns: [deliveries.empresaId, deliveries.id] }),
    foreignKey({ name: 'delivery_lines_order_line_fk', columns: [t.empresaId, t.orderLineId], foreignColumns: [orderLines.empresaId, orderLines.id] }),
    check('delivery_lines_quantity_ck', sql`${t.dispatchedQuantity} > 0`),
    index('delivery_lines_order_line_idx').on(t.empresaId, t.orderLineId),
  ],
)

/** Historial de la entrega (ADR-010 §3): un evento por transición; los de reprogramación llevan fechas y motivo. */
export const deliveryHistory = pgTable(
  'delivery_history',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    deliveryId: uuid('delivery_id').notNull(),
    fromStatus: text('from_status', { enum: DELIVERY_STATUSES }),
    toStatus: text('to_status', { enum: DELIVERY_STATUSES }).notNull(),
    at: timestamp('at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    userId: uuid('user_id').notNull(),
    motivoCode: text('motivo_code'),
    motivoText: text('motivo_text').notNull().default(''),
    previousDate: date('previous_date', { mode: 'string' }),
    newDate: date('new_date', { mode: 'string' }),
  },
  t => [
    unique('delivery_history_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'delivery_history_delivery_fk', columns: [t.empresaId, t.deliveryId], foreignColumns: [deliveries.empresaId, deliveries.id] }),
    foreignKey({ name: 'delivery_history_user_fk', columns: [t.empresaId, t.userId], foreignColumns: [users.empresaId, users.id] }),
    index('delivery_history_delivery_idx').on(t.empresaId, t.deliveryId, t.at),
    index('delivery_history_user_idx').on(t.empresaId, t.userId),
  ],
)

/** Remito: uno por entrega finalizada (`registrarEntrega`). Append-only: una corrección es otro documento. */
export const deliveryNotes = pgTable(
  'delivery_notes',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    noteNumber: text('note_number').notNull(),
    deliveryId: uuid('delivery_id').notNull(),
    orderId: uuid('order_id').notNull(),
    branchId: uuid('branch_id').notNull(),
    evidenceIds: uuid('evidence_ids').array().notNull(),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('delivery_notes_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('delivery_notes_number_uk').on(t.empresaId, t.noteNumber),
    unique('delivery_notes_delivery_uk').on(t.empresaId, t.deliveryId),
    foreignKey({ name: 'delivery_notes_delivery_fk', columns: [t.empresaId, t.deliveryId], foreignColumns: [deliveries.empresaId, deliveries.id] }),
    foreignKey({ name: 'delivery_notes_order_fk', columns: [t.empresaId, t.orderId], foreignColumns: [orders.empresaId, orders.id] }),
    foreignKey({ name: 'delivery_notes_branch_fk', columns: [t.empresaId, t.branchId], foreignColumns: [branches.empresaId, branches.id] }),
    foreignKey({ name: 'delivery_notes_created_by_fk', columns: [t.empresaId, t.createdBy], foreignColumns: [users.empresaId, users.id] }),
    index('delivery_notes_order_idx').on(t.empresaId, t.orderId),
    index('delivery_notes_created_idx').on(t.empresaId, t.createdAt, t.id),
    index('delivery_notes_created_by_idx').on(t.empresaId, t.createdBy),
  ],
)

export const deliveryNoteLines = pgTable(
  'delivery_note_lines',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    noteId: uuid('note_id').notNull(),
    orderLineId: uuid('order_line_id').notNull(),
    offeredQuantity: integer('offered_quantity').notNull(),
    deliveredQuantity: integer('delivered_quantity').notNull(),
    rejectedQuantity: integer('rejected_quantity').notNull(),
    motivoCode: text('motivo_code'),
    motivoText: text('motivo_text').notNull().default(''),
    inReturnTransitQuantity: integer('in_return_transit_quantity').notNull().default(0),
  },
  t => [
    unique('delivery_note_lines_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('delivery_note_lines_order_line_uk').on(t.empresaId, t.noteId, t.orderLineId),
    foreignKey({ name: 'delivery_note_lines_note_fk', columns: [t.empresaId, t.noteId], foreignColumns: [deliveryNotes.empresaId, deliveryNotes.id] }),
    foreignKey({ name: 'delivery_note_lines_order_line_fk', columns: [t.empresaId, t.orderLineId], foreignColumns: [orderLines.empresaId, orderLines.id] }),
    check(
      'delivery_note_lines_quantities_ck',
      sql`${t.deliveredQuantity} >= 0 and ${t.rejectedQuantity} >= 0 and ${t.offeredQuantity} = ${t.deliveredQuantity} + ${t.rejectedQuantity} and ${t.inReturnTransitQuantity} >= 0 and ${t.inReturnTransitQuantity} <= ${t.rejectedQuantity}`,
    ),
    index('delivery_note_lines_order_line_idx').on(t.empresaId, t.orderLineId),
  ],
)

/** Confirmación de recepción de una devolución en el depósito (ADR-BE-009, sub-decisión 6). */
export const returnReceipts = pgTable(
  'return_receipts',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    noteId: uuid('note_id').notNull(),
    branchId: uuid('branch_id').notNull(),
    notes: text('notes').notNull().default(''),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('return_receipts_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'return_receipts_note_fk', columns: [t.empresaId, t.noteId], foreignColumns: [deliveryNotes.empresaId, deliveryNotes.id] }),
    foreignKey({ name: 'return_receipts_branch_fk', columns: [t.empresaId, t.branchId], foreignColumns: [branches.empresaId, branches.id] }),
    foreignKey({ name: 'return_receipts_created_by_fk', columns: [t.empresaId, t.createdBy], foreignColumns: [users.empresaId, users.id] }),
    index('return_receipts_note_idx').on(t.empresaId, t.noteId),
    index('return_receipts_branch_idx').on(t.empresaId, t.branchId),
    index('return_receipts_created_by_idx').on(t.empresaId, t.createdBy),
  ],
)

export const returnReceiptLines = pgTable(
  'return_receipt_lines',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    receiptId: uuid('receipt_id').notNull(),
    noteLineId: uuid('note_line_id').notNull(),
    receivedQuantity: integer('received_quantity').notNull(),
    missingQuantity: integer('missing_quantity').notNull().default(0),
    destination: text('destination', { enum: RETURN_DESTINATIONS }).notNull(),
    lotId: uuid('lot_id'),
  },
  t => [
    unique('return_receipt_lines_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'return_receipt_lines_receipt_fk', columns: [t.empresaId, t.receiptId], foreignColumns: [returnReceipts.empresaId, returnReceipts.id] }),
    foreignKey({ name: 'return_receipt_lines_note_line_fk', columns: [t.empresaId, t.noteLineId], foreignColumns: [deliveryNoteLines.empresaId, deliveryNoteLines.id] }),
    foreignKey({ name: 'return_receipt_lines_lot_fk', columns: [t.empresaId, t.lotId], foreignColumns: [productLots.empresaId, productLots.id] }),
    check('return_receipt_lines_destination_ck', sql.raw(`"destination" in (${list(RETURN_DESTINATIONS)})`)),
    check('return_receipt_lines_quantity_ck', sql`${t.receivedQuantity} >= 0 and ${t.missingQuantity} >= 0 and ${t.receivedQuantity} + ${t.missingQuantity} >= 1`),
    index('return_receipt_lines_note_line_idx').on(t.empresaId, t.noteLineId),
    index('return_receipt_lines_receipt_idx').on(t.empresaId, t.receiptId),
    index('return_receipt_lines_lot_idx').on(t.empresaId, t.lotId),
  ],
)

/**
 * Dónde está reservada cada línea de pedido (ADR-BE-009, decisión 2): una fila por línea y sucursal. La
 * suma por sucursal y producto de estas filas es lo que aporta al `reserved` de `stock_balances`. La
 * reserva nace en la sucursal de origen del pedido, se traslada al crear una entrega desde otra y se
 * consume al despachar.
 */
export const stockReservations = pgTable(
  'stock_reservations',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    orderLineId: uuid('order_line_id').notNull(),
    branchId: uuid('branch_id').notNull(),
    quantity: integer('quantity').notNull(),
    version: integer('version').notNull().default(1),
  },
  t => [
    unique('stock_reservations_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('stock_reservations_line_branch_uk').on(t.empresaId, t.orderLineId, t.branchId),
    foreignKey({ name: 'stock_reservations_order_line_fk', columns: [t.empresaId, t.orderLineId], foreignColumns: [orderLines.empresaId, orderLines.id] }),
    foreignKey({ name: 'stock_reservations_branch_fk', columns: [t.empresaId, t.branchId], foreignColumns: [branches.empresaId, branches.id] }),
    check('stock_reservations_quantity_ck', sql`${t.quantity} >= 0`),
    index('stock_reservations_branch_idx').on(t.empresaId, t.branchId),
  ],
)

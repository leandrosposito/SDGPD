import type { AllowedTransition, Delivery, DeliveryNote, DeliveryStatus, DeliverySummary } from '@sdgpd/contracts'
import { DELIVERY_STATUSES } from '@sdgpd/contracts'
import { asc, eq, inArray, type InferSelectModel, sql } from 'drizzle-orm'
import { auditedEntity } from '../db/command.ts'
import type { ReadTx } from '../db/database.ts'
import {
  deliveries,
  deliveryHistory,
  deliveryLines,
  deliveryNoteLines,
  deliveryNotes,
  orderLines,
  orders,
  returnReceiptLines,
  tripStopDeliveries,
  users,
} from '../db/schema/index.ts'
import { toInstant } from '../settings/identity.queries.ts'

export const deliveryEntity = auditedEntity(deliveries, 'delivery')
export const deliveryLineEntity = auditedEntity(deliveryLines, 'delivery-line')
export const deliveryHistoryEntity = auditedEntity(deliveryHistory, 'delivery-history')
export const noteEntity = auditedEntity(deliveryNotes, 'delivery-note')
export const noteLineEntity = auditedEntity(deliveryNoteLines, 'delivery-note-line')

/**
 * Transiciones posibles desde un estado, calculadas en el servidor (ADR-010 §3). Una por cada estado
 * distinto del actual; las no permitidas llevan su `reasonCode` (kebab-case). En BE-6: se despacha desde
 * `CREADO`; `FINALIZADO` solo se alcanza registrando la entrega (que crea el remito); reprogramar y
 * cancelar son desde `CREADO` (desde la calle, lo resuelven las paradas del viaje: BE-7).
 */
export function allowedTransitionsOf(from: DeliveryStatus): AllowedTransition[] {
  const rule = (to: DeliveryStatus): { allowed: boolean; reasonCode: string | null } => {
    if (from === 'FINALIZADO') return { allowed: false, reasonCode: 'delivery-finalized' }
    if (from === 'CANCELADO') return { allowed: false, reasonCode: 'delivery-cancelled' }
    if (from === 'REPROGRAMADO') return { allowed: false, reasonCode: 'delivery-reprogramming' }
    if (from === 'CREADO') {
      if (to === 'EN_TRANSITO' || to === 'CANCELADO' || to === 'REPROGRAMADO') return { allowed: true, reasonCode: null }
      return { allowed: false, reasonCode: 'not-dispatched' }
    }
    // EN_TRANSITO
    if (to === 'FINALIZADO') return { allowed: true, reasonCode: null }
    if (to === 'CREADO') return { allowed: false, reasonCode: 'only-by-reprogram' }
    return { allowed: false, reasonCode: to === 'REPROGRAMADO' ? 'reprogram-from-trip' : 'use-register-delivery' }
  }
  return DELIVERY_STATUSES.filter(to => to !== from).map(to => ({ transition: to, ...rule(to) }))
}

type DeliveryRow = InferSelectModel<typeof deliveries>
type OrderRow = InferSelectModel<typeof orders>

function summaryFields(d: DeliveryRow, order: OrderRow, noteId: string | null, trip: { tripId: string | null; stopId: string | null }) {
  return {
    id: d.id,
    orderId: d.orderId,
    orderNumber: order.orderNumber,
    branchId: d.branchId,
    clientName: order.clientName,
    address: order.deliveryAddress,
    zone: order.clientZone,
    date: d.deliveryDate,
    estimatedWindow: d.estimatedWindow,
    priority: d.priority,
    status: d.status,
    allowedTransitions: allowedTransitionsOf(d.status),
    deliveryNoteId: noteId,
    tripId: trip.tripId,
    stopId: trip.stopId,
    version: d.version,
    createdAt: toInstant(d.createdAt),
  }
}

/** Lo que el listado trae por fila: la entrega, su pedido y la cantidad de líneas. */
export type DeliveryListRow = { d: DeliveryRow; o: OrderRow; lineCount: number; noteId: string | null; tripId: string | null; stopId: string | null }

export function toDeliverySummary(row: DeliveryListRow): DeliverySummary {
  return { ...summaryFields(row.d, row.o, row.noteId, row), lineCount: row.lineCount }
}

/** Subconsultas del listado, con nombres escritos a mano (Drizzle no califica columnas en un select simple). */
export const lineCountExpr = sql<number>`(select count(*)::int from delivery_lines dl where dl.delivery_id = "deliveries"."id")`
export const tripIdExpr = sql<string | null>`(select tsd.trip_id from trip_stop_deliveries tsd where tsd.delivery_id = "deliveries"."id")`
export const stopIdExpr = sql<string | null>`(select tsd.stop_id from trip_stop_deliveries tsd where tsd.delivery_id = "deliveries"."id")`
export const noteIdExpr = sql<string | null>`(select dn.id from delivery_notes dn where dn.delivery_id = "deliveries"."id")`

export async function loadDelivery(select: ReadTx['select'], id: string): Promise<Delivery | null> {
  const row = (await select({ d: deliveries, o: orders }).from(deliveries).innerJoin(orders, eq(orders.id, deliveries.orderId)).where(eq(deliveries.id, id)))[0]
  if (row === undefined) return null
  const note = (await select({ id: deliveryNotes.id }).from(deliveryNotes).where(eq(deliveryNotes.deliveryId, id)))[0]
  const assignment = (await select({ tripId: tripStopDeliveries.tripId, stopId: tripStopDeliveries.stopId }).from(tripStopDeliveries).where(eq(tripStopDeliveries.deliveryId, id)))[0]
  const lines = await select({ l: deliveryLines, productId: orderLines.productId, sku: orderLines.sku, name: orderLines.name })
    .from(deliveryLines)
    .innerJoin(orderLines, eq(orderLines.id, deliveryLines.orderLineId))
    .where(eq(deliveryLines.deliveryId, id))
    .orderBy(asc(orderLines.lineNo))
  const history = await select({ h: deliveryHistory, userName: users.fullName })
    .from(deliveryHistory)
    .innerJoin(users, eq(users.id, deliveryHistory.userId))
    .where(eq(deliveryHistory.deliveryId, id))
    .orderBy(asc(deliveryHistory.at), asc(deliveryHistory.id))
  return {
    ...summaryFields(row.d, row.o, note?.id ?? null, { tripId: assignment?.tripId ?? null, stopId: assignment?.stopId ?? null }),
    lines: lines.map(({ l, productId, sku, name }) => ({ id: l.id, orderLineId: l.orderLineId, productId, sku, name, dispatchedQuantity: l.dispatchedQuantity })),
    history: history.map(({ h, userName }) => ({
      id: h.id,
      from: h.fromStatus,
      to: h.toStatus,
      at: toInstant(h.at),
      userId: h.userId,
      userName,
      motivoCode: h.motivoCode,
      motivoText: h.motivoText,
      previousDate: h.previousDate,
      newDate: h.newDate,
    })),
  }
}

/** Remitos (con líneas y pendiente de retorno) por id de remito. */
export async function loadNotes(select: ReadTx['select'], noteIds: string[]): Promise<DeliveryNote[]> {
  if (noteIds.length === 0) return []
  const notes = await select({ n: deliveryNotes, orderNumber: orders.orderNumber, createdByName: users.fullName })
    .from(deliveryNotes)
    .innerJoin(orders, eq(orders.id, deliveryNotes.orderId))
    .innerJoin(users, eq(users.id, deliveryNotes.createdBy))
    .where(inArray(deliveryNotes.id, noteIds))
  const lines = await select({ l: deliveryNoteLines, sku: orderLines.sku, name: orderLines.name, lineNo: orderLines.lineNo })
    .from(deliveryNoteLines)
    .innerJoin(orderLines, eq(orderLines.id, deliveryNoteLines.orderLineId))
    .where(inArray(deliveryNoteLines.noteId, noteIds))
    .orderBy(asc(orderLines.lineNo))
  const confirmed = await select({ noteLineId: returnReceiptLines.noteLineId, qty: sql<number>`sum(${returnReceiptLines.receivedQuantity} + ${returnReceiptLines.missingQuantity})::int` })
    .from(returnReceiptLines)
    .innerJoin(deliveryNoteLines, eq(deliveryNoteLines.id, returnReceiptLines.noteLineId))
    .where(inArray(deliveryNoteLines.noteId, noteIds))
    .groupBy(returnReceiptLines.noteLineId)
  const confirmedBy = new Map(confirmed.map(c => [c.noteLineId, c.qty]))
  const order = new Map(noteIds.map((id, i) => [id, i]))
  return notes
    .map(({ n, orderNumber, createdByName }) => {
      const own = lines.filter(l => l.l.noteId === n.id)
      return {
        id: n.id,
        noteNumber: n.noteNumber,
        deliveryId: n.deliveryId,
        orderId: n.orderId,
        orderNumber,
        branchId: n.branchId,
        createdAt: toInstant(n.createdAt),
        createdBy: n.createdBy,
        createdByName,
        evidenceIds: n.evidenceIds,
        // Rechazo total (ADR-002): todas las líneas ofrecidas se rechazaron por completo.
        isTotalRejection: own.length > 0 && own.every(l => l.l.offeredQuantity > 0 && l.l.rejectedQuantity === l.l.offeredQuantity),
        lines: own.map(({ l, sku, name }) => ({
          id: l.id,
          orderLineId: l.orderLineId,
          sku,
          name,
          offeredQuantity: l.offeredQuantity,
          deliveredQuantity: l.deliveredQuantity,
          rejectedQuantity: l.rejectedQuantity,
          motivoCode: l.motivoCode,
          motivoText: l.motivoText,
          inReturnTransitQuantity: l.inReturnTransitQuantity,
          pendingReturnQuantity: l.inReturnTransitQuantity - (confirmedBy.get(l.id) ?? 0),
        })),
      }
    })
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
}

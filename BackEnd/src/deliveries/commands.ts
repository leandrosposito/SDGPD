import { asc, and, eq, inArray } from 'drizzle-orm'
import type { DeliveryErrorCode } from '@sdgpd/contracts'
import type { CommandTx } from '../db/command.ts'
import { newId } from '../db/ids.ts'
import type { deliveries } from '../db/schema/index.ts'
import { deliveryLines, files, motivos, orderLines, orders } from '../db/schema/index.ts'
import { BusinessRuleError } from '../http/errors.ts'
import { orderLineEntity } from '../orders/orders.queries.ts'
import { consumeLineReservation } from '../orders/reservations.ts'
import { addReturnTransit, dispatchStock, lockStockKeys } from '../stock/ledger.ts'
import { deliveryEntity, deliveryHistoryEntity, noteEntity, noteLineEntity } from './deliveries.queries.ts'

export type DeliveryRow = typeof deliveries.$inferSelect

const rule = (code: DeliveryErrorCode, message: string, details?: Record<string, unknown>): BusinessRuleError => new BusinessRuleError(code, message, details)

/** Un motivo activo del catálogo del tipo pedido; `OTRO` exige texto. */
export async function resolveMotivo(tx: CommandTx, tipo: 'rechazo' | 'reprogramacion' | 'no-entrega', code: string | undefined, text: string) {
  if (code === undefined) throw rule('invalid-motivo', 'Falta el motivo')
  const motivo = (await tx.select().from(motivos).where(and(eq(motivos.tipo, tipo), eq(motivos.codigo, code), eq(motivos.activo, true))))[0]
  if (motivo === undefined) throw rule('invalid-motivo', 'El motivo no existe o no está activo', { motivoCode: code, tipo })
  if (motivo.codigo === 'OTRO' && text === '') throw rule('invalid-motivo', 'El motivo OTRO exige un texto', { motivoCode: code })
  return motivo
}

/** Los archivos referenciados tienen que ser de la empresa y estar subidos (evidencia, firma, fotos). */
export async function assertFilesUploaded(tx: CommandTx, ids: readonly string[]): Promise<void> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return
  const found = await tx.select({ id: files.id }).from(files).where(and(inArray(files.id, unique), eq(files.status, 'uploaded')))
  const missing = unique.filter(id => !found.some(f => f.id === id))
  if (missing.length > 0) throw new BusinessRuleError('invalid-file', 'Hay archivos que no existen o no se subieron', { fileIds: missing })
}

export async function recordHistory(
  tx: CommandTx,
  deliveryId: string,
  from: DeliveryRow['status'],
  to: DeliveryRow['status'],
  extra: { motivoCode?: string; motivoText?: string; previousDate?: string; newDate?: string } = {},
): Promise<void> {
  await tx.insert(deliveryHistoryEntity, { id: newId(), empresaId: tx.actor.empresaId, deliveryId, fromStatus: from, toStatus: to, userId: tx.actor.userId, ...extra })
}

export type RegisterLineInput = { orderLineId: string; deliveredQuantity: number; rejectedQuantity: number; motivoCode?: string | undefined; motivoText: string }

/**
 * Registra la entrega de una entrega `EN_TRANSITO`: único camino a `FINALIZADO` (ADR-BE-005). Por línea,
 * `entregada + rechazada = despachada`; un rechazo pide motivo del catálogo (`motivoTipo`: `rechazo` al
 * registrar, `no-entrega` al cerrar una parada no visitada) y evidencia si el motivo la exige; si dispara
 * logística inversa, lo rechazado queda en tránsito de retorno. Crea el remito y suma lo entregado a las
 * líneas del pedido. Devuelve el id del remito.
 */
export async function registerDelivery(
  tx: CommandTx,
  delivery: DeliveryRow,
  input: { version: number; lines: RegisterLineInput[]; evidenceIds: string[]; motivoTipo?: 'rechazo' | 'no-entrega' },
): Promise<string> {
  if (delivery.status !== 'EN_TRANSITO') {
    throw rule('invalid-transition', `La entrega está ${delivery.status}: registrar pide EN_TRANSITO`, { status: delivery.status, expected: 'EN_TRANSITO' })
  }
  await assertFilesUploaded(tx, input.evidenceIds)
  const dispatched = await tx
    .select({ l: deliveryLines, line: orderLines })
    .from(deliveryLines)
    .innerJoin(orderLines, eq(orderLines.id, deliveryLines.orderLineId))
    .where(eq(deliveryLines.deliveryId, delivery.id))
    .orderBy(asc(orderLines.lineNo))
    .for('update', { of: orderLines })
  const byLine = new Map(dispatched.map(d => [d.l.orderLineId, d]))
  if (input.lines.length !== dispatched.length || input.lines.some(l => !byLine.has(l.orderLineId))) {
    throw rule('invalid-line', 'Hay que informar exactamente las líneas de la entrega', { expected: dispatched.map(d => d.l.orderLineId) })
  }

  const resolved = []
  for (const line of input.lines) {
    const entry = byLine.get(line.orderLineId)
    if (entry === undefined) throw rule('invalid-line', 'La línea no es de la entrega', { orderLineId: line.orderLineId })
    if (line.deliveredQuantity + line.rejectedQuantity !== entry.l.dispatchedQuantity) {
      throw rule('over-delivery', 'Entregada + rechazada tiene que ser igual a lo despachado', {
        orderLineId: line.orderLineId,
        dispatched: entry.l.dispatchedQuantity,
        delivered: line.deliveredQuantity,
        rejected: line.rejectedQuantity,
      })
    }
    if (entry.line.deliveredQuantity + line.deliveredQuantity > entry.line.quantity) {
      throw rule('over-delivery', 'Se entrega más de lo pedido', { orderLineId: line.orderLineId, ordered: entry.line.quantity, alreadyDelivered: entry.line.deliveredQuantity })
    }
    const motivo = line.rejectedQuantity > 0 ? await resolveMotivo(tx, input.motivoTipo ?? 'rechazo', line.motivoCode, line.motivoText) : null
    if (motivo?.requiereEvidencia === true && input.evidenceIds.length === 0) {
      throw rule('evidence-required', 'El motivo exige evidencia', { orderLineId: line.orderLineId, motivoCode: motivo.codigo })
    }
    resolved.push({ line, entry, motivo })
  }

  const noteId = newId()
  await tx.insert(noteEntity, {
    id: noteId,
    empresaId: tx.actor.empresaId,
    noteNumber: await tx.nextNumber('REM'),
    deliveryId: delivery.id,
    orderId: delivery.orderId,
    branchId: delivery.branchId,
    evidenceIds: input.evidenceIds,
    createdBy: tx.actor.userId,
  })
  const returns = []
  for (const { line, entry, motivo } of resolved) {
    // Al cerrar una parada no visitada la mercadería vuelve siempre; con un rechazo, solo si el motivo lo dispara.
    const returns_ = motivo === null ? 0 : input.motivoTipo === 'no-entrega' || motivo.disparaLogisticaInversa ? line.rejectedQuantity : 0
    await tx.insert(noteLineEntity, {
      id: newId(),
      empresaId: tx.actor.empresaId,
      noteId,
      orderLineId: line.orderLineId,
      offeredQuantity: entry.l.dispatchedQuantity,
      deliveredQuantity: line.deliveredQuantity,
      rejectedQuantity: line.rejectedQuantity,
      motivoCode: motivo?.codigo ?? null,
      motivoText: motivo === null ? '' : line.motivoText || motivo.descripcion,
      inReturnTransitQuantity: returns_,
    })
    if (line.deliveredQuantity > 0) {
      await tx.update(orderLineEntity, entry.line.id, entry.line.version, { deliveredQuantity: entry.line.deliveredQuantity + line.deliveredQuantity })
    }
    if (returns_ > 0) returns.push({ productId: entry.line.productId, quantity: returns_ })
  }
  await lockStockKeys(tx, returns.map(r => ({ branchId: delivery.branchId, productId: r.productId })))
  for (const r of returns) await addReturnTransit(tx, { branchId: delivery.branchId, productId: r.productId, quantity: r.quantity, deliveryId: delivery.id })

  await tx.update(deliveryEntity, delivery.id, input.version, { status: 'FINALIZADO' })
  await recordHistory(tx, delivery.id, 'EN_TRANSITO', 'FINALIZADO')
  return noteId
}

/** Reprograma una entrega `CREADO` a otra fecha (con el motivo ya resuelto): vuelve a `CREADO` y deja los dos eventos. */
export async function reprogramCreated(
  tx: CommandTx,
  delivery: DeliveryRow,
  input: { version: number; newDate: string; motivoCode: string; motivoText: string },
): Promise<void> {
  await tx.update(deliveryEntity, delivery.id, input.version, { deliveryDate: input.newDate })
  const event = { motivoCode: input.motivoCode, motivoText: input.motivoText, previousDate: delivery.deliveryDate, newDate: input.newDate }
  await recordHistory(tx, delivery.id, 'CREADO', 'REPROGRAMADO', event)
  await recordHistory(tx, delivery.id, 'REPROGRAMADO', 'CREADO', event)
}

/**
 * Despacha una entrega `CREADO` (`EN_TRANSITO`): consume su reserva y baja el físico por lote FEFO (ADR-BE-009).
 * La usan el despacho de una entrega y salir a la calle con un viaje (todas sus entregas, todo o nada).
 */
export async function dispatchCreated(tx: CommandTx, delivery: DeliveryRow, version: number): Promise<void> {
  await tx.update(deliveryEntity, delivery.id, version, { status: 'EN_TRANSITO' })
  const lines = await tx
    .select({ l: deliveryLines, productId: orderLines.productId })
    .from(deliveryLines)
    .innerJoin(orderLines, eq(orderLines.id, deliveryLines.orderLineId))
    .where(eq(deliveryLines.deliveryId, delivery.id))
    .orderBy(asc(orderLines.lineNo))
  await lockStockKeys(tx, lines.map(({ productId }) => ({ branchId: delivery.branchId, productId })))
  const orderNumber = (await tx.select({ n: orders.orderNumber }).from(orders).where(eq(orders.id, delivery.orderId)))[0]?.n ?? ''
  for (const { l, productId } of lines) {
    await consumeLineReservation(tx, l.orderLineId, delivery.branchId, l.dispatchedQuantity)
    await dispatchStock(tx, { branchId: delivery.branchId, productId, quantity: l.dispatchedQuantity, deliveryId: delivery.id, notes: orderNumber })
  }
  await recordHistory(tx, delivery.id, 'CREADO', 'EN_TRANSITO')
}

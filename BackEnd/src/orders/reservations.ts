import { and, eq } from 'drizzle-orm'
import { auditedEntity, type CommandTx } from '../db/command.ts'
import { newId } from '../db/ids.ts'
import { stockReservations } from '../db/schema/index.ts'
import { releaseReservation, reserveStock } from '../stock/ledger.ts'

export const reservationEntity = auditedEntity(stockReservations, 'stock-reservation')

export type LineRef = { orderId: string; orderLineId: string; productId: string; orderNumber: string }

const rowOf = (tx: CommandTx, orderLineId: string, branchId: string) =>
  tx
    .select()
    .from(stockReservations)
    .where(and(eq(stockReservations.orderLineId, orderLineId), eq(stockReservations.branchId, branchId)))
    .for('update')

/**
 * Reserva de una línea de pedido en una sucursal (ADR-BE-009, decisión 2): mueve `stock_balances.reserved`
 * con su movimiento de kardex Y lleva la cuenta de DÓNDE está reservada cada línea (`stock_reservations`),
 * que es lo que permite trasladarla al crear una entrega desde otra sucursal, consumirla al despachar o
 * liberarla al cancelar. Requiere `lockStockKeys` para (sucursal, producto).
 */
export async function reserveLine(tx: CommandTx, line: LineRef, branchId: string, quantity: number): Promise<void> {
  if (quantity <= 0) return
  await reserveStock(tx, { branchId, productId: line.productId, quantity, source: { type: 'order', id: line.orderId }, notes: line.orderNumber })
  const row = (await rowOf(tx, line.orderLineId, branchId))[0]
  if (row === undefined) {
    await tx.insert(reservationEntity, { id: newId(), empresaId: tx.actor.empresaId, orderLineId: line.orderLineId, branchId, quantity })
  } else {
    await tx.update(reservationEntity, row.id, row.version, { quantity: row.quantity + quantity })
  }
}

/** Libera `quantity` de la reserva de la línea en esa sucursal (cancelar, trasladar). */
export async function releaseLine(tx: CommandTx, line: LineRef, branchId: string, quantity: number): Promise<void> {
  if (quantity <= 0) return
  const row = (await rowOf(tx, line.orderLineId, branchId))[0]
  if (row === undefined || row.quantity < quantity) throw new Error(`la línea ${line.orderLineId} no tiene ${quantity} reservadas en ${branchId}`)
  await releaseReservation(tx, { branchId, productId: line.productId, quantity, source: { type: 'order', id: line.orderId }, notes: line.orderNumber })
  await tx.update(reservationEntity, row.id, row.version, { quantity: row.quantity - quantity })
}

/** Reservas vigentes de una línea (una por sucursal), bloqueadas FOR UPDATE. */
export function reservationsOf(tx: CommandTx, orderLineId: string) {
  return tx.select().from(stockReservations).where(eq(stockReservations.orderLineId, orderLineId)).for('update')
}

/**
 * Descuenta la reserva de la línea en la sucursal de despacho, sin tocar el saldo: el que baja el
 * `reserved` y el físico es `dispatchStock`, que es quien despacha.
 */
export async function consumeLineReservation(tx: CommandTx, orderLineId: string, branchId: string, quantity: number): Promise<void> {
  const row = (await rowOf(tx, orderLineId, branchId))[0]
  if (row === undefined || row.quantity < quantity) throw new Error(`la línea ${orderLineId} no tiene ${quantity} reservadas en ${branchId} para despachar`)
  await tx.update(reservationEntity, row.id, row.version, { quantity: row.quantity - quantity })
}

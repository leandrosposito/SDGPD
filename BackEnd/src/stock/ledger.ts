import type { AdjustmentLineRequest, StockErrorCode } from '@sdgpd/contracts'
import { and, asc, eq, gt, type InferSelectModel } from 'drizzle-orm'
import { auditedEntity, type CommandTx } from '../db/command.ts'
import { newId } from '../db/ids.ts'
import { inventoryMovements, productLots, stockAdjustmentLines, stockAdjustments, stockBalances } from '../db/schema/index.ts'
import { BusinessRuleError } from '../http/errors.ts'

/** Entidades auditadas del inventario (ADR-BE-005 › Auditoría). */
export const balanceEntity = auditedEntity(stockBalances, 'stock-balance')
export const lotEntity = auditedEntity(productLots, 'product-lot')
export const movementEntity = auditedEntity(inventoryMovements, 'inventory-movement')
export const adjustmentEntity = auditedEntity(stockAdjustments, 'stock-adjustment')
export const adjustmentLineEntity = auditedEntity(stockAdjustmentLines, 'stock-adjustment-line')

type BalanceRow = InferSelectModel<typeof stockBalances>
type LotRow = InferSelectModel<typeof productLots>

const rule = (code: StockErrorCode, message: string, details?: Record<string, unknown>): BusinessRuleError =>
  new BusinessRuleError(code, message, details)

/**
 * Serializa los comandos que tocan el saldo de un producto en una sucursal (advisory lock de
 * transacción). Evita el doble alta de la fila de saldo o de un lote y el write skew sobre el físico.
 * Se piden TODAS las claves de un comando juntas y ordenadas, para que dos comandos con los mismos
 * productos en otro orden no se bloqueen entre sí (deadlock).
 */
export async function lockBalances(tx: CommandTx, branchId: string, productIds: readonly string[]): Promise<void> {
  for (const productId of [...new Set(productIds)].sort()) await tx.lockScope(`stock:${branchId}:${productId}`)
}

/** El saldo del producto en la sucursal, bloqueado FOR UPDATE; lo crea en cero si todavía no existe. Requiere `lockBalances`. */
export async function balanceFor(tx: CommandTx, branchId: string, productId: string): Promise<BalanceRow> {
  const where = and(eq(stockBalances.branchId, branchId), eq(stockBalances.productId, productId))
  const found = (await tx.select().from(stockBalances).where(where).for('update'))[0]
  if (found !== undefined) return found
  await tx.insert(balanceEntity, { id: newId(), empresaId: tx.actor.empresaId, branchId, productId })
  const created = (await tx.select().from(stockBalances).where(where).for('update'))[0]
  if (created === undefined) throw new Error('el saldo recién creado no quedó visible')
  return created
}

/** El lote por id, solo si es de ese producto y esa sucursal; 422 `invalid-lot` si no. */
async function lotById(tx: CommandTx, branchId: string, productId: string, lotId: string): Promise<LotRow> {
  const lot = (
    await tx
      .select()
      .from(productLots)
      .where(and(eq(productLots.id, lotId), eq(productLots.branchId, branchId), eq(productLots.productId, productId)))
      .for('update')
  )[0]
  if (lot === undefined) throw rule('invalid-lot', 'El lote no es de ese producto en esa sucursal', { lotId, productId })
  return lot
}

/**
 * El lote al que apunta una línea de ajuste (sub-decisión 2 de ADR-BE-009): por `lotId`; por
 * `lotNumber` (el que exista o uno nuevo, solo al sumar); o el lote técnico "sin lote". Un lote que no
 * existe solo se crea al sumar: restar o fijar sobre algo inexistente es 422 `lot-not-found`.
 */
async function resolveLot(tx: CommandTx, branchId: string, line: AdjustmentLineRequest): Promise<LotRow> {
  if (line.lotId !== undefined) return lotById(tx, branchId, line.productId, line.lotId)
  const lotNumber = line.lotNumber ?? ''
  const existing = (
    await tx
      .select()
      .from(productLots)
      .where(and(eq(productLots.branchId, branchId), eq(productLots.productId, line.productId), eq(productLots.lotNumber, lotNumber)))
      .for('update')
  )[0]
  if (existing !== undefined) return existing
  if (line.mode !== 'increase') {
    throw rule('lot-not-found', 'El lote no existe: solo se puede sumar a un lote nuevo', { productId: line.productId, lotNumber })
  }
  const id = newId()
  await tx.insert(lotEntity, {
    id,
    empresaId: tx.actor.empresaId,
    branchId,
    productId: line.productId,
    lotNumber,
    isUnlabeled: lotNumber === '',
    expirationDate: lotNumber === '' ? null : (line.expirationDate ?? null),
  })
  const created = (await tx.select().from(productLots).where(eq(productLots.id, id)))[0]
  if (created === undefined) throw new Error('el lote recién creado no quedó visible')
  return created
}

export type AppliedAdjustment = {
  lotId: string
  quantityBefore: number
  quantityAfter: number
  delta: number
}

/**
 * Aplica una línea de ajuste dentro de la transacción del comando: lote, saldo y kardex juntos
 * (ADR-BE-009, decisión 1). Requiere `lockBalances` para el producto. Rechaza el stock negativo
 * (`negative-stock`: ni el lote ni el físico total por debajo de lo reservado) y el ajuste que no
 * cambia nada (`adjustment-no-change`).
 */
export async function applyAdjustmentLine(
  tx: CommandTx,
  params: { branchId: string; adjustmentId: string; notes: string; line: AdjustmentLineRequest },
): Promise<AppliedAdjustment> {
  const { branchId, line } = params
  const lot = await resolveLot(tx, branchId, line)
  const before = lot.quantity
  const after = line.mode === 'increase' ? before + line.quantity : line.mode === 'decrease' ? before - line.quantity : line.quantity
  if (after < 0) throw rule('negative-stock', 'El lote no tiene tanta cantidad', { lotId: lot.id, available: before, requested: line.quantity })
  const delta = after - before
  if (delta === 0) throw rule('adjustment-no-change', 'El ajuste no cambia la cantidad del lote', { lotId: lot.id, quantity: before })

  const balance = await balanceFor(tx, branchId, line.productId)
  const physicalAfter = balance.physical + delta
  if (physicalAfter < balance.reserved) {
    throw rule('negative-stock', 'El físico quedaría por debajo de lo reservado', { productId: line.productId, physical: balance.physical, reserved: balance.reserved, delta })
  }

  await tx.update(lotEntity, lot.id, lot.version, { quantity: after })
  await tx.update(balanceEntity, balance.id, balance.version, { physical: physicalAfter })
  await tx.insert(movementEntity, {
    id: newId(),
    empresaId: tx.actor.empresaId,
    branchId,
    productId: line.productId,
    lotId: lot.id,
    kind: 'adjustment',
    physicalDelta: delta,
    physicalAfter,
    sourceType: 'stock-adjustment',
    sourceId: params.adjustmentId,
    notes: params.notes,
    userId: tx.actor.userId,
  })
  return { lotId: lot.id, quantityBefore: before, quantityAfter: after, delta }
}

export type ReservationSource = { type: 'order' | 'delivery'; id: string }

/**
 * Reserva `quantity` de un producto en la sucursal (ADR-BE-009, decisión 2): `reserved += quantity`,
 * sin lote, con su movimiento de kardex. 422 `insufficient-stock` si el disponible (físico − reservado)
 * no alcanza. Requiere `lockBalances` para el producto.
 */
export async function reserveStock(
  tx: CommandTx,
  params: { branchId: string; productId: string; quantity: number; source: ReservationSource; notes?: string },
): Promise<void> {
  const balance = await balanceFor(tx, params.branchId, params.productId)
  const available = balance.physical - balance.reserved
  if (available < params.quantity) {
    throw rule('insufficient-stock', 'No hay stock disponible suficiente', { productId: params.productId, available, requested: params.quantity })
  }
  await tx.update(balanceEntity, balance.id, balance.version, { reserved: balance.reserved + params.quantity })
  await insertReservationMovement(tx, params, 'reservation', params.quantity, balance.physical)
}

/** Libera `quantity` de la reserva (cancelar un pedido). Requiere `lockBalances`. Nunca deja `reserved` negativo. */
export async function releaseReservation(
  tx: CommandTx,
  params: { branchId: string; productId: string; quantity: number; source: ReservationSource; notes?: string },
): Promise<void> {
  const balance = await balanceFor(tx, params.branchId, params.productId)
  if (balance.reserved < params.quantity) {
    throw rule('negative-stock', 'La reserva a liberar supera lo reservado', { productId: params.productId, reserved: balance.reserved, requested: params.quantity })
  }
  await tx.update(balanceEntity, balance.id, balance.version, { reserved: balance.reserved - params.quantity })
  await insertReservationMovement(tx, params, 'reservation-release', -params.quantity, balance.physical)
}

async function insertReservationMovement(
  tx: CommandTx,
  params: { branchId: string; productId: string; source: ReservationSource; notes?: string },
  kind: 'reservation' | 'reservation-release',
  reservedDelta: number,
  physicalAfter: number,
): Promise<void> {
  await tx.insert(movementEntity, {
    id: newId(),
    empresaId: tx.actor.empresaId,
    branchId: params.branchId,
    productId: params.productId,
    kind,
    reservedDelta,
    physicalAfter,
    sourceType: params.source.type,
    sourceId: params.source.id,
    notes: params.notes ?? '',
    userId: tx.actor.userId,
  })
}

/**
 * Pide los locks de varias claves producto × sucursal de un comando, ordenadas (sin deadlock entre
 * comandos que tocan las mismas claves en otro orden).
 */
export async function lockStockKeys(tx: CommandTx, keys: readonly { branchId: string; productId: string }[]): Promise<void> {
  const unique = [...new Set(keys.map(k => `stock:${k.branchId}:${k.productId}`))].sort()
  for (const scope of unique) await tx.lockScope(scope)
}

/**
 * Despacha `quantity` (ADR-BE-009, decisión 2): baja el físico y la reserva de la sucursal, tomando los
 * lotes FEFO (primero vence, primero sale; los sin vencimiento al final). Un movimiento de kardex por
 * lote. Requiere `lockStockKeys`. La reserva a consumir tiene que existir (la lleva `stock_reservations`).
 */
export async function dispatchStock(
  tx: CommandTx,
  params: { branchId: string; productId: string; quantity: number; deliveryId: string; notes?: string },
): Promise<void> {
  const balance = await balanceFor(tx, params.branchId, params.productId)
  if (balance.reserved < params.quantity || balance.physical < params.quantity) {
    throw rule('negative-stock', 'No hay stock reservado suficiente para despachar', { productId: params.productId, reserved: balance.reserved, physical: balance.physical, requested: params.quantity })
  }
  const lots = await tx
    .select()
    .from(productLots)
    .where(and(eq(productLots.branchId, params.branchId), eq(productLots.productId, params.productId), gt(productLots.quantity, 0)))
    .orderBy(asc(productLots.expirationDate), asc(productLots.lotNumber), asc(productLots.id))
    .for('update')
  let remaining = params.quantity
  let physical = balance.physical
  for (const lot of lots) {
    if (remaining === 0) break
    const take = Math.min(remaining, lot.quantity)
    await tx.update(lotEntity, lot.id, lot.version, { quantity: lot.quantity - take })
    remaining -= take
    physical -= take
    await tx.insert(movementEntity, {
      id: newId(),
      empresaId: tx.actor.empresaId,
      branchId: params.branchId,
      productId: params.productId,
      lotId: lot.id,
      kind: 'dispatch',
      physicalDelta: -take,
      reservedDelta: -take,
      physicalAfter: physical,
      sourceType: 'delivery',
      sourceId: params.deliveryId,
      notes: params.notes ?? '',
      userId: tx.actor.userId,
    })
  }
  if (remaining > 0) throw rule('negative-stock', 'Los lotes no cubren la cantidad a despachar', { productId: params.productId, missing: remaining })
  await tx.update(balanceEntity, balance.id, balance.version, { physical: balance.physical - params.quantity, reserved: balance.reserved - params.quantity })
}

/** Lo rechazado en la entrega queda en tránsito de retorno (ADR-BE-009, decisión 3). Requiere `lockStockKeys`. */
export async function addReturnTransit(
  tx: CommandTx,
  params: { branchId: string; productId: string; quantity: number; deliveryId: string; notes?: string },
): Promise<void> {
  const balance = await balanceFor(tx, params.branchId, params.productId)
  await tx.update(balanceEntity, balance.id, balance.version, { inReturnTransit: balance.inReturnTransit + params.quantity })
  await tx.insert(movementEntity, {
    id: newId(),
    empresaId: tx.actor.empresaId,
    branchId: params.branchId,
    productId: params.productId,
    kind: 'return-transit',
    returnTransitDelta: params.quantity,
    physicalAfter: balance.physical,
    sourceType: 'delivery',
    sourceId: params.deliveryId,
    notes: params.notes ?? '',
    userId: tx.actor.userId,
  })
}

/**
 * Confirma la recepción de una devolución en el depósito (ADR-BE-009, sub-decisión 6): sale del tránsito
 * de retorno lo recibido más lo faltante; lo recibido va al stock (lote técnico "sin lote") o a la
 * cuarentena. Devuelve el lote usado (null si no ingresó a stock). Requiere `lockStockKeys`.
 */
export async function confirmReturnReceipt(
  tx: CommandTx,
  params: { branchId: string; productId: string; received: number; missing: number; destination: 'stock' | 'quarantine'; deliveryId: string; notes?: string },
): Promise<string | null> {
  const balance = await balanceFor(tx, params.branchId, params.productId)
  const out = params.received + params.missing
  if (balance.inReturnTransit < out) {
    throw rule('negative-stock', 'No hay tanta mercadería en tránsito de retorno', { productId: params.productId, inReturnTransit: balance.inReturnTransit, requested: out })
  }
  let lotId: string | null = null
  const toStock = params.destination === 'stock' ? params.received : 0
  const toQuarantine = params.destination === 'quarantine' ? params.received : 0
  if (toStock > 0) {
    const lot = await resolveLot(tx, params.branchId, { productId: params.productId, mode: 'increase', quantity: toStock })
    await tx.update(lotEntity, lot.id, lot.version, { quantity: lot.quantity + toStock })
    lotId = lot.id
  }
  await tx.update(balanceEntity, balance.id, balance.version, {
    inReturnTransit: balance.inReturnTransit - out,
    physical: balance.physical + toStock,
    quarantine: balance.quarantine + toQuarantine,
  })
  await tx.insert(movementEntity, {
    id: newId(),
    empresaId: tx.actor.empresaId,
    branchId: params.branchId,
    productId: params.productId,
    lotId,
    kind: 'return-confirmation',
    physicalDelta: toStock,
    returnTransitDelta: -out,
    quarantineDelta: toQuarantine,
    physicalAfter: balance.physical + toStock,
    sourceType: 'delivery',
    sourceId: params.deliveryId,
    notes: params.notes ?? '',
    userId: tx.actor.userId,
  })
  return lotId
}

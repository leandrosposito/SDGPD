import type { InventoryMovement, StockItem, StockLot } from '@sdgpd/contracts'
import { PURCHASE_TARGET_FACTOR } from '@sdgpd/contracts'
import { and, eq, type InferSelectModel, type SQL, sql } from 'drizzle-orm'
import type { inventoryMovements, productLots} from '../db/schema/index.ts';
import { products, replenishmentRequests, stockBalances } from '../db/schema/index.ts'
import type { TenantTx } from '../db/tenant-tx.ts'
import { toInstant } from '../settings/identity.queries.ts'

type Select = TenantTx['select']

// Expresiones del saldo de un producto en una sucursal. Sin fila de saldo (nunca tuvo movimientos ni
// mínimo) todo vale 0: el LEFT JOIN devuelve NULL y `coalesce` lo lleva a cero.
export const physicalExpr = sql<number>`coalesce(${stockBalances.physical}, 0)`
export const reservedExpr = sql<number>`coalesce(${stockBalances.reserved}, 0)`
export const availableExpr = sql<number>`coalesce(${stockBalances.physical}, 0) - coalesce(${stockBalances.reserved}, 0)`
export const minStockExpr = sql<number>`coalesce(${stockBalances.minStock}, 0)`
export const isLowStockExpr = sql<boolean>`(coalesce(${stockBalances.minStock}, 0) > 0 and ${availableExpr} <= coalesce(${stockBalances.minStock}, 0))`

/**
 * Un renglón de stock por producto de la empresa, con su saldo en `branchId`. `where`, `orderBy`,
 * `limit` y `offset` los pone quien llama; el join con el saldo y con la solicitud de reposición abierta
 * (a lo sumo una por producto y sucursal: índice único parcial) es siempre el mismo.
 */
export function stockRows(select: Select, branchId: string, opts: { where?: SQL | undefined; orderBy?: SQL[]; limit?: number; offset?: number } = {}) {
  const query = select({
    productId: products.id,
    sku: products.sku,
    barcode: products.barcode,
    name: products.name,
    category: products.category,
    unitOfMeasure: products.unitOfMeasure,
    costCents: products.costCents,
    currency: products.currency,
    productStatus: products.status,
    physical: physicalExpr,
    reserved: reservedExpr,
    inReturnTransit: sql<number>`coalesce(${stockBalances.inReturnTransit}, 0)`,
    quarantine: sql<number>`coalesce(${stockBalances.quarantine}, 0)`,
    minStock: minStockExpr,
    balanceVersion: stockBalances.version,
    openReplenishmentRequestId: replenishmentRequests.id,
  })
    .from(products)
    .leftJoin(stockBalances, and(eq(stockBalances.productId, products.id), eq(stockBalances.branchId, branchId)))
    .leftJoin(
      replenishmentRequests,
      and(eq(replenishmentRequests.productId, products.id), eq(replenishmentRequests.branchId, branchId), eq(replenishmentRequests.status, 'requested')),
    )
    .where(opts.where)
    .orderBy(...(opts.orderBy ?? []))
  if (opts.limit === undefined) return query
  return query.limit(opts.limit).offset(opts.offset ?? 0)
}

type StockRow = Awaited<ReturnType<typeof stockRows>>[number]

export function toStockItem(row: StockRow, branchId: string): StockItem {
  const available = row.physical - row.reserved
  return {
    productId: row.productId,
    sku: row.sku,
    barcode: row.barcode,
    name: row.name,
    category: row.category,
    unitOfMeasure: row.unitOfMeasure,
    cost: { amount: row.costCents, currency: row.currency },
    productStatus: row.productStatus,
    branchId,
    physical: row.physical,
    reserved: row.reserved,
    available,
    inReturnTransit: row.inReturnTransit,
    quarantine: row.quarantine,
    minStock: row.minStock,
    isLowStock: row.minStock > 0 && available <= row.minStock,
    balanceVersion: row.balanceVersion,
    openReplenishmentRequestId: row.openReplenishmentRequestId,
  }
}

export function toStockLot(row: InferSelectModel<typeof productLots>): StockLot {
  return {
    id: row.id,
    branchId: row.branchId,
    productId: row.productId,
    lotNumber: row.lotNumber,
    isUnlabeled: row.isUnlabeled,
    expirationDate: row.expirationDate,
    quantity: row.quantity,
    createdAt: toInstant(row.createdAt),
  }
}

export type MovementRow = {
  m: InferSelectModel<typeof inventoryMovements>
  sku: string
  productName: string
  lotNumber: string | null
  userName: string
}

export function toMovement(row: MovementRow): InventoryMovement {
  const { m } = row
  return {
    id: m.id,
    occurredAt: toInstant(m.occurredAt),
    branchId: m.branchId,
    productId: m.productId,
    sku: row.sku,
    productName: row.productName,
    lotId: m.lotId,
    lotNumber: row.lotNumber,
    kind: m.kind,
    physicalDelta: m.physicalDelta,
    reservedDelta: m.reservedDelta,
    returnTransitDelta: m.returnTransitDelta,
    quarantineDelta: m.quarantineDelta,
    physicalAfter: m.physicalAfter,
    source: { type: m.sourceType, id: m.sourceId },
    notes: m.notes,
    userId: m.userId,
    userName: row.userName,
  }
}

/** Cantidad sugerida de compra: llegar a `PURCHASE_TARGET_FACTOR` veces el mínimo (al menos 1). */
export const suggestedQuantityExpr = sql<number>`greatest(1, ${sql.raw(String(PURCHASE_TARGET_FACTOR))} * ${minStockExpr} - ${availableExpr})`

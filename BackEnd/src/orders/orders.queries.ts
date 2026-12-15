import type { Order, OrderAggregates, OrderHistoryEvent, OrderLegacyStatus, OrderLine, OrderSummary } from '@sdgpd/contracts'
import { and, asc, eq, inArray, type InferSelectModel, type SQL, sql } from 'drizzle-orm'
import { auditedEntity } from '../db/command.ts'
import type { ReadTx } from '../db/database.ts'
import { companies, deliveries, deliveryLines, orderHistory, orderLines, orders, users } from '../db/schema/index.ts'
import { toInstant } from '../settings/identity.queries.ts'

export const orderEntity = auditedEntity(orders, 'order')
export const orderLineEntity = auditedEntity(orderLines, 'order-line')
export const orderHistoryEntity = auditedEntity(orderHistory, 'order-history')

type OrderRow = InferSelectModel<typeof orders>

/** Estados de una entrega que todavía no terminó (ADR-BE-008: "entrega abierta"). */
export const OPEN_DELIVERY_STATUSES = ['CREADO', 'EN_TRANSITO', 'REPROGRAMADO'] as const

/** Lo que el eje logístico de un pedido necesita para derivar el `status` legado. */
export type OrderLogistics = { fullyDelivered: boolean; anyDelivered: boolean; hasInTransit: boolean; hasCreated: boolean }
const NO_LOGISTICS: OrderLogistics = { fullyDelivered: false, anyDelivered: false, hasInTransit: false, hasCreated: false }

/**
 * `status` legado derivado (ADR-BE-007, sub-decisión 1), en orden de precedencia: cancelado, entregado
 * (cumplimiento completo), despachado (alguna entrega en tránsito o cumplimiento parcial), en preparación
 * (alguna entrega creada) y pendiente. `invoiced` espera a Facturación (BE-9): hasta entonces, nunca.
 */
export function legacyStatusOf(row: Pick<OrderRow, 'commercialStatus'>, logistics: OrderLogistics): OrderLegacyStatus {
  if (row.commercialStatus === 'cancelled') return 'cancelled'
  if (logistics.fullyDelivered) return 'delivered'
  if (logistics.hasInTransit || logistics.anyDelivered) return 'dispatched'
  if (logistics.hasCreated) return 'preparing'
  return 'pending'
}

/** El eje logístico de cada pedido, en dos consultas agrupadas (para un listado o un detalle). */
export async function logisticsOf(select: ReadTx['select'], orderIds: string[]): Promise<Map<string, OrderLogistics>> {
  const result = new Map<string, OrderLogistics>()
  if (orderIds.length === 0) return result
  const totals = await select({
    orderId: orderLines.orderId,
    quantity: sql<number>`sum(${orderLines.quantity})::int`,
    delivered: sql<number>`sum(${orderLines.deliveredQuantity})::int`,
  })
    .from(orderLines)
    .where(inArray(orderLines.orderId, orderIds))
    .groupBy(orderLines.orderId)
  const open = await select({ orderId: deliveries.orderId, status: deliveries.status })
    .from(deliveries)
    .where(and(inArray(deliveries.orderId, orderIds), inArray(deliveries.status, [...OPEN_DELIVERY_STATUSES])))
    .groupBy(deliveries.orderId, deliveries.status)
  for (const t of totals) {
    result.set(t.orderId, { fullyDelivered: t.quantity > 0 && t.delivered === t.quantity, anyDelivered: t.delivered > 0, hasInTransit: false, hasCreated: false })
  }
  for (const o of open) {
    const current = result.get(o.orderId) ?? NO_LOGISTICS
    result.set(o.orderId, { ...current, hasInTransit: current.hasInTransit || o.status === 'EN_TRANSITO', hasCreated: current.hasCreated || o.status === 'CREADO' || o.status === 'REPROGRAMADO' })
  }
  return result
}

/** Cantidad despachada en entregas abiertas por cada línea de un pedido (para el pendiente de despachar). */
export async function openDispatchedByLine(select: ReadTx['select'], orderId: string): Promise<Map<string, number>> {
  const rows = await select({ orderLineId: deliveryLines.orderLineId, qty: sql<number>`sum(${deliveryLines.dispatchedQuantity})::int` })
    .from(deliveryLines)
    .innerJoin(deliveries, eq(deliveries.id, deliveryLines.deliveryId))
    .innerJoin(orderLines, eq(orderLines.id, deliveryLines.orderLineId))
    .where(and(eq(orderLines.orderId, orderId), inArray(deliveries.status, [...OPEN_DELIVERY_STATUSES])))
    .groupBy(deliveryLines.orderLineId)
  return new Map(rows.map(r => [r.orderLineId, r.qty]))
}

/** Fecha del pedido (`yyyy-MM-dd`) en la zona horaria de la empresa. */
function localDate(instant: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant))
}

function baseFields(row: OrderRow, timezone: string, logistics: OrderLogistics) {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    createdAt: toInstant(row.createdAt),
    date: localDate(row.createdAt, timezone),
    branchId: row.branchId,
    clientId: row.clientId,
    clientName: row.clientName,
    clientCuit: row.clientCuit,
    clientIvaCondition: row.clientIvaCondition,
    clientZone: row.clientZone,
    sellerName: row.sellerName,
    deliveryAddress: row.deliveryAddress,
    deliveryReferences: row.deliveryReferences,
    priceListId: row.priceListId,
    priceListName: row.priceListName,
    paymentMethod: row.paymentMethod,
    source: row.source,
    currency: row.currency,
    subtotal: row.subtotalCents,
    discount: row.discountCents,
    tax: row.taxCents,
    total: row.totalCents,
    notes: row.notes,
    commercialStatus: row.commercialStatus,
    status: legacyStatusOf(row, logistics),
    version: row.version,
  }
}

export async function companyTimezone(select: ReadTx['select']): Promise<string> {
  const row = (await select({ timezone: companies.timezone }).from(companies))[0]
  return row?.timezone ?? 'UTC'
}

export function toOrderSummary(row: OrderRow, lineCount: number, timezone: string, logistics: OrderLogistics = NO_LOGISTICS): OrderSummary {
  return { ...baseFields(row, timezone, logistics), lineCount }
}

/** El pedido completo, con líneas e historial (null si no existe o no es de la empresa). */
export async function loadOrder(select: ReadTx['select'], id: string): Promise<Order | null> {
  const row = (await select().from(orders).where(eq(orders.id, id)))[0]
  if (row === undefined) return null
  const timezone = await companyTimezone(select)
  const logistics = (await logisticsOf(select, [id])).get(id) ?? NO_LOGISTICS
  const openByLine = await openDispatchedByLine(select, id)
  const lineRows = await select().from(orderLines).where(eq(orderLines.orderId, id)).orderBy(asc(orderLines.lineNo))
  const historyRows = await select({ h: orderHistory, userName: users.fullName })
    .from(orderHistory)
    .innerJoin(users, eq(users.id, orderHistory.userId))
    .where(eq(orderHistory.orderId, id))
    .orderBy(asc(orderHistory.at), asc(orderHistory.id))
  const lines: OrderLine[] = lineRows.map(l => ({
    id: l.id,
    productId: l.productId,
    sku: l.sku,
    name: l.name,
    quantity: l.quantity,
    unitPrice: l.unitPriceCents,
    unitDiscount: l.unitDiscountCents,
    taxRateBp: l.taxRateBp,
    gross: l.grossCents,
    discount: l.discountCents,
    net: l.netCents,
    tax: l.taxCents,
    total: l.totalCents,
    deliveredQuantity: l.deliveredQuantity,
    pendingToDispatch: Math.max(0, l.quantity - l.deliveredQuantity - (openByLine.get(l.id) ?? 0)),
    pendingToDeliver: l.quantity - l.deliveredQuantity,
  }))
  const history: OrderHistoryEvent[] = historyRows.map(({ h, userName }) => ({
    id: h.id,
    date: toInstant(h.at),
    status: h.status,
    description: h.description,
    userId: h.userId,
    userName,
  }))
  return { ...baseFields(row, timezone, logistics), lines, history }
}

/** Subconsulta: cantidad de líneas de cada pedido (para el listado). Con nombres escritos a mano: Drizzle no califica las columnas en un select de una sola tabla y `id` se confundiría con el de la línea. */
export const lineCountExpr = sql<number>`(select count(*)::int from order_lines ol where ol.order_id = "orders"."id")`

// Estado logístico derivado de un pedido, en SQL (los mismos criterios que `legacyStatusOf`), con nombres
// escritos a mano porque Drizzle no califica las columnas en un select de una sola tabla.
const NOT_DELIVERED = sql`exists (select 1 from order_lines l where l.order_id = "orders"."id" and l.delivered_quantity < l.quantity)`
const IN_TRANSIT = sql`exists (select 1 from deliveries d where d.order_id = "orders"."id" and d.status = 'EN_TRANSITO')`
const ANY_DELIVERED = sql`exists (select 1 from order_lines l where l.order_id = "orders"."id" and l.delivered_quantity > 0)`
const IS_CREATED = sql`exists (select 1 from deliveries d where d.order_id = "orders"."id" and d.status in ('CREADO', 'REPROGRAMADO'))`
const ACTIVE = sql`"orders"."commercial_status" <> 'cancelled'`
const DISPATCHED = sql`(${ACTIVE} and ${NOT_DELIVERED} and (${IN_TRANSIT} or ${ANY_DELIVERED}))`
const PREPARING = sql`(${ACTIVE} and ${NOT_DELIVERED} and not (${IN_TRANSIT} or ${ANY_DELIVERED}) and ${IS_CREATED})`
const PENDING = sql`(${ACTIVE} and ${NOT_DELIVERED} and not (${IN_TRANSIT} or ${ANY_DELIVERED}) and not ${IS_CREATED})`

/** Las tarjetas de Pedidos (ver `orderAggregatesSchema`), sobre los pedidos que cumplen `where`. */
export async function orderAggregates(select: ReadTx['select'], where: SQL | undefined, timezone: string): Promise<OrderAggregates> {
  const today = sql`("orders"."created_at" >= ((now() at time zone ${timezone})::date)::timestamp at time zone ${timezone})`
  const counts = (
    await select({
      todayCount: sql<number>`(count(*) filter (where ${ACTIVE} and ${today}))::int`,
      pendingCount: sql<number>`(count(*) filter (where ${PENDING}))::int`,
      preparingCount: sql<number>`(count(*) filter (where ${PREPARING}))::int`,
      dispatchedCount: sql<number>`(count(*) filter (where ${DISPATCHED}))::int`,
    })
      .from(orders)
      .where(where)
  )[0]
  const revenue = await select({ currency: orders.currency, amount: sql<string>`coalesce(sum(${orders.totalCents}), 0)::text` })
    .from(orders)
    .where(and(where, ACTIVE, today))
    .groupBy(orders.currency)
    .orderBy(asc(orders.currency))
  return {
    todayCount: counts?.todayCount ?? 0,
    pendingCount: counts?.pendingCount ?? 0,
    preparingCount: counts?.preparingCount ?? 0,
    dispatchedCount: counts?.dispatchedCount ?? 0,
    todayRevenueByCurrency: revenue.map(v => ({ currency: v.currency, amount: Number(v.amount) })),
  }
}

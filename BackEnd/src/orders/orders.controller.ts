import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common'
import {
  type CreateOrderRequest,
  computeOrderLine,
  computeOrderTotals,
  createOrderRequestSchema,
  idSchema,
  type Order,
  type OrderErrorCode,
  type OrderListQuery,
  type OrderPage,
  orderListQuerySchema,
  type VersionRequest,
  versionRequestSchema,
} from '@sdgpd/contracts'
import { and, asc, count, desc, eq, gte, inArray, lt, type SQL, sql } from 'drizzle-orm'
import { RequirePermission } from '../auth/route-policy.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import type { CommandTx } from '../db/command.ts'
import { Database } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { offsetPage } from '../db/pagination.ts'
import { clients, deliveries, orderLines, orders, priceLists, products } from '../db/schema/index.ts'
import { Command } from '../http/command.interceptor.ts'
import { BusinessRuleError, NotFoundError } from '../http/errors.ts'
import { ListQueryPipe } from '../http/list-query.pipe.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { applyPriceList } from '@sdgpd/contracts'
import { containsAny } from '../masters/masters.queries.ts'
import { deliveryEntity, deliveryHistoryEntity } from '../deliveries/deliveries.queries.ts'
import { lockStockKeys } from '../stock/ledger.ts'
import { releaseLine, reservationsOf, reserveLine } from './reservations.ts'
import { companyTimezone, lineCountExpr, loadOrder, logisticsOf, orderAggregates, orderEntity, orderHistoryEntity, orderLineEntity, toOrderSummary } from './orders.queries.ts'

const rule = (code: OrderErrorCode, message: string, details?: Record<string, unknown>): BusinessRuleError => new BusinessRuleError(code, message, details)

/**
 * Pedidos (BE-5; módulo `orders`). El alta es la confirmación (ADR-BE-007, sub-decisión 3): el servidor
 * resuelve el precio con la lista, calcula los importes, congela el snapshot, numera (`PED-000001`) y
 * reserva el stock de la sucursal de origen, todo en una transacción. No hay "avanzar estado": el
 * eje logístico se deriva de las entregas (BE-6).
 */
@Controller('orders')
export class OrdersController {
  constructor(private readonly database: Database) {}

  @Get()
  @RequirePermission('orders', 'ver')
  list(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(orderListQuerySchema)) query: OrderListQuery): Promise<OrderPage> {
    return this.database.read(actor.empresaId, async r => {
      const timezone = await companyTimezone(r.select)
      const where: SQL | undefined = and(
        query.branchId === undefined ? undefined : eq(orders.branchId, query.branchId),
        query.clientId === undefined ? undefined : eq(orders.clientId, query.clientId),
        query.commercialStatus === undefined ? undefined : eq(orders.commercialStatus, query.commercialStatus),
        query.search === undefined ? undefined : containsAny(query.search, [orders.orderNumber, orders.clientName]),
        query.from === undefined ? undefined : gte(orders.createdAt, sql`(${query.from}::date)::timestamp at time zone ${timezone}`),
        query.to === undefined ? undefined : lt(orders.createdAt, sql`((${query.to}::date) + 1)::timestamp at time zone ${timezone}`),
      )
      // Tarjetas: respetan sucursal, cliente y búsqueda, pero no el estado ni las fechas.
      const cardsWhere: SQL | undefined = and(
        query.branchId === undefined ? undefined : eq(orders.branchId, query.branchId),
        query.clientId === undefined ? undefined : eq(orders.clientId, query.clientId),
        query.search === undefined ? undefined : containsAny(query.search, [orders.orderNumber, orders.clientName]),
      )
      const aggregates = await orderAggregates(r.select, cardsWhere, timezone)
      const sortColumns = { createdAt: orders.createdAt, orderNumber: orders.orderNumber, total: orders.totalCents, clientName: orders.clientName }
      const by = query.sortDirection === 'asc' ? asc : desc
      const page = await offsetPage({
        page: query.page,
        pageSize: query.pageSize,
        count: async () => (await r.select({ n: count() }).from(orders).where(where))[0]?.n ?? 0,
        fetch: (limit, offset) =>
          r
            .select({ o: orders, lineCount: lineCountExpr })
            .from(orders)
            .where(where)
            .orderBy(by(sortColumns[query.sortField]), by(orders.id))
            .limit(limit)
            .offset(offset),
      })
      const logistics = await logisticsOf(r.select, page.items.map(({ o }) => o.id))
      return { ...page, items: page.items.map(({ o, lineCount }) => toOrderSummary(o, lineCount, timezone, logistics.get(o.id))), aggregates }
    })
  }

  @Get(':id')
  @RequirePermission('orders', 'ver')
  async get(@CurrentActor() actor: Actor, @Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<Order> {
    const order = await this.database.read(actor.empresaId, r => loadOrder(r.select, id))
    if (order === null) throw new NotFoundError('order')
    return order
  }

  /**
   * Alta = confirmación. Errores 422: `invalid-client`, `inactive-client`, `invalid-price-list`,
   * `invalid-product`, `inactive-product`, `currency-mismatch`, `invalid-discount` e `insufficient-stock`
   * (no alcanza el disponible de la sucursal de origen; no queda nada).
   */
  @Post()
  @RequirePermission('orders', 'crear')
  async create(@Command() tx: CommandTx, @Body(new ZodValidationPipe(createOrderRequestSchema)) body: CreateOrderRequest): Promise<Order> {
    const client = (await tx.select().from(clients).where(eq(clients.id, body.clientId)))[0]
    if (client === undefined) throw rule('invalid-client', 'El cliente no existe', { clientId: body.clientId })
    if (!client.isActive) throw rule('inactive-client', 'El cliente está inactivo', { clientId: body.clientId })

    const priceListId = body.priceListId ?? client.priceListId
    const priceList = (await tx.select().from(priceLists).where(eq(priceLists.id, priceListId)))[0]
    if (priceList === undefined) throw rule('invalid-price-list', 'La lista de precios no existe', { priceListId })

    const productIds = body.lines.map(l => l.productId)
    const productRows = await tx.select().from(products).where(inArray(products.id, productIds))
    const byId = new Map(productRows.map(p => [p.id, p]))
    const currencies = new Set<string>()
    const priced = body.lines.map(line => {
      const product = byId.get(line.productId)
      if (product === undefined) throw rule('invalid-product', 'El producto no existe', { productId: line.productId })
      if (product.status !== 'active') throw rule('inactive-product', 'El producto está inactivo', { productId: line.productId })
      currencies.add(product.currency)
      const unitPrice = applyPriceList(product.priceCents, priceList.percentBp)
      if (line.unitDiscount > unitPrice) throw rule('invalid-discount', 'El descuento por unidad supera al precio', { productId: line.productId, unitPrice })
      const amounts = computeOrderLine({ quantity: line.quantity, unitPrice, unitDiscount: line.unitDiscount, taxRateBp: product.taxRateBp })
      return { line, product, unitPrice, amounts }
    })
    const [currency] = [...currencies]
    if (currency === undefined || currencies.size > 1) throw rule('currency-mismatch', 'Los productos del pedido no comparten moneda', { currencies: [...currencies] })
    const totals = computeOrderTotals(priced.map(p => p.amounts))

    const orderId = newId()
    const orderNumber = await tx.nextNumber('PED')
    const useDeliveryAddress = !client.deliveryAddressSameAsFiscal && client.deliveryAddress !== ''
    await tx.insert(orderEntity, {
      id: orderId,
      empresaId: tx.actor.empresaId,
      orderNumber,
      branchId: body.branchId,
      clientId: client.id,
      priceListId: priceList.id,
      priceListName: priceList.name,
      clientName: client.clientName,
      clientCuit: client.cuit,
      clientIvaCondition: client.ivaCondition,
      clientZone: client.zone,
      sellerName: client.sellerName,
      deliveryAddress: body.deliveryAddress ?? (useDeliveryAddress ? client.deliveryAddress : client.address),
      deliveryReferences: body.deliveryReferences ?? (useDeliveryAddress ? client.deliveryReferences : ''),
      paymentMethod: body.paymentMethod,
      source: body.source,
      currency,
      subtotalCents: totals.subtotal,
      discountCents: totals.discount,
      taxCents: totals.tax,
      totalCents: totals.total,
      notes: body.notes,
      commercialStatus: 'confirmed',
      createdBy: tx.actor.userId,
    })
    const lineIds = priced.map(() => newId())
    for (const [index, p] of priced.entries()) {
      await tx.insert(orderLineEntity, {
        id: lineIds[index] ?? newId(),
        empresaId: tx.actor.empresaId,
        orderId,
        lineNo: index + 1,
        productId: p.product.id,
        sku: p.product.sku,
        name: p.product.name,
        quantity: p.line.quantity,
        unitPriceCents: p.unitPrice,
        unitDiscountCents: p.line.unitDiscount,
        taxRateBp: p.product.taxRateBp,
        grossCents: p.amounts.gross,
        discountCents: p.amounts.discount,
        netCents: p.amounts.net,
        taxCents: p.amounts.tax,
        totalCents: p.amounts.total,
      })
    }
    await tx.insert(orderHistoryEntity, { id: newId(), empresaId: tx.actor.empresaId, orderId, status: 'pending', description: `Pedido ${orderNumber} creado y confirmado`, userId: tx.actor.userId })

    // Reserva en la sucursal de origen (ADR-BE-009, decisión 2): todo o nada.
    await lockStockKeys(tx, productIds.map(productId => ({ branchId: body.branchId, productId })))
    for (const [index, p] of priced.entries()) {
      const orderLineId = lineIds[index] ?? ''
      await reserveLine(tx, { orderId, orderLineId, productId: p.product.id, orderNumber }, body.branchId, p.line.quantity)
    }
    return this.#read(tx, orderId)
  }

  /**
   * Cancela el pedido y libera la reserva de lo no despachado (ADR-BE-009, sub-decisión 3). Con la versión
   * leída (409 `version-conflict`); uno ya cancelado es 422 `order-already-cancelled`.
   */
  @Post(':id/cancel')
  @RequirePermission('orders', 'anular')
  async cancel(
    @Command() tx: CommandTx,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(versionRequestSchema)) body: VersionRequest,
  ): Promise<Order> {
    const order = (await tx.select().from(orders).where(eq(orders.id, id)))[0]
    if (order === undefined) throw new NotFoundError('order')
    if (order.commercialStatus === 'cancelled') throw rule('order-already-cancelled', 'El pedido ya está cancelado')
    const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, id)).orderBy(asc(orderLines.lineNo)).for('update')
    if (lines.every(l => l.deliveredQuantity === l.quantity)) throw rule('order-locked', 'El pedido está entregado por completo')
    await tx.update(orderEntity, id, body.version, { commercialStatus: 'cancelled' })
    // Las entregas todavía no despachadas se cancelan con el pedido; lo despachado vuelve por devolución (ADR-BE-009, sub-decisión 3).
    const created = await tx.select().from(deliveries).where(and(eq(deliveries.orderId, id), eq(deliveries.status, 'CREADO'))).for('update')
    for (const d of created) {
      await tx.update(deliveryEntity, d.id, d.version, { status: 'CANCELADO' })
      await tx.insert(deliveryHistoryEntity, { id: newId(), empresaId: tx.actor.empresaId, deliveryId: d.id, fromStatus: 'CREADO', toStatus: 'CANCELADO', userId: tx.actor.userId, motivoCode: 'order-cancelled' })
    }
    // Se libera lo reservado en cada sucursal donde esté (puede haberse trasladado).
    const reservations = await Promise.all(lines.map(async line => ({ line, rows: (await reservationsOf(tx, line.id)).filter(r => r.quantity > 0) })))
    await lockStockKeys(tx, reservations.flatMap(({ line, rows }) => rows.map(r => ({ branchId: r.branchId, productId: line.productId }))))
    for (const { line, rows } of reservations) {
      for (const row of rows) await releaseLine(tx, { orderId: id, orderLineId: line.id, productId: line.productId, orderNumber: order.orderNumber }, row.branchId, row.quantity)
    }
    await tx.insert(orderHistoryEntity, { id: newId(), empresaId: tx.actor.empresaId, orderId: id, status: 'cancelled', description: `Pedido ${order.orderNumber} cancelado`, userId: tx.actor.userId })
    return this.#read(tx, id)
  }

  async #read(tx: CommandTx, id: string): Promise<Order> {
    const order = await loadOrder(tx.select, id)
    if (order === null) throw new NotFoundError('order')
    return order
  }
}

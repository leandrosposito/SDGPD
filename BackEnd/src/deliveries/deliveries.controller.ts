import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common'
import {
  type CreateDeliveryRequest,
  createDeliveryRequestSchema,
  type Delivery,
  type DeliveryErrorCode,
  type DeliveryListQuery,
  type DeliveryPage,
  deliveryListQuerySchema,
  idSchema,
  type RegisterDeliveryRequest,
  type ReprogramDeliveryRequest,
  registerDeliveryRequestSchema,
  reprogramDeliveryRequestSchema,
  type VersionRequest,
  versionRequestSchema,
} from '@sdgpd/contracts'
import { and, asc, count, desc, eq, gte, lte, type SQL } from 'drizzle-orm'
import { CurrentPrincipal } from '../auth/auth.guard.ts'
import { RequirePermission } from '../auth/route-policy.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import type { Principal } from '../db/auth-store.ts'
import type { CommandTx } from '../db/command.ts'
import { Database } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { offsetPage } from '../db/pagination.ts'
import { deliveries, orderLines, orders } from '../db/schema/index.ts'
import { Command } from '../http/command.interceptor.ts'
import { BusinessRuleError, ForbiddenError, NotFoundError } from '../http/errors.ts'
import { ListQueryPipe } from '../http/list-query.pipe.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { containsAny } from '../masters/masters.queries.ts'
import { openDispatchedByLine } from '../orders/orders.queries.ts'
import { releaseLine, reservationsOf, reserveLine } from '../orders/reservations.ts'
import { lockStockKeys } from '../stock/ledger.ts'
import { type DeliveryRow, dispatchCreated, recordHistory, registerDelivery, reprogramCreated, resolveMotivo } from './commands.ts'
import {
  allowedTransitionsOf,
  deliveryEntity,
  deliveryHistoryEntity,
  deliveryLineEntity,
  type DeliveryListRow,
  lineCountExpr,
  loadDelivery,
  noteIdExpr,
  stopIdExpr,
  tripIdExpr,
  toDeliverySummary,
} from './deliveries.queries.ts'

const rule = (code: DeliveryErrorCode, message: string, details?: Record<string, unknown>): BusinessRuleError => new BusinessRuleError(code, message, details)

/** La sucursal de la entrega tiene que estar habilitada para el usuario (el guard solo mira el `branchId` de la query o el body). */
function assertBranch(principal: Principal, branchId: string): void {
  if (!principal.branchIds.has(branchId)) throw new ForbiddenError('branch-not-enabled', 'La sucursal no está habilitada para tu usuario')
}


/**
 * Entregas (BE-6; módulo `logistics`): se crean con sus líneas (ADR-BE-008), se despachan (baja el físico,
 * ADR-BE-009), se cancelan o reprograman mientras están `CREADO`, y se finalizan registrando la entrega
 * (el remito). Viajes y paradas: BE-7.
 */
@Controller('deliveries')
export class DeliveriesController {
  constructor(private readonly database: Database) {}

  @Get()
  @RequirePermission('logistics', 'ver')
  list(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(deliveryListQuerySchema)) query: DeliveryListQuery): Promise<DeliveryPage> {
    return this.database.read(actor.empresaId, async r => {
      const where: SQL | undefined = and(
        query.orderId === undefined ? undefined : eq(deliveries.orderId, query.orderId),
        query.branchId === undefined ? undefined : eq(deliveries.branchId, query.branchId),
        query.status === undefined ? undefined : eq(deliveries.status, query.status),
        query.from === undefined ? undefined : gte(deliveries.deliveryDate, query.from),
        query.to === undefined ? undefined : lte(deliveries.deliveryDate, query.to),
        query.search === undefined ? undefined : containsAny(query.search, [orders.orderNumber, orders.clientName]),
      )
      // Contadores: respetan todos los filtros menos el estado.
      const cardsWhere: SQL | undefined = and(
        query.orderId === undefined ? undefined : eq(deliveries.orderId, query.orderId),
        query.branchId === undefined ? undefined : eq(deliveries.branchId, query.branchId),
        query.from === undefined ? undefined : gte(deliveries.deliveryDate, query.from),
        query.to === undefined ? undefined : lte(deliveries.deliveryDate, query.to),
        query.search === undefined ? undefined : containsAny(query.search, [orders.orderNumber, orders.clientName]),
      )
      const byStatus = await r
        .select({ status: deliveries.status, n: count() })
        .from(deliveries)
        .innerJoin(orders, eq(orders.id, deliveries.orderId))
        .where(cardsWhere)
        .groupBy(deliveries.status)
      const countOf = (status: string): number => byStatus.find(b => b.status === status)?.n ?? 0
      const aggregates = {
        totalCount: byStatus.reduce((n, b) => n + b.n, 0),
        createdCount: countOf('CREADO'),
        inTransitCount: countOf('EN_TRANSITO'),
        finalizedCount: countOf('FINALIZADO'),
        cancelledCount: countOf('CANCELADO'),
      }
      const sortColumns = { date: deliveries.deliveryDate, createdAt: deliveries.createdAt, clientName: orders.clientName }
      const by = query.sortDirection === 'asc' ? asc : desc
      const page = await offsetPage<DeliveryListRow>({
        page: query.page,
        pageSize: query.pageSize,
        count: async () => (await r.select({ n: count() }).from(deliveries).innerJoin(orders, eq(orders.id, deliveries.orderId)).where(where))[0]?.n ?? 0,
        fetch: (limit, offset) =>
          r
            .select({ d: deliveries, o: orders, lineCount: lineCountExpr, noteId: noteIdExpr, tripId: tripIdExpr, stopId: stopIdExpr })
            .from(deliveries)
            .innerJoin(orders, eq(orders.id, deliveries.orderId))
            .where(where)
            .orderBy(by(sortColumns[query.sortField]), by(deliveries.id))
            .limit(limit)
            .offset(offset),
      })
      return { ...page, items: page.items.map(toDeliverySummary), aggregates }
    })
  }

  @Get(':id')
  @RequirePermission('logistics', 'ver')
  async get(@CurrentActor() actor: Actor, @Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<Delivery> {
    const delivery = await this.database.read(actor.empresaId, r => loadDelivery(r.select, id))
    if (delivery === null) throw new NotFoundError('delivery')
    return delivery
  }

  /**
   * Crea la entrega. Valida con las líneas del pedido bloqueadas (`SELECT … FOR UPDATE`) que lo que ya
   * está en entregas abiertas más lo entregado más lo nuevo no supere lo pedido (`over-delivery`), y deja
   * la reserva en la sucursal de despacho: la traslada desde donde esté o reserva lo que falte
   * (`insufficient-stock` si no alcanza). `lines` omitido = todo el pendiente de despachar.
   */
  @Post()
  @RequirePermission('logistics', 'crear')
  async create(@Command() tx: CommandTx, @Body(new ZodValidationPipe(createDeliveryRequestSchema)) body: CreateDeliveryRequest): Promise<Delivery> {
    const order = (await tx.select().from(orders).where(eq(orders.id, body.orderId)))[0]
    if (order === undefined || order.commercialStatus === 'cancelled') throw rule('invalid-order', 'El pedido no existe o está cancelado', { orderId: body.orderId })
    const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, order.id)).orderBy(asc(orderLines.lineNo)).for('update')
    if (lines.every(l => l.deliveredQuantity === l.quantity)) throw rule('order-locked', 'El pedido está entregado por completo')
    const open = await openDispatchedByLine(tx.select, order.id)
    const pending = (lineId: string, quantity: number, delivered: number): number => Math.max(0, quantity - delivered - (open.get(lineId) ?? 0))

    const wanted =
      body.lines ?? lines.map(l => ({ orderLineId: l.id, quantity: pending(l.id, l.quantity, l.deliveredQuantity) })).filter(l => l.quantity > 0)
    if (wanted.length === 0) throw rule('over-delivery', 'No hay pendiente de despachar en el pedido', { orderId: order.id })
    const byId = new Map(lines.map(l => [l.id, l]))
    const items = wanted.map(w => {
      const line = byId.get(w.orderLineId)
      if (line === undefined) throw rule('invalid-line', 'La línea no es del pedido', { orderLineId: w.orderLineId })
      const available = pending(line.id, line.quantity, line.deliveredQuantity)
      if (w.quantity > available) throw rule('over-delivery', 'Se despacha más de lo pendiente', { orderLineId: line.id, pendingToDispatch: available, requested: w.quantity })
      return { line, quantity: w.quantity }
    })

    const deliveryId = newId()
    await tx.insert(deliveryEntity, {
      id: deliveryId,
      empresaId: tx.actor.empresaId,
      orderId: order.id,
      branchId: body.branchId,
      deliveryDate: body.date,
      estimatedWindow: body.estimatedWindow,
      priority: body.priority,
      createdBy: tx.actor.userId,
    })
    for (const item of items) {
      await tx.insert(deliveryLineEntity, { id: newId(), empresaId: tx.actor.empresaId, deliveryId, orderLineId: item.line.id, dispatchedQuantity: item.quantity })
    }
    await tx.insert(deliveryHistoryEntity, { id: newId(), empresaId: tx.actor.empresaId, deliveryId, fromStatus: null, toStatus: 'CREADO', userId: tx.actor.userId })

    // La reserva vive donde sale la mercadería (ADR-BE-009, decisión 2): traslado y, si falta, reserva nueva.
    const reservations = await Promise.all(items.map(async item => ({ item, rows: (await reservationsOf(tx, item.line.id)).filter(r => r.quantity > 0) })))
    await lockStockKeys(tx, [
      ...items.map(({ line }) => ({ branchId: body.branchId, productId: line.productId })),
      ...reservations.flatMap(({ item, rows }) => rows.map(r => ({ branchId: r.branchId, productId: item.line.productId }))),
    ])
    for (const { item, rows } of reservations) {
      const ref = { orderId: order.id, orderLineId: item.line.id, productId: item.line.productId, orderNumber: order.orderNumber }
      let need = item.quantity - (rows.find(r => r.branchId === body.branchId)?.quantity ?? 0)
      for (const row of rows.filter(r => r.branchId !== body.branchId)) {
        if (need <= 0) break
        const moved = Math.min(need, row.quantity)
        await releaseLine(tx, ref, row.branchId, moved)
        await reserveLine(tx, ref, body.branchId, moved)
        need -= moved
      }
      if (need > 0) await reserveLine(tx, ref, body.branchId, need)
    }
    return this.#read(tx, deliveryId)
  }

  /** Despacha: `CREADO` → `EN_TRANSITO`. Baja el físico y la reserva de la sucursal, por lote FEFO. */
  @Post(':id/dispatch')
  @RequirePermission('logistics', 'editar')
  async dispatch(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(versionRequestSchema)) body: VersionRequest,
  ): Promise<Delivery> {
    const delivery = await this.#own(tx, principal, id)
    this.#assertFrom(delivery, 'CREADO')
    await dispatchCreated(tx, delivery, body.version)
    return this.#read(tx, id)
  }

  /** Cancela una entrega todavía no despachada. La reserva queda donde está, a cuenta del pedido. */
  @Post(':id/cancel')
  @RequirePermission('logistics', 'editar')
  async cancel(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(versionRequestSchema)) body: VersionRequest,
  ): Promise<Delivery> {
    const delivery = await this.#own(tx, principal, id)
    this.#assertFrom(delivery, 'CREADO')
    await tx.update(deliveryEntity, id, body.version, { status: 'CANCELADO' })
    await recordHistory(tx, id, 'CREADO', 'CANCELADO')
    return this.#read(tx, id)
  }

  /** Reprograma una entrega `CREADO` a otra fecha, con un motivo del catálogo; el estado vuelve a `CREADO` (ADR-002). */
  @Post(':id/reprogram')
  @RequirePermission('logistics', 'editar')
  async reprogram(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(reprogramDeliveryRequestSchema)) body: ReprogramDeliveryRequest,
  ): Promise<Delivery> {
    const delivery = await this.#own(tx, principal, id)
    this.#assertFrom(delivery, 'CREADO')
    const motivo = await resolveMotivo(tx, 'reprogramacion', body.motivoCode, body.motivoText)
    await reprogramCreated(tx, delivery, { version: body.version, newDate: body.newDate, motivoCode: motivo.codigo, motivoText: body.motivoText || motivo.descripcion })
    return this.#read(tx, id)
  }

  /**
   * Registra la entrega: único camino a `FINALIZADO` (ADR-BE-005). Por línea, `entregada + rechazada =
   * despachada`. Un rechazo pide motivo del catálogo (y evidencia si el motivo la exige); si el motivo
   * dispara logística inversa, lo rechazado queda en tránsito de retorno hasta confirmar la recepción.
   * Crea el remito (`REM-000001`) y suma lo entregado a las líneas del pedido.
   */
  @Post(':id/register')
  @RequirePermission('logistics', 'editar')
  async register(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(registerDeliveryRequestSchema)) body: RegisterDeliveryRequest,
  ): Promise<Delivery> {
    const delivery = await this.#own(tx, principal, id)
    this.#assertFrom(delivery, 'EN_TRANSITO')
    await registerDelivery(tx, delivery, { version: body.version, lines: body.lines, evidenceIds: body.evidenceIds })
    return this.#read(tx, id)
  }

  /** La entrega, bloqueada, con su sucursal chequeada contra las del usuario. */
  async #own(tx: CommandTx, principal: Principal, id: string): Promise<DeliveryRow> {
    const delivery = (await tx.select().from(deliveries).where(eq(deliveries.id, id)).for('update'))[0]
    if (delivery === undefined) throw new NotFoundError('delivery')
    assertBranch(principal, delivery.branchId)
    return delivery
  }

  #assertFrom(delivery: DeliveryRow, expected: DeliveryRow['status']): void {
    if (delivery.status !== expected) {
      const reason = allowedTransitionsOf(delivery.status).find(t => !t.allowed)?.reasonCode ?? null
      throw rule('invalid-transition', `La entrega está ${delivery.status}: la acción pide ${expected}`, { status: delivery.status, expected, reasonCode: reason })
    }
  }
  async #read(tx: CommandTx, id: string): Promise<Delivery> {
    const delivery = await loadDelivery(tx.select, id)
    if (delivery === null) throw new NotFoundError('delivery')
    return delivery
  }
}

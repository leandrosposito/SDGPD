import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common'
import {
  type AssignDeliveriesRequest,
  type AssignDeliveriesResponse,
  assignDeliveriesRequestSchema,
  type CreateTripRequest,
  createTripRequestSchema,
  idSchema,
  MAX_ASSIGNMENT_ROWS,
  MAX_ROUTE_POINTS,
  type MarkStopNotVisitedRequest,
  type MarkStopNotVisitedResponse,
  markStopNotVisitedRequestSchema,
  type RegisterPodRequest,
  type RegisterPodResponse,
  type ReorderStopsRequest,
  type ReportPositionRequest,
  registerPodRequestSchema,
  reorderStopsRequestSchema,
  reportPositionRequestSchema,
  type TransitionTripRequest,
  type Trip,
  type TripErrorCode,
  type TripListQuery,
  type TripPage,
  type TripPosition,
  type TripRoute,
  tripListQuerySchema,
  transitionTripRequestSchema,
  type UnassignDeliveriesRequest,
  unassignDeliveriesRequestSchema,
} from '@sdgpd/contracts'
import { and, asc, count, desc, eq, inArray, notInArray, type SQL } from 'drizzle-orm'
import { CurrentPrincipal } from '../auth/auth.guard.ts'
import { RequirePermission } from '../auth/route-policy.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import type { Principal } from '../db/auth-store.ts'
import type { CommandTx } from '../db/command.ts'
import { Database } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { offsetPage } from '../db/pagination.ts'
import {
  deliveries,
  deliveryLines,
  drivers,
  orders,
  tripPositions,
  tripStopDeliveries,
  tripStops,
  trips,
  users,
  vehicles,
  pods,
} from '../db/schema/index.ts'
import { assertFilesUploaded, dispatchCreated, type DeliveryRow, recordHistory, registerDelivery, reprogramCreated, resolveMotivo } from '../deliveries/commands.ts'
import { loadDelivery } from '../deliveries/deliveries.queries.ts'
import { Command } from '../http/command.interceptor.ts'
import { BusinessRuleError, ConflictError, ForbiddenError, NotFoundError } from '../http/errors.ts'
import { ListQueryPipe } from '../http/list-query.pipe.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { containsAny } from '../masters/masters.queries.ts'
import { toInstant } from '../settings/identity.queries.ts'
import { allowedTripTransitionsOf, assignmentEntity, loadTrip, overrideEntity, podEntity, positionEntity, stopEntity, toPod, toTripSummary, tripEntity, usedBultosByTrip } from './trips.queries.ts'

const rule = (code: TripErrorCode, message: string, details?: Record<string, unknown>): BusinessRuleError => new BusinessRuleError(code, message, details)
const now = (): string => new Date().toISOString()

type TripRow = typeof trips.$inferSelect

function assertBranch(principal: Principal, branchId: string): void {
  if (!principal.branchIds.has(branchId)) throw new ForbiddenError('branch-not-enabled', 'La sucursal no está habilitada para tu usuario')
}

/**
 * Viajes y paradas (BE-7; módulo `logistics`). El viaje agrupa paradas (visitas físicas) con sus entregas:
 * se arma en `Planificado`, se carga (`Despachado`), sale a la calle (`EnTransito`: despacha todas sus
 * entregas, todo o nada) y se rinde. Las rutas con `:id` de viaje validan la sucursal del viaje contra las
 * habilitadas del usuario.
 */
@Controller('trips')
export class TripsController {
  constructor(private readonly database: Database) {}

  @Get()
  @RequirePermission('logistics', 'ver')
  list(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(tripListQuerySchema)) query: TripListQuery): Promise<TripPage> {
    return this.database.read(actor.empresaId, async r => {
      const where: SQL | undefined = and(
        query.branchId === undefined ? undefined : eq(trips.branchId, query.branchId),
        query.status === undefined ? undefined : eq(trips.status, query.status),
        query.date === undefined ? undefined : eq(trips.tripDate, query.date),
        query.vehicleId === undefined ? undefined : eq(trips.vehicleId, query.vehicleId),
        query.driverId === undefined ? undefined : eq(trips.driverId, query.driverId),
      )
      const sortColumns = { date: trips.tripDate, status: trips.status, createdAt: trips.createdAt }
      const by = query.sortDirection === 'asc' ? asc : desc
      const page = await offsetPage({
        page: query.page,
        pageSize: query.pageSize,
        count: async () => (await r.select({ n: count() }).from(trips).where(where))[0]?.n ?? 0,
        fetch: (limit, offset) =>
          r
            .select({ t: trips, capacity: vehicles.bultos })
            .from(trips)
            .innerJoin(vehicles, eq(vehicles.id, trips.vehicleId))
            .where(where)
            .orderBy(by(sortColumns[query.sortField]), by(trips.id))
            .limit(limit)
            .offset(offset),
      })
      const ids = page.items.map(i => i.t.id)
      const used = await usedBultosByTrip(r.select, ids)
      const stopRows = ids.length === 0 ? [] : await r.select({ tripId: tripStops.tripId }).from(tripStops).where(inArray(tripStops.tripId, ids))
      return { ...page, items: page.items.map(({ t, capacity }) => toTripSummary(t, used.get(t.id) ?? 0, capacity, stopRows.filter(s => s.tripId === t.id).length)) }
    })
  }

  @Get(':id')
  @RequirePermission('logistics', 'ver')
  async get(@CurrentActor() actor: Actor, @Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<Trip> {
    const trip = await this.database.read(actor.empresaId, r => loadTrip(r.select, id))
    if (trip === null) throw new NotFoundError('trip')
    return trip
  }

  /** Alta en `Planificado` con sus paradas; numera `VIA-000001`. Vehículo y chofer activos de la empresa. */
  @Post()
  @RequirePermission('logistics', 'crear')
  async create(@Command() tx: CommandTx, @Body(new ZodValidationPipe(createTripRequestSchema)) body: CreateTripRequest): Promise<Trip> {
    const vehicle = (await tx.select().from(vehicles).where(eq(vehicles.id, body.vehicleId)))[0]
    if (vehicle === undefined || !vehicle.activo) throw rule('invalid-vehicle', 'El vehículo no existe o está inactivo', { vehicleId: body.vehicleId })
    const driver = (await tx.select().from(drivers).where(eq(drivers.id, body.driverId)))[0]
    if (driver === undefined || !driver.activo) throw rule('invalid-driver', 'El chofer no existe o está inactivo', { driverId: body.driverId })
    const id = newId()
    await tx.insert(tripEntity, {
      id,
      empresaId: tx.actor.empresaId,
      tripNumber: await tx.nextNumber('VIA'),
      branchId: body.branchId,
      vehicleId: body.vehicleId,
      driverId: body.driverId,
      tripDate: body.date,
      createdBy: tx.actor.userId,
    })
    for (const [index, stop] of body.stops.entries()) {
      await tx.insert(stopEntity, { id: newId(), empresaId: tx.actor.empresaId, tripId: id, stopOrder: index + 1, clientName: stop.clientName, address: stop.address })
    }
    return this.#read(tx, id)
  }

  /**
   * Cambia el estado. `Despachado` → `EnTransito` despacha TODAS las entregas del viaje en la misma
   * transacción (si una falla, ninguna sale). `Cancelado` suelta las entregas. `Rendido` exige que ninguna
   * parada esté `Pendiente`.
   */
  @Post(':id/transition')
  @RequirePermission('logistics', 'editar')
  async transition(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(transitionTripRequestSchema)) body: TransitionTripRequest,
  ): Promise<Trip> {
    const trip = await this.#own(tx, principal, id)
    const allowed = allowedTripTransitionsOf(trip.status).find(t => t.transition === body.to)
    if (allowed?.allowed !== true) {
      throw rule('invalid-transition', `No se puede pasar de ${trip.status} a ${body.to}`, { from: trip.status, to: body.to, reasonCode: allowed?.reasonCode ?? 'invalid-transition' })
    }
    await tx.update(tripEntity, id, body.version, { status: body.to, updatedAt: now() })
    const assignments = await tx.select().from(tripStopDeliveries).where(eq(tripStopDeliveries.tripId, id))
    if (body.to === 'Cancelado') {
      for (const a of assignments) await tx.removeChild(assignmentEntity, a.id)
    } else if (body.to === 'EnTransito') {
      const rows = await tx.select().from(deliveries).where(inArray(deliveries.id, assignments.map(a => a.deliveryId))).orderBy(asc(deliveries.id)).for('update')
      for (const d of rows) {
        if (d.status !== 'CREADO') throw rule('invalid-delivery', 'Hay entregas del viaje que ya no están creadas', { deliveryId: d.id, status: d.status })
        await dispatchCreated(tx, d, d.version)
      }
    } else if (body.to === 'Rendido') {
      const pending = await tx.select({ id: tripStops.id }).from(tripStops).where(and(eq(tripStops.tripId, id), eq(tripStops.status, 'Pendiente')))
      if (pending.length > 0) throw rule('stops-pending', 'Hay paradas pendientes', { stopIds: pending.map(p => p.id) })
    }
    return this.#read(tx, id)
  }

  /** Reordena las paradas (todas, en el orden nuevo). Solo `Planificado` o `Despachado`. */
  @Put(':id/stops/order')
  @RequirePermission('logistics', 'editar')
  async reorder(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(reorderStopsRequestSchema)) body: ReorderStopsRequest,
  ): Promise<Trip> {
    const trip = await this.#own(tx, principal, id)
    if (trip.status !== 'Planificado' && trip.status !== 'Despachado') throw rule('trip-not-editable', 'El viaje ya salió o está cerrado', { status: trip.status })
    const stops = await tx.select().from(tripStops).where(eq(tripStops.tripId, id)).for('update')
    const same = stops.length === body.stopIds.length && new Set(body.stopIds).size === stops.length && stops.every(s => body.stopIds.includes(s.id))
    if (!same) throw rule('stops-mismatch', 'El orden tiene que incluir exactamente las paradas del viaje', { expected: stops.map(s => s.id) })
    await tx.update(tripEntity, id, body.version, { updatedAt: now() })
    for (const [index, stopId] of body.stopIds.entries()) {
      const stop = stops.find(s => s.id === stopId)
      if (stop !== undefined && stop.stopOrder !== index + 1) await tx.update(stopEntity, stop.id, stop.version, { stopOrder: index + 1 })
    }
    return this.#read(tx, id)
  }

  /**
   * Asigna entregas a una parada (A7). Solo con el viaje `Planificado` y la parada `Pendiente`; las entregas
   * tienen que estar `CREADO` y ser de la sucursal del viaje (`invalid-delivery`). Las que ya están en un
   * viaje no frenan el lote: se aplican las libres y las otras vuelven en `conflicts`. Techo
   * `MAX_ASSIGNMENT_ROWS` (nada se asigna si se supera) y capacidad por bultos con override con motivo.
   */
  @Post(':id/stops/:stopId/assign')
  @RequirePermission('logistics', 'editar')
  async assign(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Param('stopId', new ZodValidationPipe(idSchema)) stopId: string,
    @Body(new ZodValidationPipe(assignDeliveriesRequestSchema)) body: AssignDeliveriesRequest,
  ): Promise<AssignDeliveriesResponse> {
    const trip = await this.#own(tx, principal, id)
    if (trip.status !== 'Planificado') throw rule('trip-not-editable', 'Solo se asigna a un viaje planificado', { status: trip.status })
    if (trip.version !== body.version) throw new ConflictError('version-conflict', 'El viaje cambió desde que se leyó', { currentVersion: trip.version })
    const stop = (await tx.select().from(tripStops).where(and(eq(tripStops.id, stopId), eq(tripStops.tripId, id))).for('update'))[0]
    if (stop === undefined) throw new NotFoundError('trip-stop')
    if (stop.status !== 'Pendiente') throw rule('stop-not-pending', 'La parada ya no está pendiente', { status: stop.status })

    let candidateIds: string[]
    if (body.selection.mode === 'list') {
      candidateIds = [...new Set(body.selection.deliveryIds)]
      const found = await tx.select().from(deliveries).where(inArray(deliveries.id, candidateIds))
      const invalid = candidateIds.filter(cid => {
        const d = found.find(f => f.id === cid)
        return d === undefined || d.status !== 'CREADO' || d.branchId !== trip.branchId
      })
      if (invalid.length > 0) throw rule('invalid-delivery', 'Hay entregas que no se pueden asignar: tienen que estar creadas y ser de la sucursal del viaje', { deliveryIds: invalid })
    } else {
      const sel = body.selection
      const where: SQL | undefined = and(
        eq(deliveries.status, 'CREADO'),
        eq(deliveries.branchId, trip.branchId),
        sel.filters.date === undefined ? undefined : eq(deliveries.deliveryDate, sel.filters.date),
        sel.filters.search === undefined ? undefined : containsAny(sel.filters.search, [orders.orderNumber, orders.clientName]),
        sel.excludedIds.length === 0 ? undefined : notInArray(deliveries.id, sel.excludedIds),
      )
      const matched = await tx.select({ id: deliveries.id }).from(deliveries).innerJoin(orders, eq(orders.id, deliveries.orderId)).where(where).orderBy(asc(deliveries.id)).limit(MAX_ASSIGNMENT_ROWS + 1)
      candidateIds = matched.map(m => m.id)
    }
    if (candidateIds.length > MAX_ASSIGNMENT_ROWS) {
      throw rule('exceeds-limit', 'La selección supera el máximo por asignación: acotá el filtro', { limit: MAX_ASSIGNMENT_ROWS, matched: candidateIds.length })
    }

    const owners = candidateIds.length === 0 ? [] : await tx.select().from(tripStopDeliveries).where(inArray(tripStopDeliveries.deliveryId, candidateIds))
    const conflicts = owners.map(o => ({ deliveryId: o.deliveryId, assignedToTripId: o.tripId }))
    const free = candidateIds.filter(cid => !owners.some(o => o.deliveryId === cid))

    const capacity = (await tx.select({ bultos: vehicles.bultos }).from(vehicles).where(eq(vehicles.id, trip.vehicleId)))[0]?.bultos ?? 0
    const lines = free.length === 0 ? [] : await tx.select({ n: deliveryLines.dispatchedQuantity }).from(deliveryLines).where(inArray(deliveryLines.deliveryId, free))
    const requested = lines.reduce((n, l) => n + l.n, 0)
    const used = (await usedBultosByTrip(tx.select, [id])).get(id) ?? 0
    const total = used + requested
    const exceeds = total > capacity
    if (exceeds && body.force === undefined) throw rule('exceeds-capacity', 'El vehículo no tiene capacidad para todo', { used, requested, capacity })

    for (const deliveryId of free) await tx.insert(assignmentEntity, { id: newId(), empresaId: tx.actor.empresaId, tripId: id, stopId, deliveryId })
    if (exceeds && body.force !== undefined) {
      await tx.insert(overrideEntity, { id: newId(), empresaId: tx.actor.empresaId, tripId: id, userId: tx.actor.userId, reason: body.force.reason, deltaBultos: total - capacity })
    }
    await tx.update(tripEntity, id, body.version, { overloaded: exceeds, updatedAt: now() })
    return { trip: await this.#read(tx, id), assignedIds: free, conflicts }
  }

  /** Saca entregas de una parada (solo `Planificado`). */
  @Post(':id/stops/:stopId/unassign')
  @RequirePermission('logistics', 'editar')
  async unassign(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Param('stopId', new ZodValidationPipe(idSchema)) stopId: string,
    @Body(new ZodValidationPipe(unassignDeliveriesRequestSchema)) body: UnassignDeliveriesRequest,
  ): Promise<Trip> {
    const trip = await this.#own(tx, principal, id)
    if (trip.status !== 'Planificado') throw rule('trip-not-editable', 'Solo se modifica un viaje planificado', { status: trip.status })
    const rows = await tx.select().from(tripStopDeliveries).where(and(eq(tripStopDeliveries.stopId, stopId), inArray(tripStopDeliveries.deliveryId, body.deliveryIds)))
    const missing = body.deliveryIds.filter(d => !rows.some(r => r.deliveryId === d))
    if (missing.length > 0) throw rule('delivery-not-in-stop', 'Hay entregas que no son de esa parada', { deliveryIds: missing })
    for (const row of rows) await tx.removeChild(assignmentEntity, row.id)
    const capacity = (await tx.select({ bultos: vehicles.bultos }).from(vehicles).where(eq(vehicles.id, trip.vehicleId)))[0]?.bultos ?? 0
    const used = (await usedBultosByTrip(tx.select, [id])).get(id) ?? 0
    await tx.update(tripEntity, id, body.version, { overloaded: used > capacity, updatedAt: now() })
    return this.#read(tx, id)
  }

  /** La app del chofer reporta su posición; solo con el viaje `EnTransito`. */
  @Post(':id/position')
  @RequirePermission('logistics', 'editar')
  async reportPosition(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(reportPositionRequestSchema)) body: ReportPositionRequest,
  ): Promise<TripPosition> {
    const trip = await this.#own(tx, principal, id)
    if (trip.status !== 'EnTransito') throw rule('trip-not-in-progress', 'El viaje no está en la calle', { status: trip.status })
    const positionId = newId()
    await tx.insert(positionEntity, { id: positionId, empresaId: tx.actor.empresaId, tripId: id, lat: body.lat, lng: body.lng, accuracy: body.accuracy ?? null, deviceAt: body.deviceAt })
    const row = (await tx.select().from(tripPositions).where(eq(tripPositions.id, positionId)))[0]
    if (row === undefined) throw new NotFoundError('trip-position')
    return toPosition(row)
  }

  /** La última posición (liviana, para el polling), o `null`. */
  @Get(':id/position')
  @RequirePermission('logistics', 'ver')
  async position(@CurrentActor() actor: Actor, @Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<{ position: TripPosition | null }> {
    return this.database.read(actor.empresaId, async r => {
      if ((await r.select({ id: trips.id }).from(trips).where(eq(trips.id, id)))[0] === undefined) throw new NotFoundError('trip')
      const row = (await r.select().from(tripPositions).where(eq(tripPositions.tripId, id)).orderBy(desc(tripPositions.deviceAt), desc(tripPositions.id)).limit(1))[0]
      return { position: row === undefined ? null : toPosition(row) }
    })
  }

  /** El recorrido, a lo sumo `MAX_ROUTE_POINTS` puntos: se conservan el primero y el último y el resto se muestrea parejo. */
  @Get(':id/route')
  @RequirePermission('logistics', 'ver')
  async route(@CurrentActor() actor: Actor, @Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<TripRoute> {
    return this.database.read(actor.empresaId, async r => {
      if ((await r.select({ id: trips.id }).from(trips).where(eq(trips.id, id)))[0] === undefined) throw new NotFoundError('trip')
      const rows = await r.select().from(tripPositions).where(eq(tripPositions.tripId, id)).orderBy(asc(tripPositions.deviceAt), asc(tripPositions.id))
      const sampled = downsample(rows, MAX_ROUTE_POINTS)
      return { tripId: id, totalPoints: rows.length, simplified: sampled.length < rows.length, points: sampled.map(toPosition) }
    })
  }

  /**
   * POD (ADR-010 §7): registra la entrega de una entrega de la parada (con sus líneas: único camino a
   * `FINALIZADO`, crea el remito) y guarda la prueba (receptor, firma, fotos, ubicación). La parada pasa a
   * `Visitada` cuando todas sus entregas quedaron finalizadas.
   */
  @Post(':id/stops/:stopId/pod')
  @RequirePermission('logistics', 'editar')
  async registerPod(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Param('stopId', new ZodValidationPipe(idSchema)) stopId: string,
    @Body(new ZodValidationPipe(registerPodRequestSchema)) body: RegisterPodRequest,
  ): Promise<RegisterPodResponse> {
    const trip = await this.#own(tx, principal, id)
    if (trip.status !== 'EnTransito') throw rule('trip-not-in-progress', 'El viaje no está en la calle', { status: trip.status })
    const stop = (await tx.select().from(tripStops).where(and(eq(tripStops.id, stopId), eq(tripStops.tripId, id))).for('update'))[0]
    if (stop === undefined) throw new NotFoundError('trip-stop')
    const assigned = await tx.select().from(tripStopDeliveries).where(eq(tripStopDeliveries.stopId, stopId))
    if (!assigned.some(a => a.deliveryId === body.deliveryId)) throw rule('delivery-not-in-stop', 'La entrega no es de esa parada', { deliveryId: body.deliveryId })
    const delivery = (await tx.select().from(deliveries).where(eq(deliveries.id, body.deliveryId)).for('update'))[0]
    if (delivery === undefined) throw new NotFoundError('delivery')
    const existing = await tx.select({ id: pods.id }).from(pods).where(eq(pods.deliveryId, delivery.id))
    if (existing.length > 0) throw rule('pod-already-registered', 'La entrega ya tiene POD', { deliveryId: delivery.id })
    await assertFilesUploaded(tx, [...(body.signatureFileId === undefined ? [] : [body.signatureFileId]), ...body.imageFileIds])
    await registerDelivery(tx, delivery, { version: body.deliveryVersion, lines: body.lines, evidenceIds: body.evidenceIds })

    const podId = newId()
    await tx.insert(podEntity, {
      id: podId,
      empresaId: tx.actor.empresaId,
      deliveryId: delivery.id,
      stopId,
      receiverName: body.receiver.name,
      receiverDocument: body.receiver.document,
      signatureFileId: body.signatureFileId ?? null,
      imageFileIds: body.imageFileIds,
      lat: body.location?.lat ?? null,
      lng: body.location?.lng ?? null,
      accuracy: body.location?.accuracy ?? null,
      notes: body.notes,
      deviceAt: body.deviceAt,
      createdBy: tx.actor.userId,
    })
    const stopDeliveries = await tx.select({ status: deliveries.status }).from(deliveries).where(inArray(deliveries.id, assigned.map(a => a.deliveryId)))
    if (stopDeliveries.every(d => d.status === 'FINALIZADO' || d.status === 'CANCELADO')) {
      await tx.update(stopEntity, stop.id, stop.version, { status: 'Visitada' })
    }
    const podRow = (await tx.select().from(pods).where(eq(pods.id, podId)))[0]
    const fullDelivery = await loadDelivery(tx.select, delivery.id)
    if (podRow === undefined || fullDelivery === null) throw new NotFoundError('pod')
    return { pod: toPod(podRow, await this.#userName(tx, tx.actor.userId)), delivery: fullDelivery, trip: await this.#read(tx, id) }
  }

  /**
   * "Entrega no realizada": marca la parada como no visitada, todo o nada. Viaje `Despachado`: cada entrega
   * se reprograma a `newDate` y sale del viaje. Viaje `EnTransito`: la mercadería está en el camión, así que
   * cada entrega se cierra con un remito de rechazo total (motivo del catálogo `no-entrega`), lo despachado
   * queda en tránsito de retorno y el pedido recupera el pendiente para despachar de nuevo.
   */
  @Post(':id/stops/:stopId/not-visited')
  @RequirePermission('logistics', 'editar')
  async notVisited(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Param('stopId', new ZodValidationPipe(idSchema)) stopId: string,
    @Body(new ZodValidationPipe(markStopNotVisitedRequestSchema)) body: MarkStopNotVisitedRequest,
  ): Promise<MarkStopNotVisitedResponse> {
    const trip = await this.#own(tx, principal, id)
    if (trip.status !== 'Despachado' && trip.status !== 'EnTransito') throw rule('trip-not-in-progress', 'El viaje todavía no salió o ya se cerró', { status: trip.status })
    const stop = (await tx.select().from(tripStops).where(and(eq(tripStops.id, stopId), eq(tripStops.tripId, id))).for('update'))[0]
    if (stop === undefined) throw new NotFoundError('trip-stop')
    if (stop.status !== 'Pendiente') throw rule('stop-not-pending', 'La parada ya no está pendiente', { status: stop.status })
    const assigned = await tx.select().from(tripStopDeliveries).where(eq(tripStopDeliveries.stopId, stopId))
    if (assigned.length === 0) throw rule('stop-without-deliveries', 'La parada no tiene entregas')
    const rows = await tx.select().from(deliveries).where(inArray(deliveries.id, assigned.map(a => a.deliveryId))).orderBy(asc(deliveries.id)).for('update')
    const closed = rows.filter(d => d.status === 'FINALIZADO' || d.status === 'CANCELADO')
    if (closed.length > 0) throw rule('delivery-already-closed', 'Hay entregas de la parada ya finalizadas o canceladas', { deliveryIds: closed.map(d => d.id) })

    const outcomes: MarkStopNotVisitedResponse['outcomes'] = []
    for (const d of rows) outcomes.push(await this.#closeNotVisited(tx, d, body))
    await tx.update(stopEntity, stop.id, stop.version, { status: 'NoVisitada' })
    await tx.update(tripEntity, id, trip.version, { updatedAt: now() })
    return { trip: await this.#read(tx, id), outcomes }
  }

  async #closeNotVisited(tx: CommandTx, d: DeliveryRow, body: MarkStopNotVisitedRequest): Promise<MarkStopNotVisitedResponse['outcomes'][number]> {
    const motivo = await resolveMotivo(tx, 'no-entrega', body.motivoCode, body.motivoText)
    const text = body.motivoText || motivo.descripcion
    if (d.status === 'CREADO') {
      await reprogramCreated(tx, d, { version: d.version, newDate: body.newDate, motivoCode: motivo.codigo, motivoText: text })
      const assignment = (await tx.select().from(tripStopDeliveries).where(eq(tripStopDeliveries.deliveryId, d.id)))[0]
      if (assignment !== undefined) await tx.removeChild(assignmentEntity, assignment.id)
      return { deliveryId: d.id, outcome: 'reprogrammed' }
    }
    const lines = await tx.select().from(deliveryLines).where(eq(deliveryLines.deliveryId, d.id))
    await registerDelivery(tx, d, {
      version: d.version,
      evidenceIds: body.evidenceIds,
      motivoTipo: 'no-entrega',
      lines: lines.map(l => ({ orderLineId: l.orderLineId, deliveredQuantity: 0, rejectedQuantity: l.dispatchedQuantity, motivoCode: motivo.codigo, motivoText: body.motivoText })),
    })
    await recordHistory(tx, d.id, 'FINALIZADO', 'FINALIZADO', { motivoCode: motivo.codigo, motivoText: text, newDate: body.newDate })
    return { deliveryId: d.id, outcome: 'closed-with-return' }
  }

  async #userName(tx: CommandTx, userId: string): Promise<string> {
    return (await tx.select({ n: users.fullName }).from(users).where(eq(users.id, userId)))[0]?.n ?? ''
  }

  /** El viaje bloqueado, con su sucursal contra las del usuario. */
  async #own(tx: CommandTx, principal: Principal, id: string): Promise<TripRow> {
    const trip = (await tx.select().from(trips).where(eq(trips.id, id)).for('update'))[0]
    if (trip === undefined) throw new NotFoundError('trip')
    assertBranch(principal, trip.branchId)
    return trip
  }

  async #read(tx: CommandTx, id: string): Promise<Trip> {
    const trip = await loadTrip(tx.select, id)
    if (trip === null) throw new NotFoundError('trip')
    return trip
  }
}

function toPosition(row: typeof tripPositions.$inferSelect): TripPosition {
  return { tripId: row.tripId, lat: row.lat, lng: row.lng, accuracy: row.accuracy, deviceAt: toInstant(row.deviceAt), serverAt: toInstant(row.serverAt) }
}

/** A lo sumo `max` puntos, parejos, conservando el primero y el último. */
function downsample<T>(rows: T[], max: number): T[] {
  if (rows.length <= max) return rows
  const step = (rows.length - 1) / (max - 1)
  const picked: T[] = []
  for (let i = 0; i < max; i++) {
    const row = rows[Math.round(i * step)]
    if (row !== undefined) picked.push(row)
  }
  return picked
}

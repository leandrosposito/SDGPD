import type { AllowedTripTransition, Pod, Trip, TripStatus, TripSummary } from '@sdgpd/contracts'
import { TRIP_STATUSES } from '@sdgpd/contracts'
import { asc, eq, inArray, type InferSelectModel, sql } from 'drizzle-orm'
import { auditedEntity } from '../db/command.ts'
import type { ReadTx } from '../db/database.ts'
import { deliveryLines, pods, tripOverrides, tripPositions, tripStopDeliveries, tripStops, trips, users, vehicles } from '../db/schema/index.ts'
import { toInstant } from '../settings/identity.queries.ts'

export const tripEntity = auditedEntity(trips, 'trip')
export const stopEntity = auditedEntity(tripStops, 'trip-stop')
export const assignmentEntity = auditedEntity(tripStopDeliveries, 'trip-stop-delivery')
export const overrideEntity = auditedEntity(tripOverrides, 'trip-override')
export const podEntity = auditedEntity(pods, 'pod')
export const positionEntity = auditedEntity(tripPositions, 'trip-position')

type TripRow = InferSelectModel<typeof trips>

/**
 * Transiciones posibles de un viaje, calculadas en el servidor (ADR-010 §3). `Planificado` → `Despachado`
 * (cargado) o `Cancelado`; `Despachado` → `EnTransito` (sale: despacha sus entregas) o `Cancelado`;
 * `EnTransito` → `Rendido`. Un viaje que ya salió no se cancela: se rinde con lo que se pudo entregar.
 */
export function allowedTripTransitionsOf(from: TripStatus): AllowedTripTransition[] {
  const next: Record<TripStatus, readonly TripStatus[]> = {
    Planificado: ['Despachado', 'Cancelado'],
    Despachado: ['EnTransito', 'Cancelado'],
    EnTransito: ['Rendido'],
    Rendido: [],
    Cancelado: [],
  }
  const reason = (to: TripStatus): string => {
    if (from === 'Rendido') return 'trip-closed'
    if (from === 'Cancelado') return 'trip-cancelled'
    if (from === 'EnTransito') return to === 'Cancelado' ? 'already-departed' : 'already-in-progress'
    if (to === 'Rendido') return 'not-in-progress'
    if (to === 'EnTransito') return 'not-loaded'
    return 'invalid-transition'
  }
  return TRIP_STATUSES.filter(to => to !== from).map(to => (next[from].includes(to) ? { transition: to, allowed: true, reasonCode: null } : { transition: to, allowed: false, reasonCode: reason(to) }))
}

/** Bultos asignados por viaje: la suma de lo despachado en las entregas de sus paradas. */
export async function usedBultosByTrip(select: ReadTx['select'], tripIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>()
  if (tripIds.length === 0) return result
  const rows = await select({ tripId: tripStopDeliveries.tripId, bultos: sql<number>`coalesce(sum(${deliveryLines.dispatchedQuantity}), 0)::int` })
    .from(tripStopDeliveries)
    .innerJoin(deliveryLines, eq(deliveryLines.deliveryId, tripStopDeliveries.deliveryId))
    .where(inArray(tripStopDeliveries.tripId, tripIds))
    .groupBy(tripStopDeliveries.tripId)
  for (const r of rows) result.set(r.tripId, r.bultos)
  return result
}

function tripFields(row: TripRow, used: number, capacity: number) {
  return {
    id: row.id,
    tripNumber: row.tripNumber,
    branchId: row.branchId,
    vehicleId: row.vehicleId,
    driverId: row.driverId,
    date: row.tripDate,
    status: row.status,
    usedBultos: used,
    capacityBultos: capacity,
    overloaded: row.overloaded,
    allowedTransitions: allowedTripTransitionsOf(row.status),
    version: row.version,
    createdAt: toInstant(row.createdAt),
    updatedAt: toInstant(row.updatedAt),
  }
}

export function toTripSummary(row: TripRow, used: number, capacity: number, stopCount: number): TripSummary {
  return { ...tripFields(row, used, capacity), stopCount }
}

/** El viaje completo (paradas con sus entregas, overrides); `null` si no existe o no es de la empresa. */
export async function loadTrip(select: ReadTx['select'], id: string): Promise<Trip | null> {
  const row = (await select({ t: trips, capacity: vehicles.bultos }).from(trips).innerJoin(vehicles, eq(vehicles.id, trips.vehicleId)).where(eq(trips.id, id)))[0]
  if (row === undefined) return null
  const used = (await usedBultosByTrip(select, [id])).get(id) ?? 0
  const stops = await select().from(tripStops).where(eq(tripStops.tripId, id)).orderBy(asc(tripStops.stopOrder), asc(tripStops.id))
  const assignments = await select().from(tripStopDeliveries).where(eq(tripStopDeliveries.tripId, id)).orderBy(asc(tripStopDeliveries.id))
  const overrideRows = await select({ o: tripOverrides, userName: users.fullName })
    .from(tripOverrides)
    .innerJoin(users, eq(users.id, tripOverrides.userId))
    .where(eq(tripOverrides.tripId, id))
    .orderBy(asc(tripOverrides.at), asc(tripOverrides.id))
  return {
    ...tripFields(row.t, used, row.capacity),
    stops: stops.map(s => ({
      id: s.id,
      tripId: s.tripId,
      order: s.stopOrder,
      clientName: s.clientName,
      address: s.address,
      status: s.status,
      deliveryIds: assignments.filter(a => a.stopId === s.id).map(a => a.deliveryId),
    })),
    overrides: overrideRows.map(({ o, userName }) => ({ userId: o.userId, userName, at: toInstant(o.at), reason: o.reason, deltaBultos: o.deltaBultos })),
  }
}

export function toPod(row: InferSelectModel<typeof pods>, createdByName: string): Pod {
  return {
    id: row.id,
    deliveryId: row.deliveryId,
    stopId: row.stopId,
    receiverName: row.receiverName,
    receiverDocument: row.receiverDocument,
    signatureFileId: row.signatureFileId,
    imageFileIds: row.imageFileIds,
    location: row.lat === null || row.lng === null ? null : { lat: row.lat, lng: row.lng, accuracy: row.accuracy ?? 0 },
    notes: row.notes,
    deviceAt: toInstant(row.deviceAt),
    serverAt: toInstant(row.serverAt),
    createdBy: row.createdBy,
    createdByName,
  }
}

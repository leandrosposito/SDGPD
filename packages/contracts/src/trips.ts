import { z } from 'zod'
import { registerDeliveryLineSchema, deliverySchema } from './deliveries.ts'
import { idSchema, versionSchema } from './id.ts'
import { offsetPageSchema } from './pagination.ts'
import { offsetListQuerySchema } from './query.ts'
import { SEARCH_MAX_LENGTH } from './suppliers.ts'
import { dateSchema, instantSchema } from './time.ts'

/**
 * Viajes, paradas, asignación, posición, POD y "no visitada" (BE-7; ADR-BE-005, ADR-010 y ADR-011 del
 * frontend, ADR-BE-008). Un viaje agrupa paradas (una visita física a una dirección); cada parada lleva
 * entregas. Los estados conservan el vocabulario del frontend (`Planificado`, `EnTransito`...). La
 * capacidad es por bultos (suma de lo despachado en las entregas del viaje); peso y volumen no se
 * calculan porque el producto no tiene esas medidas.
 */

export const MAX_ASSIGNMENT_ROWS = 100
export const MAX_ROUTE_POINTS = 500
export const MAX_TRIP_STOPS = 100

export const TRIP_STATUSES = ['Planificado', 'Despachado', 'EnTransito', 'Rendido', 'Cancelado'] as const
export const tripStatusSchema = z.enum(TRIP_STATUSES)
export type TripStatus = z.infer<typeof tripStatusSchema>

export const STOP_STATUSES = ['Pendiente', 'Visitada', 'NoVisitada', 'Reprogramada'] as const
export const stopStatusSchema = z.enum(STOP_STATUSES)
export type StopStatus = z.infer<typeof stopStatusSchema>

// ---------------------------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------------------------

export const stopSchema = z
  .object({
    id: idSchema,
    tripId: idSchema,
    order: z.int().positive(),
    clientName: z.string(),
    address: z.string(),
    status: stopStatusSchema,
    deliveryIds: z.array(idSchema),
  })
  .strict()
export type Stop = z.infer<typeof stopSchema>

export const capacityOverrideSchema = z
  .object({ userId: idSchema, userName: z.string(), at: instantSchema, reason: z.string(), deltaBultos: z.int() })
  .strict()
export type CapacityOverride = z.infer<typeof capacityOverrideSchema>

/** Transición posible del viaje, calculada en el servidor (`reasonCode` en kebab-case, ADR-BE-004 objeción 2). */
export const allowedTripTransitionSchema = z.object({ transition: tripStatusSchema, allowed: z.boolean(), reasonCode: z.string().nullable() }).strict()
export type AllowedTripTransition = z.infer<typeof allowedTripTransitionSchema>

const tripFields = {
  id: idSchema,
  tripNumber: z.string(),
  branchId: idSchema,
  vehicleId: idSchema,
  driverId: idSchema,
  date: dateSchema,
  status: tripStatusSchema,
  /** Bultos asignados (suma de lo despachado en las entregas del viaje) y los que admite el vehículo. */
  usedBultos: z.int().nonnegative(),
  capacityBultos: z.int().nonnegative(),
  overloaded: z.boolean(),
  allowedTransitions: z.array(allowedTripTransitionSchema),
  version: versionSchema,
  createdAt: instantSchema,
  updatedAt: instantSchema,
}

export const tripSummarySchema = z.object({ ...tripFields, stopCount: z.int().nonnegative() }).strict()
export type TripSummary = z.infer<typeof tripSummarySchema>

export const tripSchema = z.object({ ...tripFields, stops: z.array(stopSchema), overrides: z.array(capacityOverrideSchema) }).strict()
export type Trip = z.infer<typeof tripSchema>

export const tripListQuerySchema = offsetListQuerySchema({
  sortFields: ['date', 'status', 'createdAt'],
  defaultSort: 'date',
  defaultDirection: 'desc',
  filters: { branchId: idSchema, status: tripStatusSchema, date: dateSchema, vehicleId: idSchema, driverId: idSchema },
})
export type TripListQuery = z.infer<typeof tripListQuerySchema>

export const tripPageSchema = offsetPageSchema(tripSummarySchema)
export type TripPage = z.infer<typeof tripPageSchema>

// ---------------------------------------------------------------------------------------------
// Comandos del viaje
// ---------------------------------------------------------------------------------------------

export const createTripStopSchema = z.object({ clientName: z.string().trim().min(1).max(200), address: z.string().trim().min(1).max(300) }).strict()

/** POST /trips: nace `Planificado` con sus paradas (numeración `VIA`). Vehículo y chofer activos de la empresa. */
export const createTripRequestSchema = z
  .object({
    branchId: idSchema,
    vehicleId: idSchema,
    driverId: idSchema,
    date: dateSchema,
    stops: z.array(createTripStopSchema).max(MAX_TRIP_STOPS).default([]),
  })
  .strict()
export type CreateTripRequest = z.infer<typeof createTripRequestSchema>

/**
 * POST /trips/{id}/transition. `Planificado` → `Despachado` (cargado, sin efecto de stock) o `Cancelado`;
 * `Despachado` → `EnTransito` (sale a la calle: despacha todas sus entregas, todo o nada) o `Cancelado`;
 * `EnTransito` → `Rendido` (con todas las paradas resueltas).
 */
export const transitionTripRequestSchema = z.object({ version: versionSchema, to: tripStatusSchema }).strict()
export type TransitionTripRequest = z.infer<typeof transitionTripRequestSchema>

/** PUT /trips/{id}/stops/order: el nuevo orden, con TODAS las paradas del viaje. Solo en `Planificado` o `Despachado`. */
export const reorderStopsRequestSchema = z.object({ version: versionSchema, stopIds: z.array(idSchema).min(1).max(MAX_TRIP_STOPS) }).strict()
export type ReorderStopsRequest = z.infer<typeof reorderStopsRequestSchema>

// ---------------------------------------------------------------------------------------------
// Asignación (A7, ADR-011 del frontend)
// ---------------------------------------------------------------------------------------------

/** Filtros del modo `filter`: los mismos del listado de entregas, acotados a las `CREADO` de la sucursal del viaje. */
export const assignFiltersSchema = z
  .object({ date: dateSchema.optional(), search: z.string().trim().min(1).max(SEARCH_MAX_LENGTH).optional() })
  .strict()

export const assignSelectionSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('list'), deliveryIds: z.array(idSchema).min(1).max(MAX_ASSIGNMENT_ROWS) }).strict(),
  z.object({ mode: z.literal('filter'), filters: assignFiltersSchema, excludedIds: z.array(idSchema).max(MAX_ASSIGNMENT_ROWS).default([]) }).strict(),
])

/**
 * POST /trips/{id}/stops/{stopId}/assign. `version` es la del viaje leído (409 si cambió). Si la selección
 * supera `MAX_ASSIGNMENT_ROWS`, 422 `exceeds-limit` y no se asigna nada. Si no entra en el vehículo,
 * 422 `exceeds-capacity`, salvo con `force.reason` (obligatorio): el viaje queda `overloaded` y el
 * override se registra (quién, cuándo, por qué, por cuánto). Las entregas que ya pertenecen a otro viaje
 * no frenan el lote: se aplican las libres y las otras vuelven en `conflicts`.
 */
export const assignDeliveriesRequestSchema = z
  .object({ version: versionSchema, selection: assignSelectionSchema, force: z.object({ reason: z.string().trim().min(1).max(300) }).strict().optional() })
  .strict()
export type AssignDeliveriesRequest = z.infer<typeof assignDeliveriesRequestSchema>

export const assignConflictSchema = z.object({ deliveryId: idSchema, assignedToTripId: idSchema }).strict()

export const assignDeliveriesResponseSchema = z
  .object({ trip: tripSchema, assignedIds: z.array(idSchema), conflicts: z.array(assignConflictSchema) })
  .strict()
export type AssignDeliveriesResponse = z.infer<typeof assignDeliveriesResponseSchema>

/** POST /trips/{id}/stops/{stopId}/unassign: saca entregas de la parada (solo en `Planificado`). */
export const unassignDeliveriesRequestSchema = z.object({ version: versionSchema, deliveryIds: z.array(idSchema).min(1).max(MAX_ASSIGNMENT_ROWS) }).strict()
export type UnassignDeliveriesRequest = z.infer<typeof unassignDeliveriesRequestSchema>

// ---------------------------------------------------------------------------------------------
// Posición y recorrido (ADR-011 del frontend, sección 4)
// ---------------------------------------------------------------------------------------------

const latSchema = z.number().min(-90).max(90)
const lngSchema = z.number().min(-180).max(180)

/** POST /trips/{id}/position: la manda la app del chofer; solo con el viaje `EnTransito`. */
export const reportPositionRequestSchema = z
  .object({ lat: latSchema, lng: lngSchema, accuracy: z.number().nonnegative().max(100_000).optional(), deviceAt: instantSchema })
  .strict()
export type ReportPositionRequest = z.infer<typeof reportPositionRequestSchema>

export const tripPositionSchema = z
  .object({ tripId: idSchema, lat: latSchema, lng: lngSchema, accuracy: z.number().nullable(), deviceAt: instantSchema, serverAt: instantSchema })
  .strict()
export type TripPosition = z.infer<typeof tripPositionSchema>

/** GET /trips/{id}/position: la última, o `null` si todavía no hay. */
export const tripPositionResultSchema = z.object({ position: tripPositionSchema.nullable() }).strict()

/** GET /trips/{id}/route: el recorrido, simplificado a lo sumo a `MAX_ROUTE_POINTS` puntos (el primero y el último se conservan). */
export const tripRouteSchema = z
  .object({ tripId: idSchema, totalPoints: z.int().nonnegative(), simplified: z.boolean(), points: z.array(tripPositionSchema).max(MAX_ROUTE_POINTS) })
  .strict()
export type TripRoute = z.infer<typeof tripRouteSchema>

// ---------------------------------------------------------------------------------------------
// POD (ADR-010 §7; ADR-BE-005, objeción 2: el POD es el único camino a FINALIZADO desde la calle)
// ---------------------------------------------------------------------------------------------

export const podReceiverSchema = z.object({ name: z.string().trim().min(1).max(200), document: z.string().trim().max(50).default('') }).strict()
export const podLocationSchema = z.object({ lat: latSchema, lng: lngSchema, accuracy: z.number().nonnegative().max(100_000) }).strict()

/**
 * POST /trips/{id}/stops/{stopId}/pod. El POD gana las líneas de la entrega (las mismas de registrar la
 * entrega: `entregada + rechazada = despachada`, con el motivo y la evidencia que pida el catálogo) y
 * crea el remito: no hay otro camino a `FINALIZADO` (A5). `signatureFileId` e `imageFileIds` son
 * archivos subidos (`/uploads`). La parada pasa a `Visitada` cuando todas sus entregas están finalizadas.
 */
export const registerPodRequestSchema = z
  .object({
    deliveryId: idSchema,
    /** `version` de la entrega leída. */
    deliveryVersion: versionSchema,
    receiver: podReceiverSchema,
    signatureFileId: idSchema.optional(),
    imageFileIds: z.array(idSchema).max(10).default([]),
    location: podLocationSchema.optional(),
    notes: z.string().trim().max(500).default(''),
    deviceAt: instantSchema,
    lines: z.array(registerDeliveryLineSchema).min(1).max(200),
    evidenceIds: z.array(idSchema).max(20).default([]),
  })
  .strict()
export type RegisterPodRequest = z.infer<typeof registerPodRequestSchema>

export const podSchema = z
  .object({
    id: idSchema,
    deliveryId: idSchema,
    stopId: idSchema,
    receiverName: z.string(),
    receiverDocument: z.string(),
    signatureFileId: idSchema.nullable(),
    imageFileIds: z.array(idSchema),
    location: podLocationSchema.nullable(),
    notes: z.string(),
    deviceAt: instantSchema,
    serverAt: instantSchema,
    createdBy: idSchema,
    createdByName: z.string(),
  })
  .strict()
export type Pod = z.infer<typeof podSchema>

export const registerPodResponseSchema = z.object({ pod: podSchema, delivery: deliverySchema, trip: tripSchema }).strict()
export type RegisterPodResponse = z.infer<typeof registerPodResponseSchema>

// ---------------------------------------------------------------------------------------------
// "Entrega no realizada": la parada no se pudo visitar (ADR-013 del frontend)
// ---------------------------------------------------------------------------------------------

/**
 * POST /trips/{id}/stops/{stopId}/not-visited: todo o nada. Con el viaje `Despachado` (las entregas
 * todavía no salieron) cada entrega se reprograma a `newDate` y sale del viaje. Con el viaje `EnTransito`
 * la mercadería está en el camión: cada entrega se cierra con un remito de rechazo total con este motivo
 * (tipo `no-entrega`), lo despachado queda en tránsito de retorno hasta confirmar la recepción en el
 * depósito, y el pedido recupera el pendiente para despachar de nuevo (`newDate` queda en el historial).
 * El motivo se elige del catálogo (tipo `no-entrega`); `OTRO` exige texto y los que piden evidencia, `evidenceIds`.
 */
export const markStopNotVisitedRequestSchema = z
  .object({
    version: versionSchema,
    motivoCode: z.string().trim().min(1).max(50),
    motivoText: z.string().trim().max(300).default(''),
    newDate: dateSchema,
    evidenceIds: z.array(idSchema).max(20).default([]),
  })
  .strict()
export type MarkStopNotVisitedRequest = z.infer<typeof markStopNotVisitedRequestSchema>

export const notVisitedOutcomeSchema = z.object({ deliveryId: idSchema, outcome: z.enum(['reprogrammed', 'closed-with-return']) }).strict()
export const markStopNotVisitedResponseSchema = z.object({ trip: tripSchema, outcomes: z.array(notVisitedOutcomeSchema) }).strict()
export type MarkStopNotVisitedResponse = z.infer<typeof markStopNotVisitedResponseSchema>

export const tripErrorCodes = {
  'invalid-vehicle': 422,
  'invalid-driver': 422,
  'invalid-transition': 422,
  /** El nuevo orden no tiene exactamente las paradas del viaje. */
  'stops-mismatch': 422,
  /** La selección supera `MAX_ASSIGNMENT_ROWS`: no se asigna nada. */
  'exceeds-limit': 422,
  'exceeds-capacity': 422,
  'override-reason-required': 422,
  /** La entrega no se puede asignar: no está `CREADO`, es de otra sucursal o no existe. */
  'invalid-delivery': 422,
  /** El viaje no admite el cambio en su estado actual. */
  'trip-not-editable': 422,
  /** Se rinde un viaje con paradas todavía `Pendiente`. */
  'stops-pending': 422,
  'trip-not-in-progress': 422,
  'stop-not-pending': 422,
  'stop-without-deliveries': 422,
  /** Alguna entrega de la parada ya está finalizada o cancelada. */
  'delivery-already-closed': 422,
  /** La entrega no es de esa parada. */
  'delivery-not-in-stop': 422,
  'pod-already-registered': 422,
  'invalid-file': 422,
  'invalid-motivo': 422,
  'evidence-required': 422,
  'over-delivery': 422,
  'invalid-line': 422,
  'insufficient-stock': 422,
  'negative-stock': 422,
} as const
export type TripErrorCode = keyof typeof tripErrorCodes

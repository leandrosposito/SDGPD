import { z } from 'zod'
import { idSchema, versionSchema } from './id.ts'
import { offsetPageSchema } from './pagination.ts'
import { offsetListQuerySchema } from './query.ts'
import { SEARCH_MAX_LENGTH } from './suppliers.ts'
import { dateSchema, instantSchema } from './time.ts'

/**
 * Entregas, despacho, remitos y devoluciones (BE-6; ADR-BE-005, 008, 009). Una entrega nace `CREADO` con
 * sus líneas (`orderLineId` + cantidad despachada, fijadas al crear: ADR-BE-008). Despachar (`EN_TRANSITO`)
 * baja el físico; el ÚNICO camino a `FINALIZADO` es registrar la entrega, que crea el remito. Viajes y
 * paradas son de BE-7: hoy una entrega no tiene viaje. `REPROGRAMADO` existe en el vocabulario pero nunca
 * es un estado de descanso (ADR-002): reprogramar deja la entrega en `CREADO`.
 */

export const MAX_DELIVERY_LINES = 200

export const DELIVERY_STATUSES = ['CREADO', 'EN_TRANSITO', 'FINALIZADO', 'REPROGRAMADO', 'CANCELADO'] as const
export const deliveryStatusSchema = z.enum(DELIVERY_STATUSES)
export type DeliveryStatus = z.infer<typeof deliveryStatusSchema>

export const DELIVERY_PRIORITIES = ['high', 'medium', 'low'] as const
export const deliveryPrioritySchema = z.enum(DELIVERY_PRIORITIES)
export type DeliveryPriority = z.infer<typeof deliveryPrioritySchema>

const quantitySchema = z.int().min(0).max(1_000_000)

// ---------------------------------------------------------------------------------------------
// Alta
// ---------------------------------------------------------------------------------------------

export const createDeliveryLineSchema = z.object({ orderLineId: idSchema, quantity: z.int().min(1).max(1_000_000) }).strict()

/**
 * POST /deliveries: crea la entrega con lo que se carga al camión. `branchId` es la sucursal desde la que
 * sale la mercadería (puede ser distinta de la de origen del pedido: la reserva se traslada, ADR-BE-009).
 * `lines` omitido = todo el pendiente de despachar del pedido.
 */
export const createDeliveryRequestSchema = z
  .object({
    orderId: idSchema,
    branchId: idSchema,
    date: dateSchema,
    estimatedWindow: z.string().trim().max(50).default(''),
    priority: deliveryPrioritySchema.default('medium'),
    lines: z.array(createDeliveryLineSchema).min(1).max(MAX_DELIVERY_LINES).optional(),
  })
  .strict()
  .refine(d => d.lines === undefined || new Set(d.lines.map(l => l.orderLineId)).size === d.lines.length, {
    message: 'una línea del pedido no se repite',
    path: ['lines'],
  })
export type CreateDeliveryRequest = z.infer<typeof createDeliveryRequestSchema>

// ---------------------------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------------------------

export const deliveryLineSchema = z
  .object({
    id: idSchema,
    orderLineId: idSchema,
    productId: idSchema,
    sku: z.string(),
    name: z.string(),
    dispatchedQuantity: z.int().positive(),
  })
  .strict()
export type DeliveryLine = z.infer<typeof deliveryLineSchema>

/** Un evento del historial (append-only). Los de reprogramación llevan `previousDate`, `newDate` y `motivoCode`. */
export const deliveryHistoryEventSchema = z
  .object({
    id: idSchema,
    from: deliveryStatusSchema.nullable(),
    to: deliveryStatusSchema,
    at: instantSchema,
    userId: idSchema,
    userName: z.string(),
    motivoCode: z.string().nullable(),
    motivoText: z.string(),
    previousDate: dateSchema.nullable(),
    newDate: dateSchema.nullable(),
  })
  .strict()
export type DeliveryHistoryEvent = z.infer<typeof deliveryHistoryEventSchema>

/**
 * Una transición posible desde el estado actual, calculada en el servidor (ADR-010 §3): el cliente la lee,
 * nunca la deduce. `reasonCode` (kebab-case, no texto de display; ADR-BE-004 objeción 2) explica por qué
 * no está permitida.
 */
export const allowedTransitionSchema = z
  .object({ transition: deliveryStatusSchema, allowed: z.boolean(), reasonCode: z.string().nullable() })
  .strict()
export type AllowedTransition = z.infer<typeof allowedTransitionSchema>

const deliveryFields = {
  id: idSchema,
  orderId: idSchema,
  orderNumber: z.string(),
  branchId: idSchema,
  /** Snapshot del pedido (cliente, dirección y zona de entrega). */
  clientName: z.string(),
  address: z.string(),
  zone: z.string(),
  date: dateSchema,
  estimatedWindow: z.string(),
  priority: deliveryPrioritySchema,
  status: deliveryStatusSchema,
  allowedTransitions: z.array(allowedTransitionSchema),
  /** Id del remito, una vez finalizada (BE-6). */
  deliveryNoteId: idSchema.nullable(),
  /** Viaje y parada a los que está asignada (BE-7), o `null` si no tiene. */
  tripId: idSchema.nullable(),
  stopId: idSchema.nullable(),
  version: versionSchema,
  createdAt: instantSchema,
}

export const deliverySummarySchema = z.object({ ...deliveryFields, lineCount: z.int().positive() }).strict()
export type DeliverySummary = z.infer<typeof deliverySummarySchema>

export const deliverySchema = z
  .object({ ...deliveryFields, lines: z.array(deliveryLineSchema), history: z.array(deliveryHistoryEventSchema) })
  .strict()
export type Delivery = z.infer<typeof deliverySchema>

export const deliveryListQuerySchema = offsetListQuerySchema({
  sortFields: ['date', 'createdAt', 'clientName'],
  defaultSort: 'date',
  defaultDirection: 'desc',
  filters: {
    orderId: idSchema,
    branchId: idSchema,
    status: deliveryStatusSchema,
    from: dateSchema,
    to: dateSchema,
    /** Texto en número de pedido o nombre del cliente. */
    search: z.string().trim().min(1).max(SEARCH_MAX_LENGTH),
  },
})
export type DeliveryListQuery = z.infer<typeof deliveryListQuerySchema>

/**
 * Contadores por estado de la pantalla de Logística: lo que el servidor ve de TODAS las páginas. Respetan
 * `orderId`, `branchId`, `from`, `to` y `search`, pero NO `status` (los contadores no cambian al filtrar por
 * estado). `REPROGRAMADO` es transitorio y nunca queda en reposo, así que no tiene contador.
 */
export const deliveryAggregatesSchema = z
  .object({
    totalCount: z.int().nonnegative(),
    createdCount: z.int().nonnegative(),
    inTransitCount: z.int().nonnegative(),
    finalizedCount: z.int().nonnegative(),
    cancelledCount: z.int().nonnegative(),
  })
  .strict()
export type DeliveryAggregates = z.infer<typeof deliveryAggregatesSchema>

export const deliveryPageSchema = offsetPageSchema(deliverySummarySchema, deliveryAggregatesSchema)
export type DeliveryPage = z.infer<typeof deliveryPageSchema>

// ---------------------------------------------------------------------------------------------
// Comandos sobre una entrega (todos llevan la `version` leída)
// ---------------------------------------------------------------------------------------------

/** POST /deliveries/{id}/dispatch y /cancel llevan solo `{ version }` (`versionRequestSchema` de vehicles.ts). */

/** POST /deliveries/{id}/reprogram: otra fecha, con un motivo del catálogo (tipo `reprogramacion`). Solo desde `CREADO`. */
export const reprogramDeliveryRequestSchema = z
  .object({
    version: versionSchema,
    newDate: dateSchema,
    motivoCode: z.string().trim().min(1).max(50),
    /** Texto libre; obligatorio con el motivo `OTRO`. */
    motivoText: z.string().trim().max(300).default(''),
  })
  .strict()
export type ReprogramDeliveryRequest = z.infer<typeof reprogramDeliveryRequestSchema>

// ---------------------------------------------------------------------------------------------
// Remito: registrar la entrega (único camino a FINALIZADO)
// ---------------------------------------------------------------------------------------------

export const registerDeliveryLineSchema = z
  .object({
    orderLineId: idSchema,
    deliveredQuantity: quantitySchema,
    rejectedQuantity: quantitySchema,
    /** Motivo del catálogo (tipo `rechazo`); obligatorio si hay rechazo. */
    motivoCode: z.string().trim().min(1).max(50).optional(),
    /** Texto libre; obligatorio con el motivo `OTRO`. */
    motivoText: z.string().trim().max(300).default(''),
  })
  .strict()

/**
 * POST /deliveries/{id}/register. Una línea por cada línea de la entrega, con `entregada + rechazada =
 * despachada` (exacto, ADR-BE-008). Los motivos con `requiereEvidencia` exigen `evidenceIds` (A6): hasta
 * BE-7 son ids opacos de archivos que todavía no se validan contra el storage.
 */
export const registerDeliveryRequestSchema = z
  .object({
    version: versionSchema,
    lines: z.array(registerDeliveryLineSchema).min(1).max(MAX_DELIVERY_LINES),
    evidenceIds: z.array(idSchema).max(20).default([]),
  })
  .strict()
  .refine(r => new Set(r.lines.map(l => l.orderLineId)).size === r.lines.length, { message: 'una línea no se repite', path: ['lines'] })
export type RegisterDeliveryRequest = z.infer<typeof registerDeliveryRequestSchema>

export const deliveryNoteLineSchema = z
  .object({
    id: idSchema,
    orderLineId: idSchema,
    sku: z.string(),
    name: z.string(),
    offeredQuantity: z.int().nonnegative(),
    deliveredQuantity: z.int().nonnegative(),
    rejectedQuantity: z.int().nonnegative(),
    motivoCode: z.string().nullable(),
    motivoText: z.string(),
    /** Lo rechazado que vuelve (el motivo dispara logística inversa), desde el remito. */
    inReturnTransitQuantity: z.int().nonnegative(),
    /** Lo que falta confirmar en el depósito: `inReturnTransitQuantity` − confirmado. */
    pendingReturnQuantity: z.int().nonnegative(),
  })
  .strict()
export type DeliveryNoteLine = z.infer<typeof deliveryNoteLineSchema>

/** El remito es append-only: una corrección es otro documento. `isTotalRejection` se deriva. */
export const deliveryNoteSchema = z
  .object({
    id: idSchema,
    noteNumber: z.string(),
    deliveryId: idSchema,
    orderId: idSchema,
    orderNumber: z.string(),
    branchId: idSchema,
    createdAt: instantSchema,
    createdBy: idSchema,
    createdByName: z.string(),
    evidenceIds: z.array(idSchema),
    isTotalRejection: z.boolean(),
    lines: z.array(deliveryNoteLineSchema),
  })
  .strict()
export type DeliveryNote = z.infer<typeof deliveryNoteSchema>

export const deliveryNoteListQuerySchema = offsetListQuerySchema({
  sortFields: ['createdAt', 'noteNumber'],
  defaultSort: 'createdAt',
  defaultDirection: 'desc',
  filters: { orderId: idSchema, deliveryId: idSchema, branchId: idSchema },
})
export type DeliveryNoteListQuery = z.infer<typeof deliveryNoteListQuerySchema>

export const deliveryNotePageSchema = offsetPageSchema(deliveryNoteSchema)
export type DeliveryNotePage = z.infer<typeof deliveryNotePageSchema>

// ---------------------------------------------------------------------------------------------
// Devolución: confirmar la recepción en el depósito (ADR-BE-009, sub-decisión 6)
// ---------------------------------------------------------------------------------------------

export const RETURN_DESTINATIONS = ['stock', 'quarantine'] as const
export const returnDestinationSchema = z.enum(RETURN_DESTINATIONS)
export type ReturnDestination = z.infer<typeof returnDestinationSchema>

export const confirmReturnLineSchema = z
  .object({
    noteLineId: idSchema,
    /** Lo que llegó al depósito, y adónde va: stock disponible o cuarentena. */
    receivedQuantity: quantitySchema,
    destination: returnDestinationSchema,
    /** Lo que no volvió (faltante): sale del tránsito de retorno sin ingresar. */
    missingQuantity: quantitySchema.default(0),
  })
  .strict()
  .refine(l => l.receivedQuantity + l.missingQuantity >= 1, { message: 'indicá lo recibido o lo faltante', path: ['receivedQuantity'] })

/** POST /delivery-notes/{id}/confirm-return: cada línea puede confirmarse en partes, hasta agotar su pendiente de retorno. */
export const confirmReturnRequestSchema = z
  .object({
    lines: z.array(confirmReturnLineSchema).min(1).max(MAX_DELIVERY_LINES),
    notes: z.string().trim().max(500).default(''),
  })
  .strict()
  .refine(r => new Set(r.lines.map(l => l.noteLineId)).size === r.lines.length, { message: 'una línea no se repite', path: ['lines'] })
export type ConfirmReturnRequest = z.infer<typeof confirmReturnRequestSchema>

export const deliveryErrorCodes = {
  /** El pedido no existe, o está cancelado. */
  'invalid-order': 422,
  /** Una línea no es del pedido (o de la entrega). */
  'invalid-line': 422,
  /** Se despacha o entrega más de lo pedido o despachado (ADR-BE-008). */
  'over-delivery': 422,
  /** La transición no está permitida desde el estado actual. */
  'invalid-transition': 422,
  /** El motivo no existe, está inactivo o es de otro tipo. */
  'invalid-motivo': 422,
  /** El motivo exige evidencia y no vino ninguna (A6). */
  'evidence-required': 422,
  /** Se confirma más de lo que está en tránsito de retorno. */
  'over-return': 422,
  /** No alcanza el disponible en la sucursal de despacho (código de stock). */
  'insufficient-stock': 422,
  /** Un pedido entregado por completo no admite mutaciones. */
  'order-locked': 422,
} as const
export type DeliveryErrorCode = keyof typeof deliveryErrorCodes

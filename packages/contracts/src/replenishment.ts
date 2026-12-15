import { z } from 'zod'
import { idSchema, versionSchema } from './id.ts'
import { offsetPageSchema } from './pagination.ts'
import { offsetListQuerySchema } from './query.ts'
import { instantSchema } from './time.ts'

/**
 * Solicitudes de reposición (BE-4, ADR-BE-009 sub-decisión 5): reemplazan al `useReplenishmentStore` del
 * navegador (hallazgo A19). De alcance SUCURSAL. Una solicitud nace `requested`; hoy se cancela a mano y
 * `fulfilled` la va a poner la recepción de compra (BE-8).
 */
export const REPLENISHMENT_STATUSES = ['requested', 'cancelled', 'fulfilled'] as const
export const replenishmentStatusSchema = z.enum(REPLENISHMENT_STATUSES)
export type ReplenishmentRequestStatus = z.infer<typeof replenishmentStatusSchema>

export const replenishmentRequestSchema = z
  .object({
    id: idSchema,
    branchId: idSchema,
    productId: idSchema,
    sku: z.string(),
    productName: z.string(),
    status: replenishmentStatusSchema,
    notes: z.string(),
    requestedBy: idSchema,
    requestedByName: z.string(),
    requestedAt: instantSchema,
    closedAt: instantSchema.nullable(),
    version: versionSchema,
  })
  .strict()
export type ReplenishmentRequest = z.infer<typeof replenishmentRequestSchema>

/** POST /replenishment-requests: nace `requested`. Una sola abierta por producto y sucursal. */
export const createReplenishmentRequestSchema = z
  .object({ branchId: idSchema, productId: idSchema, notes: z.string().trim().max(500).default('') })
  .strict()
export type CreateReplenishmentRequest = z.infer<typeof createReplenishmentRequestSchema>

/** GET /replenishment-requests: offset, la más nueva primero; `branchId` obligatorio. */
export const replenishmentListQuerySchema = offsetListQuerySchema({
  sortFields: ['requestedAt'],
  defaultSort: 'requestedAt',
  defaultDirection: 'desc',
  filters: { branchId: idSchema, status: replenishmentStatusSchema, productId: idSchema },
}).required({ branchId: true })
export type ReplenishmentListQuery = z.infer<typeof replenishmentListQuerySchema>

export const replenishmentPageSchema = offsetPageSchema(replenishmentRequestSchema)
export type ReplenishmentPage = z.infer<typeof replenishmentPageSchema>

/** POST /replenishment-requests/{id}/cancel lleva solo `{ version }` (`versionRequestSchema` de vehicles.ts). */

export const replenishmentErrorCodes = {
  /** Ya hay una solicitud abierta (`requested`) de ese producto en esa sucursal. */
  'replenishment-already-requested': 422,
  /** Solo se puede cancelar una solicitud `requested`. */
  'replenishment-not-open': 422,
} as const
export type ReplenishmentErrorCode = keyof typeof replenishmentErrorCodes

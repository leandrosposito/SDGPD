import { z } from 'zod'
import { idSchema, versionSchema } from './id.ts'
import { moneySchema } from './money.ts'
import { cursorPageSchema, offsetPageSchema } from './pagination.ts'
import { cursorListQuerySchema, offsetListQuerySchema } from './query.ts'
import { SEARCH_MAX_LENGTH } from './suppliers.ts'
import { dateSchema, instantSchema } from './time.ts'

/**
 * Stock, kardex y ajustes (BE-4, ADR-BE-009). Todo es de alcance SUCURSAL (ADR-BE-002 §Alcances): el
 * `branchId` viaja en la query o en el body (nunca en el path) y el servidor valida que el usuario lo
 * tenga habilitado. Las cantidades son enteros en la unidad de medida base del producto.
 */

/** Tope de una cantidad en un ajuste (defensa contra desbordes y errores de tipeo). */
export const MAX_STOCK_QUANTITY = 10_000_000
const quantitySchema = z.int().min(0).max(MAX_STOCK_QUANTITY)
/** Booleano de query string (`'true'` / `'false'`), como `soloActivos` de los maestros. */
const boolQuerySchema = z.enum(['true', 'false']).transform(v => v === 'true')

// ---------------------------------------------------------------------------------------------
// Saldos por producto y sucursal
// ---------------------------------------------------------------------------------------------

/**
 * Saldo de un producto en una sucursal (la fila de `TabStockCurrent` / `TabLowStock`).
 * - `physical`: lo que hay en el depósito, sumando todos los lotes (sin cuarentena).
 * - `reserved`: comprometido por pedidos confirmados (lo mueve BE-5; hoy es siempre 0).
 * - `available` = `physical − reserved`.
 * - `inReturnTransit`: rechazado en la entrega y todavía en la calle (BE-6; hoy 0).
 * - `quarantine`: devuelto y apartado, no disponible (BE-6; hoy 0).
 * `balanceVersion` es `null` si el producto nunca tuvo movimientos ni mínimo en esa sucursal (todavía
 * no existe la fila de saldo): es lo que se manda como `version` al fijar el mínimo.
 */
export const stockItemSchema = z
  .object({
    productId: idSchema,
    sku: z.string(),
    barcode: z.string(),
    name: z.string(),
    category: z.string(),
    unitOfMeasure: z.string(),
    /** Costo unitario del producto (para valorizar el stock en la UI). */
    cost: moneySchema,
    productStatus: z.enum(['active', 'inactive']),
    branchId: idSchema,
    physical: z.int().nonnegative(),
    reserved: z.int().nonnegative(),
    available: z.int().nonnegative(),
    inReturnTransit: z.int().nonnegative(),
    quarantine: z.int().nonnegative(),
    /** Stock mínimo de reposición en esta sucursal (0 = sin mínimo). */
    minStock: z.int().nonnegative(),
    /** `minStock > 0` y `available <= minStock`. */
    isLowStock: z.boolean(),
    balanceVersion: versionSchema.nullable(),
    /** Id de la solicitud de reposición abierta (`requested`) de este producto en esta sucursal, si hay. */
    openReplenishmentRequestId: idSchema.nullable(),
  })
  .strict()
export type StockItem = z.infer<typeof stockItemSchema>

/**
 * GET /stock: un renglón por producto de la empresa, con su saldo en `branchId` (cero si nunca tuvo).
 * `search` busca en SKU, nombre y código de barras. `inStockOnly` deja los de `physical > 0`;
 * `lowStockOnly`, los de `isLowStock`.
 */
export const stockListQuerySchema = offsetListQuerySchema({
  sortFields: ['name', 'sku', 'category', 'physical', 'available'],
  defaultSort: 'name',
  filters: {
    branchId: idSchema,
    search: z.string().trim().min(1).max(SEARCH_MAX_LENGTH),
    category: z.string().min(1).max(100),
    productStatus: z.enum(['active', 'inactive']),
    inStockOnly: boolQuerySchema,
    lowStockOnly: boolQuerySchema,
  },
}).required({ branchId: true })
export type StockListQuery = z.infer<typeof stockListQuerySchema>

/**
 * Totales de la sucursal para las tarjetas de `TabStockCurrent` (lo que el servidor ve de TODAS las
 * páginas). Respetan `search`, `category` y `productStatus`, pero NO `inStockOnly` ni `lowStockOnly`: las
 * tarjetas no cambian cuando se filtra por ellas. `value` es físico × costo, uno por moneda.
 */
export const stockAggregatesSchema = z
  .object({
    totalProducts: z.int().nonnegative(),
    /** Productos con `isLowStock`. */
    lowStockCount: z.int().nonnegative(),
    /** Productos con `physical = 0`. */
    outOfStockCount: z.int().nonnegative(),
    valueByCurrency: z.array(moneySchema),
  })
  .strict()
export type StockAggregates = z.infer<typeof stockAggregatesSchema>

export const stockPageSchema = offsetPageSchema(stockItemSchema, stockAggregatesSchema)
export type StockPage = z.infer<typeof stockPageSchema>

/** PUT /stock/min-stock: fija el mínimo de un producto en una sucursal (crea la fila de saldo si no existe). */
export const setMinStockRequestSchema = z
  .object({
    branchId: idSchema,
    productId: idSchema,
    minStock: quantitySchema,
    /** `balanceVersion` del renglón (`null` si todavía no tiene fila de saldo). */
    version: versionSchema.nullable(),
  })
  .strict()
export type SetMinStockRequest = z.infer<typeof setMinStockRequestSchema>

// ---------------------------------------------------------------------------------------------
// Lotes (por sucursal)
// ---------------------------------------------------------------------------------------------

/**
 * Lote de un producto en una sucursal. `lotNumber` vacío y `isUnlabeled: true` es el lote técnico
 * "sin lote" (ADR-BE-009, sub-decisión 2): ahí cae el stock que se ingresa sin número de lote.
 */
export const stockLotSchema = z
  .object({
    id: idSchema,
    branchId: idSchema,
    productId: idSchema,
    lotNumber: z.string(),
    isUnlabeled: z.boolean(),
    expirationDate: dateSchema.nullable(),
    quantity: z.int().nonnegative(),
    createdAt: instantSchema,
  })
  .strict()
export type StockLot = z.infer<typeof stockLotSchema>

/** GET /stock/lots: los lotes de un producto en una sucursal, por vencimiento (FEFO, los sin vencimiento al final). */
export const stockLotListQuerySchema = z
  .object({
    branchId: idSchema,
    productId: idSchema,
    /** Por defecto solo los que tienen cantidad; `true` incluye los vaciados. */
    includeEmpty: boolQuerySchema.default(false),
  })
  .strict()
export type StockLotListQuery = z.infer<typeof stockLotListQuerySchema>

export const stockLotListSchema = z.object({ items: z.array(stockLotSchema) }).strict()
export type StockLotList = z.infer<typeof stockLotListSchema>

// ---------------------------------------------------------------------------------------------
// Kardex (append-only, fuente de verdad; cursor)
// ---------------------------------------------------------------------------------------------

/** Qué tipo de movimiento es. Hoy solo `adjustment` lo escribe un endpoint; el resto lo usan BE-5 a BE-8. */
export const MOVEMENT_KINDS = [
  'adjustment',
  'purchase-receipt',
  'reservation',
  'reservation-release',
  'dispatch',
  'return-transit',
  'return-confirmation',
] as const
export const movementKindSchema = z.enum(MOVEMENT_KINDS)
export type MovementKind = z.infer<typeof movementKindSchema>

/** El documento que originó el movimiento (`id` es `null` si no hay documento persistido). */
export const MOVEMENT_SOURCE_TYPES = ['stock-adjustment', 'order', 'delivery', 'purchase-receipt'] as const
export const movementSourceSchema = z.object({ type: z.enum(MOVEMENT_SOURCE_TYPES), id: idSchema.nullable() }).strict()
export type MovementSource = z.infer<typeof movementSourceSchema>

/**
 * Un renglón del kardex. Los `…Delta` son con signo: `physicalDelta: -3` baja 3 el físico. Un mismo
 * movimiento puede mover más de un saldo (p. ej. despachar baja físico y reservado). `physicalAfter` es
 * el físico total de la sucursal después del movimiento. `sku` y `productName` son los actuales del producto.
 */
export const inventoryMovementSchema = z
  .object({
    id: idSchema,
    occurredAt: instantSchema,
    branchId: idSchema,
    productId: idSchema,
    sku: z.string(),
    productName: z.string(),
    lotId: idSchema.nullable(),
    lotNumber: z.string().nullable(),
    kind: movementKindSchema,
    physicalDelta: z.int(),
    reservedDelta: z.int(),
    returnTransitDelta: z.int(),
    quarantineDelta: z.int(),
    physicalAfter: z.int().nonnegative(),
    source: movementSourceSchema,
    notes: z.string(),
    userId: idSchema,
    userName: z.string(),
  })
  .strict()
export type InventoryMovement = z.infer<typeof inventoryMovementSchema>

/**
 * GET /stock/movements: cursor sobre `(occurredAt, id)`, el más nuevo primero. `branchId` es obligatorio
 * (alcance sucursal); `from` es inclusivo y `to`, exclusivo.
 */
export const movementListQuerySchema = cursorListQuerySchema({
  sortFields: ['occurredAt'],
  defaultSort: 'occurredAt',
  defaultDirection: 'desc',
  filters: {
    branchId: idSchema,
    productId: idSchema,
    /** Texto en SKU o nombre del producto. */
    search: z.string().trim().min(1).max(SEARCH_MAX_LENGTH),
    kind: movementKindSchema,
    from: instantSchema,
    to: instantSchema,
  },
}).required({ branchId: true })
export type MovementListQuery = z.infer<typeof movementListQuerySchema>

export const movementPageSchema = cursorPageSchema(inventoryMovementSchema)
export type MovementPage = z.infer<typeof movementPageSchema>

// ---------------------------------------------------------------------------------------------
// Ajustes de stock (documento con motivo y usuario; ADR-BE-009, decisión 5)
// ---------------------------------------------------------------------------------------------

/** Motivo de un ajuste (catálogo cerrado; el texto de display lo arma la UI). */
export const ADJUSTMENT_REASONS = ['count-correction', 'damage', 'expiry', 'loss', 'theft', 'found', 'other'] as const
export const adjustmentReasonSchema = z.enum(ADJUSTMENT_REASONS)
export type AdjustmentReason = z.infer<typeof adjustmentReasonSchema>

/**
 * `increase` suma `quantity`, `decrease` resta `quantity` y `set` deja el lote en `quantity` (la
 * "Corrección (=)" del modal). `increase` y `decrease` piden `quantity >= 1`; `set` acepta 0.
 */
export const ADJUSTMENT_MODES = ['increase', 'decrease', 'set'] as const
export const adjustmentModeSchema = z.enum(ADJUSTMENT_MODES)
export type AdjustmentMode = z.infer<typeof adjustmentModeSchema>

const lotNumberSchema = z.string().trim().min(1).max(50)

export const adjustmentLineRequestSchema = z
  .object({
    productId: idSchema,
    mode: adjustmentModeSchema,
    quantity: quantitySchema,
    /** Lote existente de esa sucursal. Sin `lotId` ni `lotNumber`, el lote técnico "sin lote". */
    lotId: idSchema.optional(),
    /** Número de lote: se usa el que ya exista con ese número o se crea (solo al sumar). */
    lotNumber: lotNumberSchema.optional(),
    /** Vencimiento del lote nuevo (solo junto con `lotNumber`). */
    expirationDate: dateSchema.optional(),
  })
  .strict()
  .refine(l => l.lotId === undefined || l.lotNumber === undefined, { message: 'indicá lotId o lotNumber, no los dos', path: ['lotNumber'] })
  .refine(l => l.expirationDate === undefined || l.lotNumber !== undefined, { message: 'el vencimiento va junto con lotNumber', path: ['expirationDate'] })
  .refine(l => l.mode === 'set' || l.quantity >= 1, { message: 'la cantidad tiene que ser al menos 1', path: ['quantity'] })
export type AdjustmentLineRequest = z.infer<typeof adjustmentLineRequestSchema>

export const MAX_ADJUSTMENT_LINES = 50

/** POST /stock/adjustments: un documento con 1 a 50 líneas, todas en la misma sucursal. */
export const createStockAdjustmentRequestSchema = z
  .object({
    branchId: idSchema,
    reason: adjustmentReasonSchema,
    notes: z.string().trim().max(500).default(''),
    lines: z.array(adjustmentLineRequestSchema).min(1).max(MAX_ADJUSTMENT_LINES),
  })
  .strict()
export type CreateStockAdjustmentRequest = z.infer<typeof createStockAdjustmentRequestSchema>

export const stockAdjustmentLineSchema = z
  .object({
    id: idSchema,
    productId: idSchema,
    sku: z.string(),
    productName: z.string(),
    lotId: idSchema,
    lotNumber: z.string(),
    mode: adjustmentModeSchema,
    /** La cantidad pedida (según el modo). */
    quantity: z.int().nonnegative(),
    /** Lo que efectivamente cambió el físico (con signo, nunca 0). */
    delta: z.int(),
    quantityBefore: z.int().nonnegative(),
    quantityAfter: z.int().nonnegative(),
  })
  .strict()
export type StockAdjustmentLine = z.infer<typeof stockAdjustmentLineSchema>

/** Ajuste de stock. Es inmutable: no tiene `version` ni se edita (un error se corrige con otro ajuste). */
export const stockAdjustmentSchema = z
  .object({
    id: idSchema,
    branchId: idSchema,
    reason: adjustmentReasonSchema,
    notes: z.string(),
    userId: idSchema,
    userName: z.string(),
    createdAt: instantSchema,
    lines: z.array(stockAdjustmentLineSchema),
  })
  .strict()
export type StockAdjustment = z.infer<typeof stockAdjustmentSchema>

/** GET /stock/adjustments: offset, el más nuevo primero; `branchId` obligatorio. */
export const stockAdjustmentListQuerySchema = offsetListQuerySchema({
  sortFields: ['createdAt'],
  defaultSort: 'createdAt',
  defaultDirection: 'desc',
  filters: { branchId: idSchema, reason: adjustmentReasonSchema, productId: idSchema },
}).required({ branchId: true })
export type StockAdjustmentListQuery = z.infer<typeof stockAdjustmentListQuerySchema>

export const stockAdjustmentPageSchema = offsetPageSchema(stockAdjustmentSchema)
export type StockAdjustmentPage = z.infer<typeof stockAdjustmentPageSchema>

// ---------------------------------------------------------------------------------------------
// Sugerencias de compra (derivadas del stock bajo; sin tabla propia)
// ---------------------------------------------------------------------------------------------

/**
 * Objetivo de reposición: `PURCHASE_TARGET_FACTOR` veces el mínimo. `suggestedQuantity = max(1,
 * factor × minStock − available)` y `estimatedCost = suggestedQuantity × cost`. Regla de BE-4 (sin
 * fuente en los documentos de negocio): se cambia acá, en un solo lugar.
 */
export const PURCHASE_TARGET_FACTOR = 2

export const purchaseSuggestionSchema = z
  .object({
    productId: idSchema,
    sku: z.string(),
    productName: z.string(),
    supplierId: idSchema,
    supplierName: z.string(),
    branchId: idSchema,
    /** Disponible (físico − reservado) hoy. */
    currentStock: z.int().nonnegative(),
    minStock: z.int().positive(),
    suggestedQuantity: z.int().positive(),
    unitCost: moneySchema,
    estimatedCost: moneySchema,
  })
  .strict()
export type PurchaseSuggestion = z.infer<typeof purchaseSuggestionSchema>

/** GET /stock/purchase-suggestions: productos activos con `isLowStock` en la sucursal. */
export const purchaseSuggestionListQuerySchema = offsetListQuerySchema({
  sortFields: ['productName', 'sku', 'suggestedQuantity', 'estimatedCost'],
  defaultSort: 'productName',
  filters: { branchId: idSchema, supplierId: idSchema },
}).required({ branchId: true })
export type PurchaseSuggestionListQuery = z.infer<typeof purchaseSuggestionListQuerySchema>

export const purchaseSuggestionPageSchema = offsetPageSchema(purchaseSuggestionSchema)
export type PurchaseSuggestionPage = z.infer<typeof purchaseSuggestionPageSchema>

export const stockErrorCodes = {
  /** No alcanza el disponible (físico − reservado) para reservar o despachar. Lo usan BE-5 y BE-6. */
  'insufficient-stock': 422,
  /** El movimiento dejaría un saldo negativo (o físico por debajo de lo reservado). */
  'negative-stock': 422,
  /** El `lotId` no es un lote de ese producto en esa sucursal. */
  'invalid-lot': 422,
  /** El `productId` no es un producto de la empresa. */
  'invalid-product': 422,
  /** Una línea de ajuste no cambia nada (el lote ya tiene esa cantidad). */
  'adjustment-no-change': 422,
  /** `decrease` o `set` sobre un lote nuevo (`lotNumber` que no existe): solo se puede sumar. */
  'lot-not-found': 422,
} as const
export type StockErrorCode = keyof typeof stockErrorCodes

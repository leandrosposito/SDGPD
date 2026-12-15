import { z } from 'zod'
import { idSchema, versionSchema } from './id.ts'
import { currencySchema, moneySchema } from './money.ts'
import { offsetPageSchema } from './pagination.ts'
import { offsetListQuerySchema } from './query.ts'
import { SEARCH_MAX_LENGTH } from './suppliers.ts'
import { dateSchema, instantSchema } from './time.ts'

/**
 * Pedidos (BE-5; ADR-BE-006, 007, 009). Se persiste solo el eje comercial; el estado logístico y el
 * financiero son derivados de entregas y facturas (BE-6 y BE-9), así que `status` (el legado) hoy solo
 * puede valer `pending` o `cancelled`. El cliente NUNCA manda precios, subtotales ni totales: manda
 * `productId`, cantidad, descuento por unidad y `priceListId`; el servidor resuelve el precio, calcula
 * todo con `computeOrderLine` y congela el snapshot al confirmar. Los importes son enteros en centavos
 * y la moneda es un campo del pedido (ADR-BE-006, sub-decisión 3).
 */

export const MAX_ORDER_LINES = 200
/** Tope de la cantidad de una línea. */
export const MAX_LINE_QUANTITY = 1_000_000
const MAX_CENTS = Number.MAX_SAFE_INTEGER

// ---------------------------------------------------------------------------------------------
// La cuenta (única; la usan el servidor y la vista previa de la UI)
// ---------------------------------------------------------------------------------------------

export type OrderLineInput = { quantity: number; unitPrice: number; unitDiscount: number; taxRateBp: number }
export type OrderLineAmounts = { gross: number; discount: number; net: number; tax: number; total: number }

function assertSafe(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name} es un entero no negativo`)
}

/**
 * Importes de una línea (ADR-BE-006, sub-decisión 4), con BigInt para no perder precisión:
 * `bruto = cantidad × precio`, `descuento = cantidad × descuentoUnitario`, `neto = bruto − descuento`,
 * `iva = roundHalfUp(neto × taxRateBp / 10000)`, `total = neto + iva`. El descuento no puede superar al precio.
 */
export function computeOrderLine(input: OrderLineInput): OrderLineAmounts {
  assertSafe('quantity', input.quantity)
  assertSafe('unitPrice', input.unitPrice)
  assertSafe('unitDiscount', input.unitDiscount)
  assertSafe('taxRateBp', input.taxRateBp)
  if (input.unitDiscount > input.unitPrice) throw new RangeError('el descuento por unidad no puede superar al precio')
  const quantity = BigInt(input.quantity)
  const gross = quantity * BigInt(input.unitPrice)
  const discount = quantity * BigInt(input.unitDiscount)
  const net = gross - discount
  const tax = (net * BigInt(input.taxRateBp) + 5_000n) / 10_000n
  const total = net + tax
  if (total > BigInt(MAX_CENTS)) throw new RangeError('el importe excede el entero seguro')
  return { gross: Number(gross), discount: Number(discount), net: Number(net), tax: Number(tax), total: Number(total) }
}

export type OrderTotals = { subtotal: number; discount: number; tax: number; total: number }

/** Totales del documento: la suma de cada componente de las líneas (`subtotal` es el bruto, antes del descuento). */
export function computeOrderTotals(lines: readonly OrderLineAmounts[]): OrderTotals {
  let subtotal = 0n
  let discount = 0n
  let tax = 0n
  let total = 0n
  for (const l of lines) {
    subtotal += BigInt(l.gross)
    discount += BigInt(l.discount)
    tax += BigInt(l.tax)
    total += BigInt(l.total)
  }
  if (total > BigInt(MAX_CENTS)) throw new RangeError('el total excede el entero seguro')
  return { subtotal: Number(subtotal), discount: Number(discount), tax: Number(tax), total: Number(total) }
}

// ---------------------------------------------------------------------------------------------
// Alta
// ---------------------------------------------------------------------------------------------

export const ORDER_SOURCES = ['mobile', 'manual'] as const
export const orderSourceSchema = z.enum(ORDER_SOURCES)
export type OrderSource = z.infer<typeof orderSourceSchema>

/** Valores de display del frontend actual; son del catálogo cerrado del pedido (no texto libre). */
export const PAYMENT_METHODS = ['cuenta-corriente', 'efectivo', 'transferencia'] as const
export const paymentMethodSchema = z.enum(PAYMENT_METHODS)
export type PaymentMethod = z.infer<typeof paymentMethodSchema>

export const createOrderLineSchema = z
  .object({
    productId: idSchema,
    quantity: z.int().min(1).max(MAX_LINE_QUANTITY),
    /** Descuento por unidad, en centavos (ADR-BE-006, sub-decisión 2). */
    unitDiscount: z.int().min(0).max(MAX_CENTS).default(0),
  })
  .strict()
export type CreateOrderLine = z.infer<typeof createOrderLineSchema>

/**
 * POST /orders: el alta es la confirmación (ADR-BE-007, sub-decisión 3) y toma el snapshot. `priceListId`
 * es el de la cuenta del cliente si no viene. `deliveryAddress` es el default del cliente si no viene
 * (regla de la sub-decisión 4); si viene, es lo que se persiste. Un producto no se repite entre líneas.
 */
export const createOrderRequestSchema = z
  .object({
    clientId: idSchema,
    /** Sucursal de origen: de ahí sale la reserva de stock (ADR-BE-009). Tiene que estar habilitada para el usuario. */
    branchId: idSchema,
    priceListId: idSchema.optional(),
    paymentMethod: paymentMethodSchema,
    source: orderSourceSchema.default('manual'),
    deliveryAddress: z.string().trim().min(1).max(300).optional(),
    deliveryReferences: z.string().trim().max(300).optional(),
    notes: z.string().trim().max(1000).default(''),
    lines: z.array(createOrderLineSchema).min(1).max(MAX_ORDER_LINES),
  })
  .strict()
  .refine(o => new Set(o.lines.map(l => l.productId)).size === o.lines.length, { message: 'un producto no se repite entre líneas', path: ['lines'] })
export type CreateOrderRequest = z.infer<typeof createOrderRequestSchema>

/** POST /orders/{id}/cancel lleva solo `{ version }` (`versionRequestSchema` de vehicles.ts). */

// ---------------------------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------------------------

export const ORDER_COMMERCIAL_STATUSES = ['draft', 'confirmed', 'cancelled'] as const
export const orderCommercialStatusSchema = z.enum(ORDER_COMMERCIAL_STATUSES)
export type OrderCommercialStatus = z.infer<typeof orderCommercialStatusSchema>

/** El `status` legado, derivado (ADR-BE-007, sub-decisión 1). Hasta BE-6 solo hay `pending` y `cancelled`. */
export const ORDER_LEGACY_STATUSES = ['pending', 'preparing', 'dispatched', 'delivered', 'invoiced', 'cancelled'] as const
export const orderLegacyStatusSchema = z.enum(ORDER_LEGACY_STATUSES)
export type OrderLegacyStatus = z.infer<typeof orderLegacyStatusSchema>

export const orderLineSchema = z
  .object({
    id: idSchema,
    productId: idSchema,
    /** Snapshot: el SKU y el nombre del producto al confirmar (el SKU es editable). */
    sku: z.string(),
    name: z.string(),
    quantity: z.int().positive(),
    /** Precio unitario resuelto por el servidor con la lista de precios (congelado). */
    unitPrice: z.int().nonnegative(),
    unitDiscount: z.int().nonnegative(),
    taxRateBp: z.int().nonnegative(),
    gross: z.int().nonnegative(),
    discount: z.int().nonnegative(),
    net: z.int().nonnegative(),
    tax: z.int().nonnegative(),
    total: z.int().nonnegative(),
    /** Entregada en remitos (BE-6). */
    deliveredQuantity: z.int().nonnegative(),
    /** Pendiente de despachar = pedida − entregada − en entregas abiertas (ADR-BE-008). */
    pendingToDispatch: z.int().nonnegative(),
    /** Pendiente de entregar = pedida − entregada (lo rechazado vuelve a quedar pendiente). */
    pendingToDeliver: z.int().nonnegative(),
  })
  .strict()
export type OrderLine = z.infer<typeof orderLineSchema>

export const orderHistoryEventSchema = z
  .object({
    id: idSchema,
    date: instantSchema,
    status: orderLegacyStatusSchema,
    description: z.string(),
    userId: idSchema,
    userName: z.string(),
  })
  .strict()
export type OrderHistoryEvent = z.infer<typeof orderHistoryEventSchema>

const orderFields = {
  id: idSchema,
  orderNumber: z.string(),
  createdAt: instantSchema,
  /** Fecha del pedido en la zona de la empresa, para mostrar. */
  date: dateSchema,
  branchId: idSchema,
  clientId: idSchema,
  /** Snapshot del cliente al confirmar. */
  clientName: z.string(),
  clientCuit: z.string(),
  clientIvaCondition: z.string(),
  clientZone: z.string(),
  sellerName: z.string(),
  /** Dirección de entrega congelada (default: la del cliente, sub-decisión 4). */
  deliveryAddress: z.string(),
  deliveryReferences: z.string(),
  priceListId: idSchema,
  priceListName: z.string(),
  paymentMethod: paymentMethodSchema,
  source: orderSourceSchema,
  currency: currencySchema,
  /** Bruto (antes del descuento). */
  subtotal: z.int().nonnegative(),
  discount: z.int().nonnegative(),
  tax: z.int().nonnegative(),
  total: z.int().nonnegative(),
  notes: z.string(),
  commercialStatus: orderCommercialStatusSchema,
  status: orderLegacyStatusSchema,
  version: versionSchema,
}

export const orderSummarySchema = z.object({ ...orderFields, lineCount: z.int().positive() }).strict()
export type OrderSummary = z.infer<typeof orderSummarySchema>

export const orderSchema = z
  .object({ ...orderFields, lines: z.array(orderLineSchema), history: z.array(orderHistoryEventSchema) })
  .strict()
export type Order = z.infer<typeof orderSchema>

/** GET /orders: a nivel empresa; `branchId` es un filtro opcional (la sucursal de origen). */
export const orderListQuerySchema = offsetListQuerySchema({
  sortFields: ['createdAt', 'orderNumber', 'total', 'clientName'],
  defaultSort: 'createdAt',
  defaultDirection: 'desc',
  filters: {
    branchId: idSchema,
    clientId: idSchema,
    commercialStatus: orderCommercialStatusSchema,
    /** Texto en número de pedido o nombre del cliente. */
    search: z.string().trim().min(1).max(SEARCH_MAX_LENGTH),
    from: dateSchema,
    to: dateSchema,
  },
})
export type OrderListQuery = z.infer<typeof orderListQuerySchema>

/**
 * Tarjetas de la pantalla de Pedidos: lo que el servidor ve de TODAS las páginas. Respetan `branchId`,
 * `clientId` y `search`, pero no el estado ni las fechas (las tarjetas no cambian al filtrar por ellos).
 * "Hoy" es el día de la empresa (su zona horaria); los pedidos cancelados no cuentan. `pending`,
 * `preparing` y `dispatched` son los `status` derivados del pedido (ADR-BE-007, sub-decisión 1).
 * `todayRevenueByCurrency` suma el total de los pedidos de hoy, uno por moneda.
 */
export const orderAggregatesSchema = z
  .object({
    todayCount: z.int().nonnegative(),
    pendingCount: z.int().nonnegative(),
    preparingCount: z.int().nonnegative(),
    dispatchedCount: z.int().nonnegative(),
    todayRevenueByCurrency: z.array(moneySchema),
  })
  .strict()
export type OrderAggregates = z.infer<typeof orderAggregatesSchema>

export const orderPageSchema = offsetPageSchema(orderSummarySchema, orderAggregatesSchema)
export type OrderPage = z.infer<typeof orderPageSchema>

export const orderErrorCodes = {
  'invalid-client': 422,
  'inactive-client': 422,
  'invalid-price-list': 422,
  'invalid-product': 422,
  'inactive-product': 422,
  /** Los productos del pedido no comparten moneda. */
  'currency-mismatch': 422,
  /** El descuento por unidad supera al precio resuelto. */
  'invalid-discount': 422,
  'order-already-cancelled': 422,
  /** Un pedido entregado por completo no admite mutaciones (BE-6). */
  'order-locked': 422,
  /** No alcanza el disponible en la sucursal de origen (código de stock, ADR-BE-009). */
  'insufficient-stock': 422,
} as const
export type OrderErrorCode = keyof typeof orderErrorCodes

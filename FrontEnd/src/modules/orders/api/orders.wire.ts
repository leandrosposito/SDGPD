import type {
  CreateOrderRequest,
  OrderAggregates as OrderAggregatesWire,
  Order as OrderWire,
  OrderCommercialStatus as CommercialWire,
  OrderSummary as OrderSummaryWire,
  PaymentMethod as PaymentMethodWire,
} from '@sdgpd/contracts'
import type {
  Order,
  OrderComercialStatus,
  OrderHistoryEvent,
  OrderItem,
  PaymentMethod,
} from '@/shared/types/order.types'
import { asClientId, asOrderId, asOrderLineId } from '@/shared/types/ids.types'
import type { OrderFormInput } from './mapper'
import type { OrdersAggregates } from './orders.types'
import { moneyFromWire } from '@/shared/utils/money'

// ============================================================
// orders.wire — BE-5 (PLAN_CONEXION_BE-4.md). Traduce el wire de `@sdgpd/contracts` (orders.ts) al
// dominio del frontend y arma el cuerpo de POST /orders. PURO (sin httpClient ni import.meta.env)
// para ejercitarlo con `node` (scripts/smoke/be-4.smoke.mjs).
//
// Los importes del dominio de pedidos siguen siendo `number` en pesos (PENDIENTES #21): el wire
// trae centavos enteros y se divide por 100 solo aca. La moneda del pedido no tiene lugar en el
// dominio todavia: la pantalla muestra todo como pesos.
// ============================================================

const PAYMENT_TO_WIRE: Record<PaymentMethod, PaymentMethodWire> = {
  'Cuenta Corriente': 'cuenta-corriente',
  Efectivo: 'efectivo',
  Transferencia: 'transferencia',
}

const PAYMENT_FROM_WIRE: Record<PaymentMethodWire, PaymentMethod> = {
  'cuenta-corriente': 'Cuenta Corriente',
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
}

const COMMERCIAL_FROM_WIRE: Record<CommercialWire, OrderComercialStatus> = {
  draft: 'Borrador',
  confirmed: 'Confirmado',
  cancelled: 'Cancelado',
}

function pesos(cents: number): number {
  return cents / 100
}

function orderFieldsFromWire(w: OrderSummaryWire | OrderWire) {
  return {
    id: asOrderId(w.id),
    orderNumber: w.orderNumber,
    date: w.createdAt,
    clientId: asClientId(w.clientId),
    clientName: w.clientName,
    clientAddress: w.deliveryAddress,
    clientZone: w.clientZone,
    sellerName: w.sellerName,
    status: w.status,
    comercial: COMMERCIAL_FROM_WIRE[w.commercialStatus],
    source: w.source,
    paymentMethod: PAYMENT_FROM_WIRE[w.paymentMethod],
    subtotal: pesos(w.subtotal),
    discount: pesos(w.discount),
    tax: pesos(w.tax),
    totalAmount: pesos(w.total),
    notes: w.notes,
  }
}

// Una fila del listado: el wire resumido no trae lineas ni historial.
export function orderSummaryFromWire(w: OrderSummaryWire): Order {
  return { ...orderFieldsFromWire(w), items: [], history: [] }
}

export function orderFromWire(w: OrderWire): Order {
  const items: OrderItem[] = w.lines.map(line => ({
    id: asOrderLineId(line.id),
    sku: line.sku,
    name: line.name,
    quantity: line.quantity,
    unitPrice: pesos(line.unitPrice),
    // Neto de la linea (despues del descuento, antes del IVA): lo que antes era precio x cantidad.
    subtotal: pesos(line.net),
    cantidadEntregada: line.deliveredQuantity,
    pendingToDispatch: line.pendingToDispatch,
    pendingToDeliver: line.pendingToDeliver,
  }))
  const history: OrderHistoryEvent[] = w.history.map(event => ({
    id: event.id,
    date: event.date,
    status: event.status,
    description: event.description,
  }))
  return { ...orderFieldsFromWire(w), items, history }
}

// Datos que el formulario agrega para el alta por http. El mock no los usa.
export interface HttpOrderExtras {
  branchId: string
  priceListId?: string
  deliveryAddress?: string
  deliveryReferences?: string
  // productId y descuento por unidad (centavos) de cada linea, en el orden de `input.items`.
  lines: Array<{ productId: string; unitDiscount: number }>
}

// Cuerpo de POST /orders. NUNCA lleva precios, subtotales ni totales: el servidor los resuelve con
// la lista de precios y calcula con computeOrderLine (BE-5).
export function buildCreateOrderRequest(
  input: OrderFormInput,
  extras: HttpOrderExtras
): CreateOrderRequest {
  const request: CreateOrderRequest = {
    clientId: input.clientId,
    branchId: extras.branchId,
    paymentMethod: PAYMENT_TO_WIRE[input.paymentMethod],
    source: 'manual',
    notes: input.notes.trim(),
    lines: input.items.map((item, index) => ({
      productId: extras.lines[index]?.productId ?? '',
      quantity: item.quantity,
      unitDiscount: extras.lines[index]?.unitDiscount ?? 0,
    })),
  }
  if (extras.priceListId) request.priceListId = extras.priceListId
  const address = extras.deliveryAddress?.trim()
  if (address) request.deliveryAddress = address
  const references = extras.deliveryReferences?.trim()
  if (references) request.deliveryReferences = references
  return request
}

// Comercial del frontend -> filtro del contrato. Con BE-5 solo existen pedidos `confirmed` y
// `cancelled` (los demas estados legados los deriva BE-6): `pending` es `confirmed`; los estados
// que todavia no pueden ocurrir no matchean nada.
export function commercialStatusForLegacyFilter(status: Order['status'] | undefined): {
  commercialStatus?: CommercialWire
  matchesNothing: boolean
} {
  if (status === undefined) return { matchesNothing: false }
  if (status === 'cancelled') return { commercialStatus: 'cancelled', matchesNothing: false }
  if (status === 'pending') return { commercialStatus: 'confirmed', matchesNothing: false }
  return { matchesNothing: true }
}

// Tarjetas de Pedidos (C6): el servidor las calcula sobre todas las paginas y respeta branchId,
// clientId y search, pero NO el estado ni las fechas. "Hoy" es el dia de la empresa.
export function orderAggregatesFromWire(w: OrderAggregatesWire): OrdersAggregates {
  return {
    todayCount: w.todayCount,
    pendingCount: w.pendingCount,
    preparingCount: w.preparingCount,
    dispatchedCount: w.dispatchedCount,
    todayBilling: 0,
    todayBillingByCurrency: w.todayRevenueByCurrency.map(moneyFromWire),
  }
}

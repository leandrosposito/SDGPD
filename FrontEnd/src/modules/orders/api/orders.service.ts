import type { Order, OrderStatus } from '@/shared/types/order.types'
import type { OrderId } from '@/shared/types/ids.types'
import { asOrderId } from '@/shared/types/ids.types'
import type { PageQuery, PageResult, ExportResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import { ORDERS_MOCK_DATA } from '@/data/mock/orders.data'
import { httpClient, isHttpService } from '@/shared/api/httpClient'
import { MAX_PAGE_SIZE, orderPageSchema, orderSchema } from '@sdgpd/contracts'
import {
  buildCreateOrderRequest,
  commercialStatusForLegacyFilter,
  orderAggregatesFromWire,
  orderFromWire,
  orderSummaryFromWire,
  type HttpOrderExtras,
} from './orders.wire'
import { ApiError } from '@/shared/api/ApiError'
import type { OrderDTO, OrdersPageDTO, OrdersAggregatesDTO, CreateOrderResponseDTO } from './dto'
import { orderFromDTO, orderToDTO, orderFormInputToDTO, type OrderFormInput } from './mapper'
import type { OrderProjectionForAggregation } from '@/modules/dashboard/api/dashboardAggregates'
import { getActiveDeliveriesForOrder } from '@/modules/logistics/services/deliveries.service'
import { getProductStatusBySkus } from '@/shared/api/products/products.service'
import { getClientById } from '@/modules/clients/api/clients.service'
import { getCreateOrderBlockReason, type CreateOrderReason } from '@/shared/utils/orderEligibility'
import { maxOrderNumberSuffix, formatOrderNumber } from '@/shared/utils/orderNumber'
import type {
  OrdersQueryFilters,
  OrdersSortField,
  OrdersAggregates,
  CreateOrderResult,
  OrderStatusTransitionResult,
  OrderLineDeliveryDelta,
} from './orders.types'
export type {
  OrdersQueryFilters,
  OrdersSortField,
  OrdersAggregates,
  CreateOrderResult,
  OrderStatusTransitionReason,
  OrderStatusTransitionResult,
  OrderLineDeliveryDelta,
} from './orders.types'

export type { OrderFormInput }
export type { HttpOrderExtras }

// ============================================================
// orders.service — Único punto del proyecto que habla con httpClient
// para Pedidos (Tanda 3a de escalabilidad). Todo lo que sale de acá ya
// está en forma de dominio (Order) — OrderDTO/OrdersPageDTO nunca
// cruzan este archivo hacia afuera. Segunda plantilla del proyecto
// (la primera fue suppliers, Tanda 1) — a diferencia de esa, orders NO
// tenía ningún service previo (leía data/mock/orders.data.ts directo
// desde useState en OrdersPage.tsx), así que esta migración resuelve
// además el ítem 8 de PENDIENTES.md: las mutaciones ahora sobreviven
// al desmontaje del componente porque viven en este store de módulo,
// no en el estado de React.
//
// Sin branchId (confirmado explícitamente con el usuario antes de
// implementar, no asumido — ver docs/DECISIONES_TECNICAS.md): un
// pedido es de la empresa, no de una sucursal. `Order` no tiene ningún
// campo de sucursal hoy; `activeBranchId` solo se usa en
// OrderProductsSection.tsx para consultar stock disponible al armar
// el pedido, nunca se persiste en el pedido en sí.
// ============================================================

// ------------------------------------------------------------
// "Servidor" mock — espacio DTO, sembrado una sola vez desde
// data/mock/orders.data.ts (dominio) vía orderToDTO. Reasignado
// (nunca mutado in-place) en cada escritura, mismo patrón que el
// resto de services/*.ts.
// ------------------------------------------------------------
let ordersDTOStore: OrderDTO[] = ORDERS_MOCK_DATA.map(orderToDTO)

// Fecha "hoy" simulada (preexistente en OrderKpis.tsx antes de esta
// tanda, movida acá tal cual — no se corrige en esta migración,
// que es sobre paginación/cache, no sobre esta lógica de negocio):
// en un sistema real se usaría la fecha actual real.
const FAKE_TODAY = '2026-06-13'

function matchesFilters(dto: OrderDTO, filters: OrdersQueryFilters): boolean {
  const search = filters.search?.trim().toLowerCase()
  const matchesSearch = !search || dto.cliente.nombre.toLowerCase().includes(search)
  const matchesSeller = !filters.seller || dto.vendedor === filters.seller
  const matchesPayment = !filters.paymentMethod || dto.forma_pago === filters.paymentMethod
  const day = dto.fecha.slice(0, 10)
  const matchesDateFrom = !filters.dateFrom || day >= filters.dateFrom
  const matchesDateTo = !filters.dateTo || day <= filters.dateTo
  return matchesSearch && matchesSeller && matchesPayment && matchesDateFrom && matchesDateTo
}

function compareOrders(a: OrderDTO, b: OrderDTO, field: OrdersSortField): number {
  switch (field) {
    case 'totalAmount':
      return a.importes.total - b.importes.total
    case 'clientName':
      return a.cliente.nombre.localeCompare(b.cliente.nombre)
    case 'date':
    default:
      return a.fecha.localeCompare(b.fecha)
  }
}

// Compartida entre el resolver paginado y el cómputo de agregados (no
// se duplica filtro+orden) — igual criterio que filterAndSortSuppliers.
function filterAndSortOrders(
  filters: OrdersQueryFilters,
  sort: { field: OrdersSortField; direction: 'asc' | 'desc' } | undefined
): OrderDTO[] {
  const inScope = ordersDTOStore.filter(dto => matchesFilters(dto, filters))
  const sortField = sort?.field ?? 'date'
  const direction = sort?.direction ?? 'desc' // pedidos mas recientes primero, mismo orden que el mock
  return [...inScope].sort((a, b) => {
    const cmp = compareOrders(a, b, sortField)
    const primary = direction === 'asc' ? cmp : -cmp
    // Desempate estable por id: evita que el mismo pedido aparezca en
    // dos paginas o en ninguna si el campo de orden empata.
    return primary !== 0 ? primary : a.id.localeCompare(b.id)
  })
}

// Devuelve forma DTO (snake_case) a proposito: este helper opera del
// lado "servidor" del mock (sobre OrderDTO[]) — el mapeo a la forma de
// dominio (OrdersAggregates) pasa por getOrdersPage, igual que el
// resto de la respuesta paginada.
function computeAggregates(inScope: OrderDTO[]): OrdersAggregatesDTO {
  const todayScope = inScope.filter(dto => dto.fecha.startsWith(FAKE_TODAY))
  return {
    pedidos_hoy: todayScope.length,
    pendientes: inScope.filter(dto => dto.estado === 'pending').length,
    preparando: inScope.filter(dto => dto.estado === 'preparing').length,
    despachados: inScope.filter(dto => dto.estado === 'dispatched').length,
    facturacion_hoy: todayScope
      .filter(dto => dto.estado !== 'cancelled')
      .reduce((sum, dto) => sum + dto.importes.total, 0),
  }
}

function resolveMockOrdersPage(
  query: PageQuery<OrdersQueryFilters, OrdersSortField>
): OrdersPageDTO {
  // Agregados sobre el scope SIN el filtro de estado (ver comentario
  // de OrdersAggregates) — se calcula antes de aplicar ese filtro.
  const inScopeWithoutStatus = ordersDTOStore.filter(dto =>
    matchesFilters(dto, { ...query.filters, status: undefined })
  )
  const aggregates = computeAggregates(inScopeWithoutStatus)

  const sorted = filterAndSortOrders(query.filters, query.sort).filter(
    dto => !query.filters.status || dto.estado === query.filters.status
  )

  const total = sorted.length
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize))
  const safePage = Math.min(Math.max(1, query.page), totalPages)
  const start = (safePage - 1) * query.pageSize

  return {
    data: sorted.slice(start, start + query.pageSize),
    meta: { total, page: safePage, page_size: query.pageSize, aggregates },
  }
}

// ------------------------------------------------------------
// BE-5: pedidos por http (GET/POST /orders). Con 'orders' por http el servidor persiste solo el eje
// comercial: el alta ES la confirmacion (reserva stock en la sucursal de origen), la cancelacion
// libera la reserva y el `status` legado es derivado (hoy solo `pending` o `cancelled`; el resto lo
// derivan las entregas, BE-6). Sin verificar contra un backend real (sdgpd sin migrar).
// Lo que el contrato todavia no cubre y queda sin efecto por http: el filtro por vendedor y por
// forma de pago, y los agregados de las tarjetas (PLAN_CONEXION_BE-4.md, pedido C6).
// ------------------------------------------------------------
const NO_MOCK = (): never => {
  throw new Error('orders: el mock no aplica con el service por http.')
}

const ORDER_WIRE_SORT: Record<OrdersSortField, 'createdAt' | 'total' | 'clientName'> = {
  date: 'createdAt',
  totalAmount: 'total',
  clientName: 'clientName',
}

// Un pedido completo del servidor (con `version`), o undefined si no existe.
async function readOrderWire(orderId: string, signal?: AbortSignal) {
  try {
    const raw = await httpClient.request<unknown>({
      method: 'GET',
      path: `orders/${encodeURIComponent(orderId)}`,
      service: 'orders',
      signal,
      mock: NO_MOCK,
    })
    return orderSchema.parse(raw)
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400))
      return undefined
    throw error
  }
}

async function fetchOrdersWirePage(
  filters: OrdersQueryFilters,
  page: number,
  pageSize: number,
  sort: { field: OrdersSortField; direction: 'asc' | 'desc' } | undefined,
  signal?: AbortSignal
) {
  const statusFilter = commercialStatusForLegacyFilter(filters.status)
  if (statusFilter.matchesNothing) {
    return { items: [], total: 0, page: 1, pageSize }
  }
  const raw = await httpClient.request<unknown>({
    method: 'GET',
    path: 'orders',
    service: 'orders',
    params: {
      page,
      pageSize,
      sortField: sort ? ORDER_WIRE_SORT[sort.field] : undefined,
      sortDirection: sort ? sort.direction : undefined,
      search: filters.search?.trim() || undefined,
      commercialStatus: statusFilter.commercialStatus,
      from: filters.dateFrom,
      to: filters.dateTo,
    },
    signal,
    mock: NO_MOCK,
  })
  return orderPageSchema.parse(raw)
}

// fetchPage de usePagedQuery — firma exacta (query, signal?), nombre
// estable (usePagedQuery usa `.name` para identificar la query en el
// cache de TanStack Query desde Tanda 2, ver GUIA_MIGRACION_MODULO.md).
export async function getOrdersPage(
  query: PageQuery<OrdersQueryFilters, OrdersSortField>,
  signal?: AbortSignal
): Promise<PageResult<Order, OrdersAggregates>> {
  if (isHttpService('orders')) {
    const result = await fetchOrdersWirePage(
      query.filters,
      query.page,
      query.pageSize,
      query.sort,
      signal
    )
    return {
      items: result.items.map(orderSummaryFromWire),
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      aggregates: result.aggregates ? orderAggregatesFromWire(result.aggregates) : undefined,
    }
  }
  const pageDTO = await httpClient.request<OrdersPageDTO>({
    method: 'GET',
    path: '/orders',
    params: {
      empresaId: query.filters.empresaId,
      search: query.filters.search,
      status: query.filters.status,
      seller: query.filters.seller,
      paymentMethod: query.filters.paymentMethod,
      dateFrom: query.filters.dateFrom,
      dateTo: query.filters.dateTo,
      page: query.page,
      pageSize: query.pageSize,
      sortField: query.sort?.field,
      sortDirection: query.sort?.direction,
    },
    signal,
    mock: () => resolveMockOrdersPage(query),
  })

  return {
    items: pageDTO.data.map(orderFromDTO),
    total: pageDTO.meta.total,
    page: pageDTO.meta.page,
    pageSize: pageDTO.meta.page_size,
    aggregates: {
      todayCount: pageDTO.meta.aggregates.pedidos_hoy,
      pendingCount: pageDTO.meta.aggregates.pendientes,
      preparingCount: pageDTO.meta.aggregates.preparando,
      dispatchedCount: pageDTO.meta.aggregates.despachados,
      todayBilling: pageDTO.meta.aggregates.facturacion_hoy,
    },
  }
}

// Exportar (tarea transversal, ADR-004): TODO lo que matchea filtros+
// estado, sin paginar, hasta MAX_EXPORT_ROWS. Reusa filterAndSortOrders
// (misma logica que getOrdersPage, no duplicada) + el mismo filtro de
// estado que resolveMockOrdersPage aplica DESPUES de filterAndSortOrders
// (el estado no participa de matchesFilters a proposito, ver comentario
// de OrdersAggregates mas arriba).
export async function exportOrders(
  filters: OrdersQueryFilters,
  sort?: { field: OrdersSortField; direction: 'asc' | 'desc' }
): Promise<ExportResult<Order>> {
  if (isHttpService('orders')) {
    // El export por job llega en BE-10 (C3): mientras, se arma en el cliente recorriendo las paginas.
    const items: Order[] = []
    for (let page = 1; items.length < MAX_EXPORT_ROWS; page++) {
      const result = await fetchOrdersWirePage(filters, page, MAX_PAGE_SIZE, sort)
      items.push(...result.items.map(orderSummaryFromWire))
      if (items.length >= result.total || result.items.length === 0)
        return { items, truncated: false }
    }
    return { items: items.slice(0, MAX_EXPORT_ROWS), truncated: true }
  }
  return httpClient
    .request<ExportResult<OrderDTO>>({
      method: 'GET',
      path: '/orders/export',
      params: {
        empresaId: filters.empresaId,
        search: filters.search,
        status: filters.status,
        seller: filters.seller,
        paymentMethod: filters.paymentMethod,
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
      },
      mock: () => {
        const sorted = filterAndSortOrders(filters, sort).filter(
          dto => !filters.status || dto.estado === filters.status
        )
        const truncated = sorted.length > MAX_EXPORT_ROWS
        const items = sorted.slice(0, MAX_EXPORT_ROWS)
        return { items: structuredClone(items), truncated }
      },
    })
    .then(result => ({ items: result.items.map(orderFromDTO), truncated: result.truncated }))
}

function nextOrderId(): string {
  // Devuelve string (no OrderId): OrderDTO.id es la forma "de red"
  // (plano), el branding ocurre en el mapper al volver a dominio
  // (orderFromDTO) — mismo criterio que el resto de los ids DTO.
  return `ord-${Date.now()}`
}

// Correlativo por empresa (Tanda 11, ADR-014) — reemplaza los ultimos
// 5 digitos de Date.now() (ni correlativo, ni por empresa, y con
// colision real posible: se repiten cada ~100 segundos). Mapa de
// modulo, mismo criterio que deliveriesStore/tripsStore/vehiclesStore
// (estado de "servidor" mock en memoria). Sembrado LAZY: la primera
// vez que se pide un numero para un empresaId sin contador todavia, se
// arranca desde el maximo sufijo numerico ya presente en el mock
// semilla (391 hoy) — los pedidos nuevos nunca chocan con los
// PED-00386..PED-00391 de orders.data.ts.
//
// Limitacion honesta (ver ADR-014): Order no tiene campo empresaId
// (no existe en order.types.ts) — el mock de este proyecto es de una
// sola empresa en todos los modulos ya migrados, asi que en la
// practica esta Map tiene una sola clave hoy. Queda lista para
// multi-empresa real el dia que Order tenga el campo.
const orderNumberCounters = new Map<string, number>()
const ORDER_NUMBER_DIGITS = 6

function nextOrderNumber(empresaId: string): string {
  const current =
    orderNumberCounters.get(empresaId) ??
    maxOrderNumberSuffix(ordersDTOStore.map(d => d.numero_pedido))
  const next = current + 1
  orderNumberCounters.set(empresaId, next)
  return formatOrderNumber(next, ORDER_NUMBER_DIGITS)
}

// Id de linea (OrderLineId, Tanda 5/ADR-006) asignado por el service,
// nunca por el cliente — `index` evita colisiones entre lineas del
// mismo pedido creadas en el mismo milisegundo (Date.now() solo).
function nextOrderLineId(index: number): string {
  return `oi-${Date.now()}-${index}`
}

// RF-PED-001: alta manual (CreateOrderModal). `source` siempre
// 'manual' acá — los pedidos con `source: 'mobile'` del mock simulan
// llegar por otro canal (la app de vendedores), no por este formulario.
// Tanda 17 (ADR-015 punto 2): un rechazo de negocio vuelve como
// `{ success:false, reason }` — mismo criterio que cancelOrder/
// createPurchaseOrder. Antes eran `throw ApiError(400)` y
// CreateOrderModal descartaba el mensaje en un catch generico.
// ApiError queda solo para fallas de infraestructura.
export type { CreateOrderReason }

// Rechazos de negocio del servidor (orderErrorCodes de @sdgpd/contracts) en el vocabulario del front.
function createOrderReasonFromServer(code: string | undefined): CreateOrderReason {
  switch (code) {
    case 'invalid-client':
      return 'client-not-found'
    case 'inactive-client':
      return 'inactive-client'
    case 'invalid-product':
      return 'product-not-found'
    case 'inactive-product':
      return 'inactive-product'
    case 'insufficient-stock':
      return 'insufficient-stock'
    default:
      return 'order-rejected'
  }
}

export async function createOrder(
  empresaId: string,
  input: OrderFormInput,
  // Solo http: lo que el contrato pide y el formulario del mock no tiene (sucursal, lista de precios,
  // ids de producto y descuentos por unidad). El cuerpo nunca lleva precios ni totales.
  httpExtras?: HttpOrderExtras,
  // POST con Idempotency-Key (ADR-BE-005): un doble click reusa la misma.
  idempotencyKey: string = crypto.randomUUID()
): Promise<CreateOrderResult> {
  if (isHttpService('orders')) {
    if (!httpExtras || httpExtras.lines.length !== input.items.length) {
      return { success: false, reason: 'order-rejected', detail: 'Faltan datos del pedido.' }
    }
    try {
      const raw = await httpClient.request<unknown>({
        method: 'POST',
        path: 'orders',
        service: 'orders',
        body: buildCreateOrderRequest(input, httpExtras),
        idempotencyKey,
        mock: NO_MOCK,
      })
      return { success: true, order: orderFromWire(orderSchema.parse(raw)) }
    } catch (error) {
      if (error instanceof ApiError && error.serverCode && error.status === 422) {
        return {
          success: false,
          reason: createOrderReasonFromServer(error.serverCode),
          detail: error.message,
        }
      }
      throw error
    }
  }
  const response = await httpClient.request<CreateOrderResponseDTO>({
    method: 'POST',
    path: '/orders',
    body: { empresaId, ...orderFormInputToDTO(input) },
    mock: async (): Promise<CreateOrderResponseDTO> => {
      // Tanda 17 (hallazgo Tanda 16 a medias): CreateOrderModal ya
      // filtra el selector a clientes activos, pero createOrder es el
      // unico punto que persiste el pedido — valida existencia y
      // estado del cliente igual. Lookup de UN registro, no el
      // catalogo entero (ADR-015 punto 4, ADR-016).
      const client =
        input.items.length === 0 ? null : await getClientById(empresaId, input.clientId)
      // Tanda 14 (hallazgo Tanda 12 a medias): mismo razonamiento para
      // productos dados de baja (OrderItem no tiene productId, solo
      // sku — ver order.types.ts). ADR-016: lookup acotado a los
      // skus del pedido (getProductStatusBySkus), no el catalogo entero.
      // Tanda 21 (PENDIENTES 19): un sku que no resuelve a ningun
      // producto se rechaza como 'product-not-found' — antes el
      // `find(...)?.status === 'inactive'` lo dejaba pasar en silencio.
      let unknownItem: OrderFormInput['items'][number] | undefined
      let inactiveItem: OrderFormInput['items'][number] | undefined
      if (client?.isActive) {
        const statusBySku = await getProductStatusBySkus(
          empresaId,
          input.items.map(item => item.sku)
        )
        unknownItem = input.items.find(item => !statusBySku.has(item.sku))
        inactiveItem = input.items.find(item => statusBySku.get(item.sku) === 'inactive')
      }
      const reason = getCreateOrderBlockReason({
        itemCount: input.items.length,
        client,
        hasUnknownProduct: unknownItem !== undefined,
        hasInactiveProduct: inactiveItem !== undefined,
      })
      if (reason) {
        const offending =
          reason === 'product-not-found'
            ? unknownItem
            : reason === 'inactive-product'
              ? inactiveItem
              : undefined
        return offending
          ? { success: false, reason, detail: `"${offending.name}" (${offending.sku})` }
          : { success: false, reason }
      }
      const now = new Date().toISOString()
      const newDTO: OrderDTO = {
        id: nextOrderId(),
        numero_pedido: nextOrderNumber(empresaId),
        fecha: now,
        cliente: {
          id: input.clientId,
          nombre: input.clientName,
          direccion: input.clientAddress,
          zona: input.clientZone,
        },
        vendedor: input.sellerName,
        estado: 'pending',
        // Tanda 9 (ADR-010 seccion 1): ningun flujo de UI crea pedidos
        // en 'Borrador' hoy — CreateOrderModal siempre confirma directo.
        estado_comercial: 'Confirmado',
        origen: 'manual',
        forma_pago: input.paymentMethod,
        importes: {
          subtotal: input.subtotal,
          descuento: input.discount,
          impuesto: input.tax,
          total: input.totalAmount,
        },
        notas: input.notes,
        items: input.items.map((item, index) => ({
          id: nextOrderLineId(index),
          sku: item.sku,
          nombre: item.name,
          cantidad: item.quantity,
          precio_unitario: item.unitPrice,
          subtotal: item.subtotal,
          cantidad_entregada: 0,
        })),
        historial: [
          {
            id: `h-${Date.now()}`,
            fecha: now,
            estado: 'pending',
            descripcion: 'Pedido creado manualmente',
          },
        ],
      }
      ordersDTOStore = [newDTO, ...ordersDTOStore]
      return { success: true, pedido: newDTO }
    },
  })
  return response.success
    ? { success: true, order: orderFromDTO(response.pedido) }
    : { success: false, reason: response.reason, detail: response.detail }
}

// Flujo lineal de estados (mismo comportamiento que STATUS_FLOW en
// OrdersPage.tsx antes de esta tanda) — más simple que
// VALID_TRANSITIONS de purchaseOrders.service.ts porque orders no
// tenía una tabla de transiciones previa, solo un "siguiente estado".
const ORDER_STATUS_FLOW: Partial<Record<OrderStatus, OrderStatus>> = {
  pending: 'preparing',
  preparing: 'dispatched',
  dispatched: 'delivered',
  delivered: 'invoiced',
}

export async function advanceOrderStatus(
  empresaId: string,
  orderId: string
): Promise<OrderStatusTransitionResult> {
  // Con 'orders' por http el estado legado es derivado de las entregas y facturas (BE-6/BE-9): no
  // hay endpoint para avanzarlo a mano.
  if (isHttpService('orders')) return { success: false, orderId, reason: 'derived-status' }
  return httpClient.request<OrderStatusTransitionResult>({
    method: 'PUT',
    path: `/orders/${orderId}/advance`,
    params: { empresaId },
    mock: () => {
      const existing = ordersDTOStore.find(dto => dto.id === orderId)
      if (!existing) {
        return { success: false, orderId, reason: 'not-found' }
      }
      const nextStatus = ORDER_STATUS_FLOW[existing.estado]
      if (!nextStatus) {
        return {
          success: false,
          orderId,
          previousStatus: existing.estado,
          reason: 'terminal-status',
        }
      }
      const previousStatus = existing.estado
      ordersDTOStore = ordersDTOStore.map(dto =>
        dto.id === orderId ? { ...dto, estado: nextStatus } : dto
      )
      return { success: true, orderId, previousStatus, newStatus: nextStatus }
    },
  })
}

// No cancela desde CUALQUIER estado (correccion de esta tanda — ver
// mas abajo): rechaza delivered/invoiced/cancelled, y ademas rechaza
// si tiene una entrega activa (fix del hallazgo ALTO de Fase 3, Tanda
// 9: antes esta funcion no consultaba deliveriesStore para nada, un
// pedido con una entrega en curso podia quedar Cancelado mientras la
// entrega seguia y cobraba collectionAmount).
//
// Tanda 12 (hallazgo propio): la restriccion de estado
// (delivered/invoiced/cancelled) vivia SOLO del lado del cliente
// (OrderDetailPanel.tsx#canCancel) — el service la ignoraba por
// completo, asi que cancelOrder llamado directo (bypaseando el boton,
// ej. una mutacion manual o un bug de UI) podia cancelar un pedido ya
// entregado/facturado. Movida aca, autoritativa — el cliente sigue
// ocultando el boton para no mostrar una accion que el servidor va a
// rechazar igual (mismo criterio que ya se aplicaba para
// has-active-deliveries).
const NON_CANCELLABLE_ORDER_STATUSES: readonly OrderStatus[] = [
  'delivered',
  'invoiced',
  'cancelled',
]
export async function cancelOrder(
  empresaId: string,
  orderId: string
): Promise<OrderStatusTransitionResult> {
  if (isHttpService('orders')) {
    // POST /orders/{id}/cancel lleva la `version` del pedido leido y libera la reserva de stock.
    const wire = await readOrderWire(orderId)
    if (!wire) return { success: false, orderId, reason: 'not-found' }
    try {
      await httpClient.request<unknown>({
        method: 'POST',
        path: `orders/${orderId}/cancel`,
        service: 'orders',
        body: { version: wire.version },
        idempotencyKey: crypto.randomUUID(),
        mock: NO_MOCK,
      })
      return {
        success: true,
        orderId,
        previousStatus: orderFromWire(wire).status,
        newStatus: 'cancelled',
      }
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.serverCode === 'order-already-cancelled' || error.serverCode === 'order-locked')
      ) {
        return { success: false, orderId, reason: 'invalid-status-for-cancel' }
      }
      throw error
    }
  }
  return httpClient.request<OrderStatusTransitionResult>({
    method: 'PUT',
    path: `/orders/${orderId}/cancel`,
    params: { empresaId },
    mock: () => {
      const existing = ordersDTOStore.find(dto => dto.id === orderId)
      if (!existing) {
        return { success: false, orderId, reason: 'not-found' }
      }
      if (NON_CANCELLABLE_ORDER_STATUSES.includes(existing.estado)) {
        return {
          success: false,
          orderId,
          previousStatus: existing.estado,
          reason: 'invalid-status-for-cancel',
        }
      }
      if (getActiveDeliveriesForOrder(asOrderId(orderId)).length > 0) {
        return {
          success: false,
          orderId,
          previousStatus: existing.estado,
          reason: 'has-active-deliveries',
        }
      }
      const previousStatus = existing.estado
      // Tanda 9 (ADR-010 seccion 1): cancelar SI es un evento del eje
      // comercial real — a diferencia de advanceOrderStatus (que sigue
      // escribiendo solo el `estado` legado, ver order.types.ts), esta
      // mutacion escribe los dos: `estado` porque el resto de la UI
      // todavia lo lee (no migro esta tanda), `estado_comercial` porque
      // es, genuinamente, la fuente nueva para este hecho.
      ordersDTOStore = ordersDTOStore.map(dto =>
        dto.id === orderId ? { ...dto, estado: 'cancelled', estado_comercial: 'Cancelado' } : dto
      )
      return { success: true, orderId, previousStatus, newStatus: 'cancelled' }
    },
  })
}

// ------------------------------------------------------------
// Proyeccion minima para agregados de OTRO service (Tanda 7 de la
// corrida completa, dashboardAggregates.service.ts) — NO es un punto
// de entrada de red (no pasa por httpClient): es una lectura interna
// "servidor a servidor" del propio store en memoria de este modulo,
// nunca expuesta a un componente ni cruza hacia afuera del tablero.
// Devuelve solo los 4 campos que las agrupaciones de
// dashboardAggregates.ts necesitan, no el DTO completo.
// ------------------------------------------------------------
export function getOrdersSnapshotForAggregation(): OrderProjectionForAggregation[] {
  return ordersDTOStore.map(dto => ({
    id: asOrderId(dto.id),
    status: dto.estado,
    date: dto.fecha,
    zone: dto.cliente.zona,
    totalAmount: dto.importes.total,
  }))
}

// ------------------------------------------------------------
// getOrderById — lectura puntual de UN pedido completo (Tanda 8,
// corrida completa): lo necesita el modal de "Registrar entrega" de
// Logistica para mostrar las lineas del pedido (pedida/entregada/
// pendiente) antes de cargar un remito. A diferencia de
// getOrdersSnapshotForAggregation (lectura interna servidor-a-servidor,
// nunca cruza hacia un componente), esta SI la consume la UI
// directamente — pasa por httpClient como cualquier otro endpoint de
// lectura del proyecto.
// ------------------------------------------------------------
export async function getOrderById(
  empresaId: string,
  orderId: OrderId,
  signal?: AbortSignal
): Promise<Order | undefined> {
  if (isHttpService('orders')) {
    const wire = await readOrderWire(orderId, signal)
    return wire ? orderFromWire(wire) : undefined
  }
  const dto = await httpClient.request<OrderDTO | undefined>({
    method: 'GET',
    path: `/orders/${orderId}`,
    params: { empresaId },
    signal,
    mock: () => ordersDTOStore.find(d => d.id === orderId),
  })
  return dto ? orderFromDTO(dto) : undefined
}

// ------------------------------------------------------------
// applyDeliveryToOrderLines — aplica un remito (deliveries.service.ts,
// Tanda 8/ADR-001) a las lineas del pedido: ACUMULA (no reemplaza)
// `cantidadEntregada` de cada linea afectada. Es una llamada
// "servidor a servidor" (deliveries.service.ts, otro modulo, invoca
// esta funcion) — mismo criterio que getOrdersSnapshotForAggregation:
// la variable de store (`ordersDTOStore`) nunca sale de este archivo,
// solo funciones que la leen/mutan bajo control de orders.service.ts.
// No pasa por httpClient a proposito: es el equivalente a que un
// backend real invoque otro modulo interno propio, no una peticion de
// red — httpClient existe para el trafico cliente-servidor, no para
// llamadas entre dos servicios del mismo "servidor" mock.
// ------------------------------------------------------------
export async function applyDeliveryToOrderLines(
  orderId: OrderId,
  deltas: OrderLineDeliveryDelta[]
): Promise<Order> {
  const existing = ordersDTOStore.find(dto => dto.id === orderId)
  if (!existing) {
    throw new ApiError(
      404,
      'CLIENT_ERROR',
      `No se encontro el pedido ${orderId} para aplicar el remito.`
    )
  }

  const deltaByLine = new Map(deltas.map(d => [d.orderLineId as string, d.cantidadEntregada]))

  const updated: OrderDTO = {
    ...existing,
    items: existing.items.map(item => {
      const delta = deltaByLine.get(item.id)
      if (!delta) return item
      return { ...item, cantidad_entregada: item.cantidad_entregada + delta }
    }),
  }

  ordersDTOStore = ordersDTOStore.map(dto => (dto.id === orderId ? updated : dto))

  return orderFromDTO(updated)
}

import {
  MAX_PAGE_SIZE,
  deliveryNotePageSchema,
  deliveryNoteSchema,
  deliveryPageSchema,
  deliverySchema,
} from '@sdgpd/contracts'
import type { Delivery, DeliveryStatus } from '@/shared/types/logistics.types'
import type { DeliveryNote } from '@/shared/types/deliveryNote.types'
import type { DeliveryId, OrderId } from '@/shared/types/ids.types'
import type { PageQuery, PageResult, ExportResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import { ApiError } from '@/shared/api/ApiError'
import { httpClient } from '@/shared/api/httpClient'
import type {
  CreateDeliveryInput,
  CreateDeliveryResult,
  DeliveryAggregates,
  DeliveryQueryFilters,
  DeliverySortField,
  DeliveryTransitionResult,
  RegistrarEntregaLineInput,
  RegistrarEntregaResult,
  ReprogramDeliveryInput,
  ReprogramDeliveryResult,
} from './deliveries.types'
import {
  buildConfirmReturnRequest,
  buildCreateDeliveryRequest,
  buildRegisterRequest,
  buildReprogramRequest,
  deliveryFromWire,
  deliveryNoteFromWire,
  deliverySummaryFromWire,
  type ConfirmReturnLineInput,
} from './deliveries.wire'

// ============================================================
// deliveries.http — BE-6: caminos http de entregas, remitos y devoluciones (`/deliveries`,
// `/delivery-notes`). Solo corre con 'deliveries' por http: el mock sigue en deliveries.*.ts.
// Sin verificar contra un backend real (sdgpd sin migrar). Viajes y paradas siguen en mock hasta
// BE-7: una entrega del servidor no tiene viaje y no se puede reprogramar ni cancelar desde la calle.
// ============================================================

const NO_MOCK = (): never => {
  throw new Error('deliveries: el mock no aplica con el service por http.')
}

const WIRE_SORT: Partial<Record<DeliverySortField, 'clientName'>> = { clientName: 'clientName' }

async function fetchDeliveriesWirePage(
  filters: DeliveryQueryFilters,
  page: number,
  pageSize: number,
  sort: { field: DeliverySortField; direction: 'asc' | 'desc' } | undefined,
  signal?: AbortSignal,
  extra: { orderId?: string } = {}
) {
  const sortField = sort ? WIRE_SORT[sort.field] : undefined
  const raw = await httpClient.request<unknown>({
    method: 'GET',
    path: 'deliveries',
    service: 'deliveries',
    params: {
      page,
      pageSize,
      sortField,
      sortDirection: sortField ? sort?.direction : undefined,
      branchId: filters.branchId ?? undefined,
      status: filters.status,
      from: filters.dateFrom,
      to: filters.dateTo,
      orderId: extra.orderId,
    },
    signal,
    mock: NO_MOCK,
  })
  return deliveryPageSchema.parse(raw)
}

// El contrato de GET /deliveries no trae agregados (pedido C7): los contadores por estado y los
// KPIs llegan `undefined` y la pantalla muestra "—".
export async function getDeliveriesPageHttp(
  query: PageQuery<DeliveryQueryFilters, DeliverySortField>,
  signal?: AbortSignal
): Promise<PageResult<Delivery, DeliveryAggregates>> {
  const result = await fetchDeliveriesWirePage(
    query.filters,
    query.page,
    query.pageSize,
    query.sort,
    signal
  )
  return {
    items: result.items.map(deliverySummaryFromWire),
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
  }
}

// Exportacion transicional (C3, BE-10): recorre las paginas de 100 en el cliente.
export async function exportDeliveriesHttp(
  filters: DeliveryQueryFilters,
  sort?: { field: DeliverySortField; direction: 'asc' | 'desc' }
): Promise<ExportResult<Delivery>> {
  const items: Delivery[] = []
  for (let page = 1; items.length < MAX_EXPORT_ROWS; page++) {
    const result = await fetchDeliveriesWirePage(filters, page, MAX_PAGE_SIZE, sort)
    items.push(...result.items.map(deliverySummaryFromWire))
    if (items.length >= result.total || result.items.length === 0)
      return { items, truncated: false }
  }
  return { items: items.slice(0, MAX_EXPORT_ROWS), truncated: true }
}

// Una entrega completa (con lineas, historial y version), o undefined si no existe.
async function readDeliveryWire(deliveryId: string, signal?: AbortSignal) {
  try {
    const raw = await httpClient.request<unknown>({
      method: 'GET',
      path: `deliveries/${encodeURIComponent(deliveryId)}`,
      service: 'deliveries',
      signal,
      mock: NO_MOCK,
    })
    return deliverySchema.parse(raw)
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400))
      return undefined
    throw error
  }
}

export async function getDeliveryByIdHttp(
  deliveryId: DeliveryId | string,
  signal?: AbortSignal
): Promise<Delivery | undefined> {
  const wire = await readDeliveryWire(deliveryId, signal)
  return wire ? deliveryFromWire(wire) : undefined
}

// Las entregas de UN pedido (el detalle del pedido deriva de ahi su resumen logistico y si se puede
// cancelar). Un pedido tiene pocas: una sola pagina de 100.
export async function getDeliveriesForOrderHttp(
  orderId: OrderId,
  signal?: AbortSignal
): Promise<Delivery[]> {
  const result = await fetchDeliveriesWirePage(
    { empresaId: '', branchId: null },
    1,
    MAX_PAGE_SIZE,
    undefined,
    signal,
    { orderId }
  )
  return result.items.map(deliverySummaryFromWire)
}

export async function getDeliveriesByIdsHttp(
  ids: readonly DeliveryId[],
  signal?: AbortSignal
): Promise<Delivery[]> {
  const found = await Promise.all(ids.map(id => getDeliveryByIdHttp(id, signal)))
  return found.filter((d): d is Delivery => d !== undefined)
}

export async function getDeliveryNotesHttp(
  deliveryId: DeliveryId | string,
  signal?: AbortSignal
): Promise<DeliveryNote[]> {
  const raw = await httpClient.request<unknown>({
    method: 'GET',
    path: 'delivery-notes',
    service: 'deliveries',
    params: { deliveryId, pageSize: MAX_PAGE_SIZE },
    signal,
    mock: NO_MOCK,
  })
  return deliveryNotePageSchema.parse(raw).items.map(deliveryNoteFromWire)
}

// ---- Comandos ---------------------------------------------------------------------------------

function serverCodeOf(error: unknown): string | undefined {
  return error instanceof ApiError && error.status === 422 ? error.serverCode : undefined
}

// Con 'deliveries' por http solo hay dos transiciones por comando: despachar (EN_TRANSITO) y
// cancelar (CANCELADO, solo desde CREADO). Reprogramar y registrar tienen su propio comando.
export async function transitionDeliveryHttp(
  idempotencyKey: string,
  deliveryId: DeliveryId,
  hasta: DeliveryStatus
): Promise<DeliveryTransitionResult> {
  const action = hasta === 'EN_TRANSITO' ? 'dispatch' : hasta === 'CANCELADO' ? 'cancel' : null
  if (action === null) return { success: false, deliveryId, reason: 'unsupported' }
  const current = await readDeliveryWire(deliveryId)
  if (!current) return { success: false, deliveryId, reason: 'not-found' }
  try {
    await httpClient.request<unknown>({
      method: 'POST',
      path: `deliveries/${deliveryId}/${action}`,
      service: 'deliveries',
      body: { version: current.version },
      idempotencyKey,
      mock: NO_MOCK,
    })
    return { success: true, deliveryId, previousStatus: current.status, newStatus: hasta }
  } catch (error) {
    const code = serverCodeOf(error)
    if (code === 'invalid-transition' || code === 'insufficient-stock' || code === 'order-locked') {
      return {
        success: false,
        deliveryId,
        previousStatus: current.status,
        reason: 'invalid-transition',
      }
    }
    throw error
  }
}

export async function reprogramDeliveryHttp(
  idempotencyKey: string,
  deliveryId: DeliveryId,
  input: ReprogramDeliveryInput
): Promise<ReprogramDeliveryResult> {
  const current = await readDeliveryWire(deliveryId)
  if (!current) return { success: false, deliveryId, reason: 'not-found' }
  try {
    await httpClient.request<unknown>({
      method: 'POST',
      path: `deliveries/${deliveryId}/reprogram`,
      service: 'deliveries',
      body: buildReprogramRequest(current.version, input),
      idempotencyKey,
      mock: NO_MOCK,
    })
    return { success: true, deliveryId }
  } catch (error) {
    const code = serverCodeOf(error)
    if (code === 'invalid-transition')
      return { success: false, deliveryId, reason: 'invalid-transition' }
    if (code === 'invalid-motivo') return { success: false, deliveryId, reason: 'motivo-invalido' }
    throw error
  }
}

export async function registerDeliveryHttp(
  idempotencyKey: string,
  deliveryId: DeliveryId,
  lines: RegistrarEntregaLineInput[],
  evidenciaIds: string[]
): Promise<RegistrarEntregaResult> {
  const current = await readDeliveryWire(deliveryId)
  if (!current) return { success: false, reason: 'not-found' }
  const built = buildRegisterRequest(current.version, current.lines, lines, evidenciaIds)
  if (!built.ok) return { success: false, reason: built.reason }
  try {
    const raw = await httpClient.request<unknown>({
      method: 'POST',
      path: `deliveries/${deliveryId}/register`,
      service: 'deliveries',
      body: built.request,
      idempotencyKey,
      mock: NO_MOCK,
    })
    return { success: true, note: deliveryNoteFromWire(deliveryNoteSchema.parse(raw)) }
  } catch (error) {
    const code = serverCodeOf(error)
    if (code === 'invalid-transition') return { success: false, reason: 'invalid-transition' }
    if (code === 'invalid-motivo') return { success: false, reason: 'motivo-invalido' }
    if (code === 'evidence-required') return { success: false, reason: 'evidence-required' }
    if (code === 'invalid-line' || code === 'over-delivery' || code === 'order-locked') {
      return {
        success: false,
        reason: 'rejected',
        detail: error instanceof Error ? error.message : undefined,
      }
    }
    throw error
  }
}

export async function createDeliveryHttp(
  idempotencyKey: string,
  orderId: OrderId,
  input: CreateDeliveryInput
): Promise<CreateDeliveryResult> {
  try {
    const raw = await httpClient.request<unknown>({
      method: 'POST',
      path: 'deliveries',
      service: 'deliveries',
      body: buildCreateDeliveryRequest(orderId, input),
      idempotencyKey,
      mock: NO_MOCK,
    })
    return { success: true, delivery: deliveryFromWire(deliverySchema.parse(raw)) }
  } catch (error) {
    const code = serverCodeOf(error)
    if (code === 'invalid-order') return { success: false, reason: 'order-not-found' }
    if (code === 'insufficient-stock') {
      return {
        success: false,
        reason: 'insufficient-stock',
        detail: error instanceof Error ? error.message : undefined,
      }
    }
    if (code === 'over-delivery' || code === 'order-locked' || code === 'invalid-line') {
      return {
        success: false,
        reason: 'rejected',
        detail: error instanceof Error ? error.message : undefined,
      }
    }
    throw error
  }
}

export type ConfirmReturnResult =
  | { success: true; note: DeliveryNote }
  | { success: false; reason: 'over-return' | 'not-found' | 'rejected'; detail?: string }

// Accion de deposito: lo rechazado que volvio se confirma como recibido (a stock disponible o a
// cuarentena) y/o como faltante. Se puede confirmar en partes, hasta agotar el pendiente de retorno.
export async function confirmReturnHttp(
  noteId: string,
  lines: readonly ConfirmReturnLineInput[],
  notes: string,
  idempotencyKey: string = crypto.randomUUID()
): Promise<ConfirmReturnResult> {
  try {
    const raw = await httpClient.request<unknown>({
      method: 'POST',
      path: `delivery-notes/${noteId}/confirm-return`,
      service: 'deliveries',
      body: buildConfirmReturnRequest(lines, notes),
      idempotencyKey,
      mock: NO_MOCK,
    })
    return { success: true, note: deliveryNoteFromWire(deliveryNoteSchema.parse(raw)) }
  } catch (error) {
    const code = serverCodeOf(error)
    if (code === 'over-return') return { success: false, reason: 'over-return' }
    if (error instanceof ApiError && error.status === 404)
      return { success: false, reason: 'not-found' }
    if (code !== undefined) {
      return {
        success: false,
        reason: 'rejected',
        detail: error instanceof Error ? error.message : undefined,
      }
    }
    throw error
  }
}

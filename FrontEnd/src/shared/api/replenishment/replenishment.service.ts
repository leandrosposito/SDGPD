import {
  replenishmentPageSchema,
  replenishmentRequestSchema,
  type ReplenishmentRequest as ReplenishmentRequestWire,
} from '@sdgpd/contracts'
import type { ReplenishmentRequest } from '@/shared/types/inventory.types'
import { asBranchId } from '@/shared/types/ids.types'
import { ApiError } from '@/shared/api/ApiError'
import { httpClient, isHttpService } from '@/shared/api/httpClient'

// ============================================================
// replenishment.service — BE-4 (PLAN_CONEXION_BE-4.md). Solicitudes de reposicion: reemplazan al
// useReplenishmentStore del navegador (hallazgo A19, que se pierde al recargar y no lo ve nadie mas).
// Con 'replenishment' por http son POST/GET /replenishment-requests; en mock, un store en memoria
// de este archivo (se resetea con F5, como el resto del mock).
// Una sola solicitud abierta (`requested`) por producto y sucursal (la regla es del servidor y el
// mock la repite). Sin verificar contra un backend real (sdgpd sin migrar).
// ============================================================

export type ReplenishmentFailure = 'already-requested' | 'not-open' | 'failed'

export type ReplenishmentResult =
  | { success: true; request: ReplenishmentRequest }
  | { success: false; reason: ReplenishmentFailure }

const NO_MOCK = (): never => {
  throw new Error('replenishment: el mock no aplica con el service por http.')
}

function fromWire(wire: ReplenishmentRequestWire): ReplenishmentRequest {
  return {
    id: wire.id,
    branchId: asBranchId(wire.branchId),
    productId: wire.productId,
    status: wire.status,
    version: wire.version,
  }
}

// ---- Mock ---------------------------------------------------------------------------------

let mockRequests: ReplenishmentRequest[] = []

// Lo lee el mock de Bajo Stock Minimo para marcar la fila (el equivalente de
// `openReplenishmentRequestId` del contrato).
export function getOpenReplenishmentRequestId(branchId: string, productId: string): string | null {
  const open = mockRequests.find(
    r => r.branchId === branchId && r.productId === productId && r.status === 'requested'
  )
  return open?.id ?? null
}

function failureFrom(error: unknown): ReplenishmentFailure {
  if (error instanceof ApiError && error.serverCode === 'replenishment-already-requested') {
    return 'already-requested'
  }
  if (error instanceof ApiError && error.serverCode === 'replenishment-not-open') return 'not-open'
  return 'failed'
}

export async function requestReplenishment(
  branchId: string,
  productId: string,
  notes = '',
  // POST con Idempotency-Key (ADR-BE-005): un doble click reusa la misma.
  idempotencyKey: string = crypto.randomUUID()
): Promise<ReplenishmentResult> {
  try {
    if (isHttpService('replenishment')) {
      const raw = await httpClient.request<unknown>({
        method: 'POST',
        path: 'replenishment-requests',
        service: 'replenishment',
        body: { branchId, productId, notes },
        idempotencyKey,
        mock: NO_MOCK,
      })
      return { success: true, request: fromWire(replenishmentRequestSchema.parse(raw)) }
    }
    return await httpClient.request<ReplenishmentResult>({
      method: 'POST',
      path: '/replenishment-requests',
      body: { branchId, productId, notes },
      mock: () => {
        if (getOpenReplenishmentRequestId(branchId, productId) !== null) {
          return { success: false, reason: 'already-requested' }
        }
        const request: ReplenishmentRequest = {
          id: `rep-${Date.now()}-${mockRequests.length + 1}`,
          branchId: asBranchId(branchId),
          productId,
          status: 'requested',
          version: 1,
        }
        mockRequests = [...mockRequests, request]
        return { success: true, request }
      },
    })
  } catch (error) {
    return { success: false, reason: failureFrom(error) }
  }
}

// Cancela la solicitud abierta de un producto. El contrato pide la `version` de la solicitud y la fila
// de stock solo trae su id: con http se lee primero (GET filtrado por producto y estado).
export async function cancelReplenishment(
  branchId: string,
  productId: string,
  requestId: string
): Promise<ReplenishmentResult> {
  try {
    if (isHttpService('replenishment')) {
      const listRaw = await httpClient.request<unknown>({
        method: 'GET',
        path: 'replenishment-requests',
        service: 'replenishment',
        params: { branchId, productId, status: 'requested', pageSize: 1 },
        mock: NO_MOCK,
      })
      const current = replenishmentPageSchema.parse(listRaw).items.find(r => r.id === requestId)
      if (!current) return { success: false, reason: 'not-open' }
      const raw = await httpClient.request<unknown>({
        method: 'POST',
        path: `replenishment-requests/${requestId}/cancel`,
        service: 'replenishment',
        body: { version: current.version },
        idempotencyKey: crypto.randomUUID(),
        mock: NO_MOCK,
      })
      return { success: true, request: fromWire(replenishmentRequestSchema.parse(raw)) }
    }
    return await httpClient.request<ReplenishmentResult>({
      method: 'POST',
      path: `/replenishment-requests/${requestId}/cancel`,
      mock: () => {
        const target = mockRequests.find(r => r.id === requestId && r.status === 'requested')
        if (!target) return { success: false, reason: 'not-open' }
        const cancelled: ReplenishmentRequest = {
          ...target,
          status: 'cancelled',
          version: target.version + 1,
        }
        mockRequests = mockRequests.map(r => (r.id === requestId ? cancelled : r))
        return { success: true, request: cancelled }
      },
    })
  } catch (error) {
    return { success: false, reason: failureFrom(error) }
  }
}

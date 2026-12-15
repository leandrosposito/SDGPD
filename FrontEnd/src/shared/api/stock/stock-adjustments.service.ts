import {
  stockAdjustmentSchema,
  type AdjustmentMode,
  type AdjustmentReason,
} from '@sdgpd/contracts'
import { ApiError } from '@/shared/api/ApiError'
import { httpClient, isHttpService } from '@/shared/api/httpClient'
import { applyMockStockAdjustment } from '@/shared/api/products/products.service'

// ============================================================
// stock-adjustments.service — BE-4: ajuste manual de stock (POST /stock/adjustments). El contrato es
// un documento de 1 a 50 lineas; la pantalla "Ajustes de Stock" carga una linea por documento.
// Con 'stock' por http lo hace el servidor (kardex, lotes, auditoria); en mock solo cambia el saldo
// del registro de stock y NO escribe en el kardex del mock. Sin verificar contra un backend real.
// ============================================================

export interface AdjustmentInput {
  branchId: string
  productId: string
  mode: AdjustmentMode
  quantity: number
  reason: AdjustmentReason
  lotNumber?: string
  expirationDate?: string
  notes: string
}

export type AdjustmentFailure =
  | 'negative-stock'
  | 'adjustment-no-change'
  | 'invalid-lot'
  | 'invalid-product'
  | 'lot-not-found'
  | 'failed'

export type AdjustmentResult =
  | { success: true; delta: number; quantityBefore: number; quantityAfter: number }
  | { success: false; reason: AdjustmentFailure }

const FAILURES: readonly AdjustmentFailure[] = [
  'negative-stock',
  'adjustment-no-change',
  'invalid-lot',
  'invalid-product',
  'lot-not-found',
]

function failureFrom(error: unknown): AdjustmentFailure {
  if (error instanceof ApiError && error.serverCode) {
    const match = FAILURES.find(f => f === error.serverCode)
    if (match) return match
  }
  return 'failed'
}

export async function createStockAdjustment(
  input: AdjustmentInput,
  // POST con Idempotency-Key (ADR-BE-005): un doble click reusa la misma.
  idempotencyKey: string = crypto.randomUUID()
): Promise<AdjustmentResult> {
  try {
    if (isHttpService('stock')) {
      const raw = await httpClient.request<unknown>({
        method: 'POST',
        path: 'stock/adjustments',
        service: 'stock',
        body: {
          branchId: input.branchId,
          reason: input.reason,
          notes: input.notes,
          lines: [
            {
              productId: input.productId,
              mode: input.mode,
              quantity: input.quantity,
              lotNumber: input.lotNumber || undefined,
              expirationDate: input.lotNumber ? input.expirationDate || undefined : undefined,
            },
          ],
        },
        idempotencyKey,
        mock: () => {
          throw new Error('stock: el mock no aplica con el service por http.')
        },
      })
      const line = stockAdjustmentSchema.parse(raw).lines[0]
      if (!line) return { success: false, reason: 'failed' }
      return {
        success: true,
        delta: line.delta,
        quantityBefore: line.quantityBefore,
        quantityAfter: line.quantityAfter,
      }
    }
    return await httpClient.request<AdjustmentResult>({
      method: 'POST',
      path: '/stock/adjustments',
      body: { ...input },
      mock: () => {
        const result = applyMockStockAdjustment(
          input.branchId,
          input.productId,
          input.mode,
          input.quantity
        )
        if (!result.ok) return { success: false, reason: result.reason }
        return {
          success: true,
          delta: result.after - result.before,
          quantityBefore: result.before,
          quantityAfter: result.after,
        }
      },
    })
  } catch (error) {
    return { success: false, reason: failureFrom(error) }
  }
}

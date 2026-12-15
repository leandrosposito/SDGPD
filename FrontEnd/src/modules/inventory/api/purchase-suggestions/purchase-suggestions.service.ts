import type { PurchaseSuggestion } from '@/shared/types/inventory.types'
import type { Branch } from '@/shared/types/session.types'
import type { PageQuery, PageResult, ExportResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import { INVENTORY_MOCK_DATA } from '@/data/mock/inventory.data'
import { httpClient, isHttpService } from '@/shared/api/httpClient'
import { purchaseSuggestionPageSchema, MAX_PAGE_SIZE } from '@sdgpd/contracts'
import { purchaseSuggestionFromWire } from '@/shared/api/stock/stock.wire'
import { getProductStatusByIds } from '@/shared/api/products/products.service'
import type { PurchaseSuggestionDTO, PurchaseSuggestionsPageDTO } from './dto'
import { purchaseSuggestionFromDTO, purchaseSuggestionToDTO } from './mapper'
import {
  filterAndSortPurchaseSuggestions,
  paginateSuggestions,
  type PurchaseSuggestionsSortField,
} from './filterSort'

// Tanda 14 (hallazgo Tanda 12 a medias): resuelve el set de productos
// activos "servidor a servidor" (mismo patron ya establecido en
// deliveries.service.ts#createDelivery -> orders.service.ts#getOrderById)
// para que getPurchaseSuggestionsPage/exportPurchaseSuggestions
// excluyan sugerencias de productos dados de baja sin que filterSort.ts
// (logica PURA, sin import de httpClient) tenga que conocer
// products.service.ts.
//
// ADR-016: ya no baja el catalogo entero. Pregunta el estado SOLO de los productos que tienen
// una sugerencia en la sucursal pedida (getProductStatusByIds, sin httpClient anidado en mock).
// Un id que el catalogo no conoce queda fuera del Set, igual que antes.
async function getActiveProductIds(empresaId: string, branchId: string): Promise<Set<string>> {
  const ids = suggestionsDTOStore.filter(s => s.sucursal_id === branchId).map(s => s.producto_id)
  const statusById = await getProductStatusByIds(empresaId, ids)
  return new Set([...statusById].filter(([, status]) => status === 'active').map(([id]) => id))
}

// ============================================================
// purchase-suggestions.service — Sugerencias de reposición (Tanda 3f
// de escalabilidad, cierra la última tanda pendiente de la Fase A
// original). Mismo criterio de ubicación/forma que `movements.service.ts`
// (Tanda 3g): dominio EXCLUSIVO de `inventory`, store en espacio DTO,
// pasa por `httpClient` (Tanda 2.5).
//
// Único listado de datos reales que quedaba sin paginar server-side —
// ver AUDIT_2026-09-07_conexion-export-3fg.md, Tarea 4.
// ============================================================

// `const`, no `let`: sin mutador todavía (la única mutación real de
// este dominio, "generar OC", vive en purchaseOrders.service.ts y no
// toca este store — mismo criterio que `movementsDTOStore`).
const suggestionsDTOStore: PurchaseSuggestionDTO[] =
  INVENTORY_MOCK_DATA.suggestions.map(purchaseSuggestionToDTO)

export type { PurchaseSuggestionsSortField }

export interface PurchaseSuggestionsQueryFilters {
  empresaId: string
  branchId: Branch['id']
}

// BE-4 (C4): GET /stock/purchase-suggestions. El servidor calcula la cantidad sugerida y el costo
// estimado (PURCHASE_TARGET_FACTOR) y ordena por nombre, SKU, cantidad o costo estimado.
function wireSortField(field: PurchaseSuggestionsSortField | undefined) {
  if (field === 'productName') return field
  if (field === 'suggestedQuantity' || field === 'estimatedCost') return field
  return undefined
}

async function fetchSuggestionsWirePage(
  branchId: string,
  page: number,
  pageSize: number,
  sort: { field: PurchaseSuggestionsSortField; direction: 'asc' | 'desc' } | undefined,
  signal?: AbortSignal
) {
  const sortField = wireSortField(sort?.field)
  const raw = await httpClient.request<unknown>({
    method: 'GET',
    path: 'stock/purchase-suggestions',
    service: 'stock',
    params: {
      branchId,
      page,
      pageSize,
      sortField,
      sortDirection: sortField ? sort?.direction : undefined,
    },
    signal,
    mock: () => {
      throw new Error('stock: el mock no aplica con el service por http.')
    },
  })
  return purchaseSuggestionPageSchema.parse(raw)
}

// fetchPage de usePagedQuery — firma exacta (query, signal?).
export async function getPurchaseSuggestionsPage(
  query: PageQuery<PurchaseSuggestionsQueryFilters, PurchaseSuggestionsSortField>,
  signal?: AbortSignal
): Promise<PageResult<PurchaseSuggestion>> {
  if (isHttpService('stock')) {
    const result = await fetchSuggestionsWirePage(
      query.filters.branchId,
      query.page,
      query.pageSize,
      query.sort,
      signal
    )
    return {
      items: result.items.map(purchaseSuggestionFromWire),
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
    }
  }
  const pageDTO = await httpClient.request<PurchaseSuggestionsPageDTO>({
    method: 'GET',
    path: '/inventory/purchase-suggestions',
    params: {
      empresaId: query.filters.empresaId,
      branchId: query.filters.branchId,
      page: query.page,
      pageSize: query.pageSize,
      sortField: query.sort?.field,
      sortDirection: query.sort?.direction,
    },
    signal,
    mock: async () => {
      const activeProductIds = await getActiveProductIds(
        query.filters.empresaId,
        query.filters.branchId
      )
      const sorted = filterAndSortPurchaseSuggestions(
        suggestionsDTOStore,
        query.filters,
        query.sort,
        activeProductIds
      )
      const { items, total, page, pageSize } = paginateSuggestions(
        sorted,
        query.page,
        query.pageSize
      )
      return { data: items, meta: { total, page, page_size: pageSize } }
    },
  })

  return {
    items: pageDTO.data.map(purchaseSuggestionFromDTO),
    total: pageDTO.meta.total,
    page: pageDTO.meta.page,
    pageSize: pageDTO.meta.page_size,
  }
}

// Exportar (Tanda C de esta sesion, ADR-004): TODO lo que matchea
// branchId+empresaId, sin paginar, hasta MAX_EXPORT_ROWS. Reusa
// filterAndSortPurchaseSuggestions (misma logica que getPurchaseSuggestionsPage,
// no duplicada).
export async function exportPurchaseSuggestions(
  filters: PurchaseSuggestionsQueryFilters,
  sort?: { field: PurchaseSuggestionsSortField; direction: 'asc' | 'desc' }
): Promise<ExportResult<PurchaseSuggestion>> {
  if (isHttpService('stock')) {
    // C3: el export por job es BE-10; mientras, se arma en el cliente recorriendo las paginas.
    const items: PurchaseSuggestion[] = []
    for (let page = 1; items.length < MAX_EXPORT_ROWS; page++) {
      const result = await fetchSuggestionsWirePage(filters.branchId, page, MAX_PAGE_SIZE, sort)
      items.push(...result.items.map(purchaseSuggestionFromWire))
      if (items.length >= result.total || result.items.length === 0)
        return { items, truncated: false }
    }
    return { items: items.slice(0, MAX_EXPORT_ROWS), truncated: true }
  }
  return httpClient
    .request<ExportResult<PurchaseSuggestionDTO>>({
      method: 'GET',
      path: '/inventory/purchase-suggestions/export',
      params: { empresaId: filters.empresaId, branchId: filters.branchId },
      mock: async () => {
        const activeProductIds = await getActiveProductIds(filters.empresaId, filters.branchId)
        const sorted = filterAndSortPurchaseSuggestions(
          suggestionsDTOStore,
          filters,
          sort,
          activeProductIds
        )
        const truncated = sorted.length > MAX_EXPORT_ROWS
        const items = sorted.slice(0, MAX_EXPORT_ROWS)
        return { items: structuredClone(items), truncated }
      },
    })
    .then(result => ({
      items: result.items.map(purchaseSuggestionFromDTO),
      truncated: result.truncated,
    }))
}

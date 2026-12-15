import { MAX_PAGE_SIZE, stockLotListSchema, stockPageSchema } from '@sdgpd/contracts'
import type { StockedInventoryItem, ProductLot } from '@/shared/types/inventory.types'
import type { PageQuery, PageResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import { httpClient } from '@/shared/api/httpClient'
import type { StockAggregates } from '@/shared/api/products/products.types'
import {
  lotFromWire,
  stockAggregatesFromWire,
  stockedItemFromWire,
  stockWireSortField,
} from './stock.wire'

// ============================================================
// stock.http — BE-4: caminos http de stock (GET /stock, GET /stock/lots) en la forma que consumen
// products.service.ts (Stock Actual, Bajo Stock Minimo, lotes). Solo corre con 'stock' por http:
// el mock sigue en products.service.ts. Sin verificar contra un backend real (sdgpd sin migrar).
// ============================================================

const NO_MOCK = (): never => {
  throw new Error('stock: el mock no aplica con el service por http.')
}

export interface StockWireQuery {
  branchId: string
  search?: string
  page: number
  pageSize: number
  sort?: { field: string; direction: 'asc' | 'desc' }
  lowStockOnly?: boolean
}

async function fetchStockWirePage(query: StockWireQuery, signal?: AbortSignal) {
  const sortField = stockWireSortField(query.sort?.field)
  const raw = await httpClient.request<unknown>({
    method: 'GET',
    path: 'stock',
    service: 'stock',
    params: {
      branchId: query.branchId,
      search: query.search?.trim() || undefined,
      page: query.page,
      pageSize: query.pageSize,
      sortField,
      sortDirection: sortField ? query.sort?.direction : undefined,
      lowStockOnly: query.lowStockOnly ? 'true' : undefined,
    },
    signal,
    mock: NO_MOCK,
  })
  return stockPageSchema.parse(raw)
}

// Stock Actual (y Bajo Stock Minimo con `lowStockOnly`): una pagina y, solo en Stock Actual, los
// agregados de TODA la sucursal (el servidor no los calcula con lowStockOnly: no cambian al filtrar).
export async function getStockPageFromWire(
  query: PageQuery<{ branchId: string; search?: string }, string>,
  lowStockOnly: boolean,
  signal?: AbortSignal
): Promise<PageResult<StockedInventoryItem, StockAggregates>> {
  const result = await fetchStockWirePage(
    {
      branchId: query.filters.branchId,
      search: query.filters.search,
      page: query.page,
      pageSize: query.pageSize,
      sort: query.sort,
      lowStockOnly,
    },
    signal
  )
  return {
    items: result.items.map(stockedItemFromWire),
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    aggregates: result.aggregates ? stockAggregatesFromWire(result.aggregates) : undefined,
  }
}

// Exportacion transicional (C3: el export por job llega en BE-10): recorre las paginas de 100 hasta
// MAX_EXPORT_ROWS y arma las filas en el cliente. Regla 3.3 de PROTOCOLO: deuda anotada.
export async function getAllStockFromWire(
  filters: { branchId: string; search?: string },
  lowStockOnly: boolean,
  sort?: { field: string; direction: 'asc' | 'desc' }
): Promise<{ items: StockedInventoryItem[]; truncated: boolean }> {
  const items: StockedInventoryItem[] = []
  for (let page = 1; items.length < MAX_EXPORT_ROWS; page++) {
    const result = await fetchStockWirePage({
      ...filters,
      page,
      pageSize: MAX_PAGE_SIZE,
      sort,
      lowStockOnly,
    })
    items.push(...result.items.map(stockedItemFromWire))
    if (items.length >= result.total || result.items.length === 0)
      return { items, truncated: false }
  }
  return { items: items.slice(0, MAX_EXPORT_ROWS), truncated: true }
}

// El saldo de un producto en una sucursal. GET /stock no filtra por productId: se busca por SKU
// (el SKU es unico por empresa) y se confirma el id en el resultado.
export async function getStockItemFromWire(
  branchId: string,
  productId: string,
  sku: string,
  signal?: AbortSignal
): Promise<StockedInventoryItem | undefined> {
  const result = await fetchStockWirePage({ branchId, search: sku, page: 1, pageSize: 20 }, signal)
  const match = result.items.find(item => item.productId === productId)
  return match ? stockedItemFromWire(match) : undefined
}

// Lotes de un producto en una sucursal, por vencimiento (FEFO). Por defecto sin los vaciados.
export async function getStockLotsFromWire(
  branchId: string,
  productId: string,
  signal?: AbortSignal
): Promise<ProductLot[]> {
  const raw = await httpClient.request<unknown>({
    method: 'GET',
    path: 'stock/lots',
    service: 'stock',
    params: { branchId, productId },
    signal,
    mock: NO_MOCK,
  })
  return stockLotListSchema.parse(raw).items.map(lotFromWire)
}

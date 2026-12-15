import type {
  InventoryItem,
  ProductLot,
  ProductStock,
  StockedInventoryItem,
} from '@/shared/types/inventory.types'
import type { Branch } from '@/shared/types/session.types'
import type { PageQuery, PageResult, ExportResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import { INVENTORY_MOCK_DATA } from '@/data/mock/inventory.data'
import { PRODUCT_STOCK_MOCK_DATA } from '@/data/mock/productStock.data'
import {
  productSchema,
  productPageSchema,
  productSearchResultSchema,
  DEFAULT_SEARCH_LIMIT,
  MAX_SEARCH_LIMIT,
  type Product as ProductWire,
} from '@sdgpd/contracts'
import { httpClient, isHttpService } from '@/shared/api/httpClient'
import { getOpenReplenishmentRequestId } from '@/shared/api/replenishment/replenishment.service'
import { moneyFromWire, moneyToWire } from '@/shared/utils/money'
import { ApiError } from '@/shared/api/ApiError'
import type {
  ProductDTO,
  ProductStockDTO,
  StockedProductDTO,
  StockedProductsPageDTO,
  StockAggregatesDTO,
  LowStockPageDTO,
} from './dto'
import {
  productFromDTO,
  productToDTO,
  productStockFromDTO,
  productStockToDTO,
  stockedProductFromDTO,
  productFormInputToDTO,
  productLotToDTO,
  type ProductFormInput,
} from './mapper'
import { mergeProductUpdate } from './productUpdate'
import {
  getAllStockFromWire,
  getStockItemFromWire,
  getStockLotsFromWire,
  getStockPageFromWire,
} from '@/shared/api/stock/stock.http'
import type {
  StockedProductSortField,
  StockedProductsQueryFilters,
  StockAggregates,
  LowStockQueryFilters,
  LowStockSortField,
} from './products.types'
export type {
  StockedProductSortField,
  StockedProductsQueryFilters,
  StockAggregates,
  LowStockQueryFilters,
  LowStockSortField,
} from './products.types'

export type { ProductFormInput }

// ============================================================
// products.service — RF-PRD-001 (ABM Central de Productos) + stock por
// sucursal (E1/E4). Tanda 3e de escalabilidad.
//
// UBICACIÓN (decisión central de esta tanda, ver
// docs/DECISIONES_TECNICAS.md, "Productos es un dominio transversal"):
// este archivo vive en `shared/api/products/`, NO en
// `modules/inventory/api/`. Productos ya tenía consumidores reales
// fuera de `inventory` antes de esta tanda (`ComprasPage.tsx`,
// `CreateOrderModal.tsx`, `OrderProductsSection.tsx` — ver
// docs/RELEVAMIENTO_INVENTORY.md, D3) — moverlo a `modules/inventory/api/`
// habría fijado un acoplamiento cross-módulo nuevo, justo lo que R2
// viene evitando en cada tanda anterior. `shared/api/` preserva la
// neutralidad que ya tenía `src/services/mock/products.service.ts`
// (fuera de toda carpeta de módulo) y le suma la disciplina de capa
// (dto/mapper/service) del resto de las tandas migradas.
//
// ABSORCIÓN COMPLETA: este archivo reemplaza a
// `src/services/mock/products.service.ts` (borrado en esta tanda) con
// TODAS sus funciones — no hay ningún estado compartido por referencia
// entre ellas que lo exigiera (a diferencia de `clientsStore` en Tanda
// 3d, ver RELEVAMIENTO_INVENTORY.md D1): acá es una decisión de
// prolijidad (un solo archivo para todo el dominio "productos"), no una
// necesidad técnica.
//
// STORE EN ESPACIO DTO (a diferencia de `clients`, Tanda 3d, que lo
// dejó en dominio): acá no hay ninguna lógica intocable que lea el
// dominio directo sin pasar por un mapper, así que el store puede vivir
// en la forma que ya usan `suppliers`/`orders`/`cash` — reasignado
// (nunca mutado in-place) en cada escritura.
//
// LÓGICA PRESERVADA SIN CAMBIOS DE COMPORTAMIENTO (D4,
// RELEVAMIENTO_INVENTORY.md) — el ALGORITMO es el mismo que en
// `services/mock/products.service.ts`, aunque el texto cambió porque
// ahora opera sobre nombres de campo DTO (snake_case) en vez de
// dominio: el join por `Map` O(n+m) (antes en
// `getStockedProductsForBranch`, ahora en `joinProductWithStock` +
// `filterAndSortStockedProducts`), la regla E5 (producto sin stock en
// la sucursal = 0, no se excluye, salvo en Bajo Stock Mínimo donde SÍ
// se excluye), la regla E6 (bajo mínimo es `stock <= minStock`, no `<`
// estricto), el desempate estable por `id` al ordenar, y las
// validaciones de unicidad de SKU/código de barras.
// ============================================================

// ------------------------------------------------------------
// "Servidor" mock — espacio DTO, sembrado una sola vez desde
// data/mock/inventory.data.ts / productStock.data.ts (dominio) vía
// productToDTO/productStockToDTO.
// ------------------------------------------------------------
let productsDTOStore: ProductDTO[] = INVENTORY_MOCK_DATA.items.map(productToDTO)

// Stock por sucursal (E4): entidad separada del catálogo, sin
// mutadores todavía (movimientos/ajustes de stock quedan fuera de
// alcance de esta tanda, ver RELEVAMIENTO_INVENTORY.md) — `const`,
// nunca reasignada, igual que en el archivo que reemplaza.
let stockDTOStore: ProductStockDTO[] = PRODUCT_STOCK_MOCK_DATA.map(productStockToDTO)

// ------------------------------------------------------------
// BE-3: con 'products' en VITE_HTTP_SERVICES el wire es el de
// @sdgpd/contracts (camelCase, sin empresaId: el tenant sale de la sesion,
// ADR-BE-002; costo y precio en Money; alicuota en basis points), validado
// con su schema. El backend solo sirve el MAESTRO del producto: el stock por
// sucursal y los lotes llegan con BE-4, asi que hasta entonces las pantallas
// de stock muestran cada producto con stock 0 y sin lotes (E5, "sin registro
// = 0"). El mapper y el dto.ts son solo del mock.
// ------------------------------------------------------------
const NO_MOCK = (): never => {
  throw new Error('products: el mock no aplica con el service por http.')
}

function productFromWire(wire: ProductWire): InventoryItem {
  return {
    id: wire.id,
    sku: wire.sku,
    barcode: wire.barcode,
    name: wire.name,
    description: wire.description,
    category: wire.category,
    unitOfMeasure: wire.unitOfMeasure,
    status: wire.status,
    supplierId: wire.supplierId,
    lots: [],
    cost: moneyFromWire(wire.cost),
    price: moneyFromWire(wire.price),
    taxRateBp: wire.taxRateBp,
    version: wire.version,
  }
}

// Campos de alta/edicion en forma de wire. El estado NO viaja en el PUT: cambia con
// activate/deactivate (ver updateProduct).
function productWireFields(input: ProductFormInput) {
  return {
    sku: input.sku,
    barcode: input.barcode,
    name: input.name,
    description: input.description ?? '',
    category: input.category,
    unitOfMeasure: input.unitOfMeasure,
    supplierId: input.supplierId,
    cost: moneyToWire(input.cost),
    price: moneyToWire(input.price),
    taxRateBp: input.taxRateBp,
  }
}

interface ProductsWirePageQuery {
  search?: string
  page: number
  pageSize: number
  sort?: { field: StockedProductSortField; direction: 'asc' | 'desc' }
}

// El backend ordena por sku, name, category o price; el stock no existe todavia (BE-4):
// 'stock'/'minStock' caen al orden por defecto (name).
function wireSortField(field: StockedProductSortField | undefined): 'sku' | 'name' | undefined {
  return field === 'sku' || field === 'name' ? field : undefined
}

async function fetchProductsWirePage(query: ProductsWirePageQuery, signal?: AbortSignal) {
  const sortField = wireSortField(query.sort?.field)
  const raw = await httpClient.request<unknown>({
    method: 'GET',
    path: 'products',
    service: 'products',
    params: {
      search: query.search?.trim() || undefined,
      page: query.page,
      pageSize: query.pageSize,
      sortField,
      sortDirection: sortField ? query.sort?.direction : undefined,
    },
    signal,
    mock: NO_MOCK,
  })
  return productPageSchema.parse(raw)
}

// Todo el catalogo de la empresa (validacion de SKU unico, lookups, exportacion): recorre las
// paginas (tope de 100 por pagina, ADR-BE-004) hasta MAX_EXPORT_ROWS. Es transicional: los
// selectores nuevos usan searchProducts (ADR-016) y la exportacion por job llega en BE-10.
async function fetchAllProductsFromWire(
  search: string | undefined,
  sort: ProductsWirePageQuery['sort'],
  signal?: AbortSignal
): Promise<{ items: InventoryItem[]; truncated: boolean }> {
  const items: InventoryItem[] = []
  for (let page = 1; items.length < MAX_EXPORT_ROWS; page++) {
    const result = await fetchProductsWirePage({ search, page, pageSize: 100, sort }, signal)
    items.push(...result.items.map(productFromWire))
    if (items.length >= result.total || result.items.length === 0)
      return { items, truncated: false }
  }
  return { items: items.slice(0, MAX_EXPORT_ROWS), truncated: true }
}

// Un producto del maestro con stock 0 en la sucursal (E5: sin registro = 0).
function toUnstockedItem(item: InventoryItem, branchId: Branch['id']): StockedInventoryItem {
  return { ...item, productId: item.id, branchId, stock: 0, minStock: 0 }
}

export async function fetchProducts(
  empresaId: string,
  signal?: AbortSignal
): Promise<InventoryItem[]> {
  if (isHttpService('products')) {
    return (await fetchAllProductsFromWire(undefined, undefined, signal)).items
  }
  return httpClient.request<InventoryItem[]>({
    method: 'GET',
    path: '/products',
    params: { empresaId },
    signal,
    mock: () => productsDTOStore.map(productFromDTO),
  })
}

// ADR-016 (punto 2): la busqueda acotada que reemplaza al "catalogo completo" en los selectores
// (alta de pedido, alta de OC). Ordenada por nombre y con tope de resultados (MAX_SEARCH_LIMIT = 50);
// `status` es parametro a proposito: el alta pide 'active', una pantalla de administracion pide todos.
export interface ProductSearchParams {
  q?: string
  status?: 'active' | 'inactive'
  limit?: number
}

export async function searchProducts(
  empresaId: string,
  query: ProductSearchParams,
  signal?: AbortSignal
): Promise<InventoryItem[]> {
  const limit = Math.min(query.limit ?? DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT)
  if (isHttpService('products')) {
    const raw = await httpClient.request<unknown>({
      method: 'GET',
      path: 'products/search',
      service: 'products',
      params: { q: query.q?.trim() || undefined, status: query.status, limit },
      signal,
      mock: NO_MOCK,
    })
    return productSearchResultSchema.parse(raw).items.map(productFromWire)
  }
  return httpClient.request<InventoryItem[]>({
    method: 'GET',
    path: '/products/search',
    params: { empresaId, q: query.q, status: query.status, limit },
    signal,
    mock: () =>
      productsDTOStore
        .filter(p => (!query.status || p.estado === query.status) && matchesSearch(p, query.q))
        .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id))
        .slice(0, limit)
        .map(productFromDTO),
  })
}

// ADR-016 (punto 3): lookup ACOTADO del estado de un producto, para las operaciones del
// "servidor" mock que antes bajaban el catalogo entero con fetchProducts (createOrder,
// createPurchaseOrder, generatePurchaseOrderFromSuggestion, sugerencias de reposicion).
// - Mock: lee productsDTOStore directo, sin httpClient. Es como el JOIN que haria la base dentro
//   del mismo request: no suma latencia simulada ni VITE_MOCK_FAILURE_RATE al request que lo llama.
// - Http: un request por id / por sku, acotado por la cantidad pedida (tope MAX_STATUS_LOOKUP).
// Un id o sku que no existe simplemente no aparece en el Map (el llamador decide: 'product-not-found').
export type ProductStatusLookup = Map<string, 'active' | 'inactive'>

const MAX_STATUS_LOOKUP = 200

function assertLookupSize(count: number): void {
  if (count > MAX_STATUS_LOOKUP) {
    throw new Error(`products: el lookup de estado admite hasta ${MAX_STATUS_LOOKUP} claves.`)
  }
}

// ids -> estado.
// `_empresaId`: el store mock es de una sola empresa y por http el tenant sale de la sesion
// (ADR-BE-002); se mantiene en la firma por simetria con el resto del service.
export async function getProductStatusByIds(
  _empresaId: string,
  ids: readonly string[],
  signal?: AbortSignal
): Promise<ProductStatusLookup> {
  const unique = [...new Set(ids)]
  const result: ProductStatusLookup = new Map()
  if (unique.length === 0) return result
  if (isHttpService('products')) {
    assertLookupSize(unique.length)
    await Promise.all(
      unique.map(async id => {
        try {
          const raw = await httpClient.request<unknown>({
            method: 'GET',
            path: `products/${encodeURIComponent(id)}`,
            service: 'products',
            signal,
            mock: NO_MOCK,
          })
          result.set(id, productSchema.parse(raw).status)
        } catch (error) {
          // 404 (no existe) y 400 (id con formato invalido, p. ej. un id del mock): "no existe".
          // Cualquier otra falla (red, 5xx, cancelacion) se propaga: no es una respuesta.
          if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return
          throw error
        }
      })
    )
    return result
  }
  const wanted = new Set(unique)
  for (const p of productsDTOStore) if (wanted.has(p.id)) result.set(p.id, p.estado)
  return result
}

// sku -> estado (OrderItem solo guarda sku, no productId: ver order.types.ts).
export async function getProductStatusBySkus(
  empresaId: string,
  skus: readonly string[],
  signal?: AbortSignal
): Promise<ProductStatusLookup> {
  const unique = [...new Set(skus)]
  const result: ProductStatusLookup = new Map()
  if (unique.length === 0) return result
  if (isHttpService('products')) {
    assertLookupSize(unique.length)
    await Promise.all(
      unique.map(async sku => {
        const found = await searchProducts(empresaId, { q: sku, limit: MAX_SEARCH_LIMIT }, signal)
        const exact = found.find(p => p.sku.toLowerCase() === sku.toLowerCase())
        if (exact) result.set(sku, exact.status)
      })
    )
    return result
  }
  const wanted = new Set(unique)
  for (const p of productsDTOStore) if (wanted.has(p.sku)) result.set(p.sku, p.estado)
  return result
}

// Un producto completo por id (la fila de Stock Actual con 'stock' por http no trae proveedor, precio
// de venta ni alicuota: para editar se pide el registro entero). undefined si no existe.
export async function getProductById(
  _empresaId: string,
  id: string,
  signal?: AbortSignal
): Promise<InventoryItem | undefined> {
  if (isHttpService('products')) {
    try {
      const raw = await httpClient.request<unknown>({
        method: 'GET',
        path: `products/${encodeURIComponent(id)}`,
        service: 'products',
        signal,
        mock: NO_MOCK,
      })
      return productFromWire(productSchema.parse(raw))
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400))
        return undefined
      throw error
    }
  }
  const record = productsDTOStore.find(p => p.id === id)
  return record ? productFromDTO(record) : undefined
}

// Lotes de un producto en una sucursal. Con 'stock' por http salen de GET /stock/lots (por
// sucursal, cierra PENDIENTES #9); en mock son los lotes embebidos del producto, iguales en
// todas las sucursales (el comportamiento de siempre).
export async function getProductLots(
  _empresaId: string,
  product: InventoryItem,
  branchId: Branch['id'],
  signal?: AbortSignal
): Promise<ProductLot[]> {
  if (isHttpService('stock')) return getStockLotsFromWire(branchId, product.id, signal)
  return product.lots ?? []
}

export async function createProduct(
  empresaId: string,
  input: ProductFormInput,
  // BE-3: todo POST lleva Idempotency-Key (ADR-BE-005). Sin clave del formulario, una por llamada.
  idempotencyKey: string = crypto.randomUUID()
): Promise<InventoryItem> {
  if (isHttpService('products')) {
    const raw = await httpClient.request<unknown>({
      method: 'POST',
      path: 'products',
      service: 'products',
      body: { ...productWireFields(input), status: input.status },
      idempotencyKey,
      mock: NO_MOCK,
    })
    return productFromWire(productSchema.parse(raw))
  }
  return httpClient.request<InventoryItem>({
    method: 'POST',
    path: '/products',
    body: { empresaId, ...productFormInputToDTO(input) },
    mock: () => {
      const skuTaken = productsDTOStore.some(p => p.sku.toLowerCase() === input.sku.toLowerCase())
      if (skuTaken) throw new ApiError(400, 'CLIENT_ERROR', 'Este SKU ya existe.')

      const barcodeTaken = productsDTOStore.some(p => p.codigo_barras === input.barcode)
      if (barcodeTaken) throw new ApiError(400, 'CLIENT_ERROR', 'Este codigo de barras ya existe.')

      const newDTO: ProductDTO = {
        ...productFormInputToDTO(input),
        id: `inv-${Date.now()}`,
        lotes: [],
      }
      productsDTOStore = [...productsDTOStore, newDTO]
      return productFromDTO(newDTO)
    },
  })
}

// Cambia el estado de un producto en el backend (POST /products/{id}/activate|deactivate, con la
// version leida). Devuelve el producto ya con su version nueva.
async function setProductStatusOnWire(
  id: string,
  action: 'activate' | 'deactivate',
  version: number | undefined
): Promise<InventoryItem> {
  const raw = await httpClient.request<unknown>({
    method: 'POST',
    path: `products/${id}/${action}`,
    service: 'products',
    body: { version },
    idempotencyKey: crypto.randomUUID(),
    mock: NO_MOCK,
  })
  return productFromWire(productSchema.parse(raw))
}

export async function updateProduct(
  empresaId: string,
  id: string,
  input: ProductFormInput,
  // BE-3: la version que leyo el formulario (409 version-conflict si cambio). Solo la usa http.
  version?: number
): Promise<InventoryItem> {
  if (isHttpService('products')) {
    const raw = await httpClient.request<unknown>({
      method: 'PUT',
      path: `products/${id}`,
      service: 'products',
      body: { ...productWireFields(input), version },
      idempotencyKey: crypto.randomUUID(),
      mock: NO_MOCK,
    })
    const updated = productFromWire(productSchema.parse(raw))
    // El PUT no cambia el estado: si el formulario pidio otro, va por su endpoint.
    if (updated.status === input.status) return updated
    return setProductStatusOnWire(
      id,
      input.status === 'active' ? 'activate' : 'deactivate',
      updated.version
    )
  }
  return httpClient.request<InventoryItem>({
    method: 'PUT',
    path: `/products/${id}`,
    body: { empresaId, ...productFormInputToDTO(input) },
    mock: () => {
      const previous = productsDTOStore.find(p => p.id === id)
      if (!previous)
        throw new ApiError(404, 'CLIENT_ERROR', 'El producto que intenta editar ya no existe.')

      const skuTaken = productsDTOStore.some(
        p => p.sku.toLowerCase() === input.sku.toLowerCase() && p.id !== id
      )
      if (skuTaken) throw new ApiError(400, 'CLIENT_ERROR', 'Este SKU ya existe.')

      const barcodeTaken = productsDTOStore.some(
        p => p.codigo_barras === input.barcode && p.id !== id
      )
      if (barcodeTaken) throw new ApiError(400, 'CLIENT_ERROR', 'Este codigo de barras ya existe.')

      // PENDIENTES.md #13 (cerrado, sesion avance-2026-09-30): antes el
      // registro se armaba con `lotes: []`, asi que editar un producto
      // borraba sus lotes. Ahora se conservan los del registro anterior
      // salvo que el formulario mande `lots` explicito — ver
      // productUpdate.ts. `ProductFormValues` no tiene `lots`, asi que
      // desde ProductFormModal `input.lots` llega siempre `undefined`.
      const editedLots = input.lots === undefined ? undefined : input.lots.map(productLotToDTO)
      const updatedDTO = mergeProductUpdate(previous, productFormInputToDTO(input), editedLots)
      productsDTOStore = productsDTOStore.map(p => (p.id === id ? updatedDTO : p))
      return productFromDTO(updatedDTO)
    },
  })
}

// Tanda 12 (hallazgo propio): baja LOGICA, no borrado del store — antes
// esta funcion hacia `.filter(...)` (borrado real). Un producto puede
// estar referenciado por pedidos/remitos/lotes/stock historico ya
// existentes (ej. OrderItem.sku, InventoryMovement.sku) que nunca se
// borran — sacarlo del catalogo de raiz dejaria esas referencias
// apuntando a un SKU que "nunca existio" para cualquier pantalla que
// intente resolverlo despues (mismo tipo de problema que ADR-006 evita
// con ids tipados: una referencia que deja de resolver es peor que un
// estado inactivo visible). Mismo patron ya establecido para
// Vehicle/Driver (Tanda 10B, toggleVehicleActivo/toggleDriverActivo):
// TabStockCurrent.tsx YA pinta un badge ACTIVO/INACTIVO por fila (no
// hace falta agregar nada ahi), asi que el producto simplemente pasa a
// mostrarse como INACTIVO en vez de desaparecer.
// BE-3: con 'products' por http la baja es POST /products/{id}/deactivate (el contrato
// no tiene DELETE) y exige la version leida.
export async function deleteProduct(
  empresaId: string,
  id: string,
  version?: number
): Promise<void> {
  if (isHttpService('products')) {
    await setProductStatusOnWire(id, 'deactivate', version)
    return
  }
  return httpClient.request<void>({
    method: 'DELETE',
    path: `/products/${id}`,
    params: { empresaId },
    mock: () => {
      const exists = productsDTOStore.some(p => p.id === id)
      if (!exists)
        throw new ApiError(404, 'CLIENT_ERROR', 'El producto que intenta eliminar ya no existe.')

      productsDTOStore = productsDTOStore.map(p => (p.id === id ? { ...p, estado: 'inactive' } : p))
    },
  })
}

// ============================================================
// STOCK POR SUCURSAL (E4) — ningún componente debe recorrer
// stockDTOStore a mano; todo acceso pasa por estas funciones, que
// reciben branchId como parámetro explícito (nunca leen
// useSessionStore acá, mismo criterio que deliveries.service.ts#D4).
// ============================================================

// Solo mock (BE-4, ajustes de stock): aplica un ajuste al registro de stock de una sucursal. Con
// 'stock' por http el servidor hace esto (POST /stock/adjustments). Devuelve el antes y el despues,
// o el motivo por el que no se pudo. No registra el movimiento en el kardex del mock.
export function applyMockStockAdjustment(
  branchId: string,
  productId: string,
  mode: 'increase' | 'decrease' | 'set',
  quantity: number
):
  | { ok: true; before: number; after: number }
  | { ok: false; reason: 'invalid-product' | 'negative-stock' | 'adjustment-no-change' } {
  if (!productsDTOStore.some(p => p.id === productId)) return { ok: false, reason: 'invalid-product' }
  const record = stockDTOStore.find(s => s.producto_id === productId && s.sucursal_id === branchId)
  const before = record?.stock ?? 0
  const after =
    mode === 'increase' ? before + quantity : mode === 'decrease' ? before - quantity : quantity
  if (after < 0) return { ok: false, reason: 'negative-stock' }
  if (after === before) return { ok: false, reason: 'adjustment-no-change' }
  if (record) {
    stockDTOStore = stockDTOStore.map(s => (s === record ? { ...s, stock: after } : s))
  } else {
    stockDTOStore = [
      ...stockDTOStore,
      { producto_id: productId, sucursal_id: branchId, stock: after, stock_minimo: 0 },
    ]
  }
  return { ok: true, before, after }
}

// Lectura puntual del registro de stock de un producto en una sucursal.
// undefined si el producto no está dado de alta en esa sucursal (E5):
// no es un error, es un estado válido.
export async function getStockForBranch(
  empresaId: string,
  productId: InventoryItem['id'],
  branchId: Branch['id'],
  signal?: AbortSignal,
  // Solo con 'stock' por http: GET /stock no filtra por productId, se busca por SKU.
  sku?: string
): Promise<ProductStock | undefined> {
  // Con 'products' por http y 'stock' en mock, el id del producto no existe en el store de stock:
  // sin registro = undefined (E5).
  if (isHttpService('stock')) {
    return sku ? getStockItemFromWire(branchId, productId, sku, signal) : undefined
  }
  if (isHttpService('products')) return undefined
  return httpClient.request<ProductStock | undefined>({
    method: 'GET',
    path: `/products/${productId}/stock/${branchId}`,
    params: { empresaId },
    signal,
    mock: () => {
      const record = stockDTOStore.find(
        s => s.producto_id === productId && s.sucursal_id === branchId
      )
      return record ? productStockFromDTO(record) : undefined
    },
  })
}

// E6: "bajo stock mínimo" es stock <= minStock, no < estricto. ÚNICO
// lugar donde se evalúa esta regla — reusada por getLowStockPage
// (listado de bajo stock) y computeStockAggregates (KPI "Stock Bajo"
// de Stock Actual): las dos pantallas no pueden mostrar un número
// distinto para el mismo dato (instrucción explícita de esta tanda).
function isBelowMinStock(stock: number, minStock: number): boolean {
  return stock <= minStock
}

// Une un producto con su registro de stock en una sucursal (E5: sin
// registro = stock/minStock en 0, no se excluye) — mismo criterio que
// getStockedProductsForBranch antes de esta tanda.
function joinProductWithStock(
  product: ProductDTO,
  record: ProductStockDTO | undefined,
  branchId: Branch['id']
): StockedProductDTO {
  return {
    ...product,
    producto_id: product.id,
    sucursal_id: branchId,
    stock: record?.stock ?? 0,
    stock_minimo: record?.stock_minimo ?? 0,
  }
}

function compareStockedProducts(
  a: StockedProductDTO,
  b: StockedProductDTO,
  field: StockedProductSortField
): number {
  switch (field) {
    case 'name':
      return a.nombre.localeCompare(b.nombre)
    case 'stock':
      return a.stock - b.stock
    case 'minStock':
      return a.stock_minimo - b.stock_minimo
    case 'sku':
    default:
      return a.sku.localeCompare(b.sku)
  }
}

// ============================================================
// STOCK ACTUAL — PAGINADO SERVER-SIDE (Tanda 3e). Reemplaza a
// getStockedProductsForBranch (eliminada en esta tanda, ver nota más
// abajo). El servicio filtra (búsqueda), une con stock (E5), calcula
// agregados sobre TODO lo filtrado y recién ahí pagina — mismo patrón
// que orders/cash/clients.
// ============================================================

function matchesSearch(product: ProductDTO, search: string | undefined): boolean {
  if (!search) return true
  const q = search.trim().toLowerCase()
  if (!q) return true
  return (
    product.sku.toLowerCase().includes(q) ||
    product.codigo_barras.toLowerCase().includes(q) ||
    product.nombre.toLowerCase().includes(q) ||
    (product.descripcion?.toLowerCase().includes(q) ?? false)
  )
}

// Compartida entre getStockedProductsPage y computeStockAggregates (no
// se duplica la lógica de filtro+join): arma el Map de stock UNA vez
// (mismo criterio O(n+m) que el archivo que reemplaza), filtra por
// búsqueda y une cada producto con su stock en la sucursal (E5, left
// join — a diferencia de Bajo Stock Mínimo, acá NO se excluye nada).
//
// Devuelve tambien `stockByProductId` (no solo `joined`): computeStockAggregates
// lo necesita para saber, por producto, si existe un registro REAL de
// stock en la sucursal — dato que se pierde en `joined` (ahi un producto
// sin registro y uno con stock 0 registrado son indistinguibles, los dos
// quedan en `stock: 0` por el `?? 0` de joinProductWithStock, E5).
function filterAndSortStockedProducts(
  filters: StockedProductsQueryFilters,
  sort: { field: StockedProductSortField; direction: 'asc' | 'desc' } | undefined
): { sorted: StockedProductDTO[]; stockByProductId: Map<string, ProductStockDTO> } {
  const stockByProductId = new Map(
    stockDTOStore.filter(s => s.sucursal_id === filters.branchId).map(s => [s.producto_id, s])
  )

  const joined: StockedProductDTO[] = []
  for (const product of productsDTOStore) {
    if (!matchesSearch(product, filters.search)) continue
    joined.push(joinProductWithStock(product, stockByProductId.get(product.id), filters.branchId))
  }

  const sortField = sort?.field ?? 'sku'
  const direction = sort?.direction ?? 'asc'
  const sorted = joined.sort((a, b) => {
    const cmp = compareStockedProducts(a, b, sortField)
    const primary = direction === 'asc' ? cmp : -cmp
    // Desempate estable por id (3.4): un orden ambiguo hace que el
    // mismo producto aparezca en dos páginas o en ninguna al paginar.
    return primary !== 0 ? primary : a.id.localeCompare(b.id)
  })

  return { sorted, stockByProductId }
}

// "Stock Bajo" y "Sin Stock" responden dos preguntas DISTINTAS sobre el
// mismo producto, no una partición — se solapan a propósito (hallazgo de
// auditoría de Tanda 3e, ver DECISIONES_TECNICAS.md punto 5): antes de
// este fix eran mutuamente excluyentes (`if/else if`), así que un
// producto con stock 0 y mínimo > 0 (ej. inv-018 en branch-001, stock 0/
// mínimo 30) contaba como "sin stock" pero nunca como "bajo stock" —
// mientras que `getLowStockPage`/`filterAndSortLowStock` (Bajo Stock
// Mínimo) SÍ lo contaba, porque usan la misma `isBelowMinStock` sin
// excluir el cero. Resultado: 12 vs 13 en branch-001, para el mismo
// criterio de negocio.
//
// "Stock Bajo" ahora cuenta TODO lo que cumple `isBelowMinStock`
// (incluido stock === 0) — el MISMO universo que `getLowStockPage` — con
// una sola excepción que replica su comportamiento exacto: un producto
// SIN registro de stock en la sucursal (E5, `stockByProductId` no lo
// tiene) nunca cuenta para "Stock Bajo", porque no tiene mínimo definido
// (mismo motivo por el que `filterAndSortLowStock` lo excluye — itera
// `stockDTOStore`, nunca completa con ceros). Sin esta excepción, un
// producto no dado de alta en la sucursal (stock/mínimo en 0 por el
// `?? 0` del join) pasaría la condición `0 <= 0` y aparecería en "Stock
// Bajo" de Stock Actual sin aparecer nunca en Bajo Stock Mínimo — una
// divergencia nueva, en sentido contrario a la que se está corrigiendo.
// "Sin Stock" no cambia: sigue contando cualquier item en `stock === 0`
// (registrado en 0 o sin registro), tal como ya hacía antes de esta
// tanda en el cálculo en memoria del viejo TabStockCurrent.tsx.
function computeStockAggregates(
  joined: StockedProductDTO[],
  stockByProductId: Map<string, ProductStockDTO>
): StockAggregatesDTO {
  let lowStock = 0
  let outOfStock = 0
  let totalValue = 0
  for (const item of joined) {
    if (item.stock === 0) {
      outOfStock += 1
    }
    if (stockByProductId.has(item.producto_id) && isBelowMinStock(item.stock, item.stock_minimo)) {
      lowStock += 1
    }
    totalValue += item.stock * item.costo
  }
  return {
    total_productos: joined.length,
    stock_bajo: lowStock,
    sin_stock: outOfStock,
    valor_inventario: totalValue,
  }
}

// fetchPage de usePagedQuery — firma exacta (query, signal?).
export async function getStockedProductsPage(
  query: PageQuery<StockedProductsQueryFilters, StockedProductSortField>,
  signal?: AbortSignal
): Promise<PageResult<StockedInventoryItem, StockAggregates>> {
  if (isHttpService('stock')) {
    // BE-4: saldo real por sucursal (GET /stock) con los agregados del servidor.
    return getStockPageFromWire(query, false, signal)
  }
  if (isHttpService('products')) {
    // BE-3: catalogo real del backend, sin stock (BE-4): todo producto va con stock 0 y minimo 0
    // (E5), asi que "Sin Stock" cuenta todo lo filtrado y "Stock Bajo" nada (sin registro no hay
    // minimo definido). El valor del inventario queda en 0 hasta que haya stock.
    const result = await fetchProductsWirePage(
      {
        search: query.filters.search,
        page: query.page,
        pageSize: query.pageSize,
        sort: query.sort,
      },
      signal
    )
    return {
      items: result.items.map(p => toUnstockedItem(productFromWire(p), query.filters.branchId)),
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      aggregates: {
        totalProducts: result.total,
        lowStock: 0,
        outOfStock: result.total,
        totalValue: 0,
      },
    }
  }
  const pageDTO = await httpClient.request<StockedProductsPageDTO>({
    method: 'GET',
    path: `/products/stock-by-branch/${query.filters.branchId}`,
    params: {
      empresaId: query.filters.empresaId,
      branchId: query.filters.branchId,
      search: query.filters.search,
      page: query.page,
      pageSize: query.pageSize,
      sortField: query.sort?.field,
      sortDirection: query.sort?.direction,
    },
    signal,
    mock: () => {
      const { sorted, stockByProductId } = filterAndSortStockedProducts(query.filters, query.sort)
      // Agregados sobre TODO lo filtrado, antes de paginar (P3).
      const aggregates = computeStockAggregates(sorted, stockByProductId)

      const total = sorted.length
      const totalPages = Math.max(1, Math.ceil(total / query.pageSize))
      const safePage = Math.min(Math.max(1, query.page), totalPages)
      const start = (safePage - 1) * query.pageSize

      return {
        data: sorted.slice(start, start + query.pageSize),
        meta: { total, page: safePage, page_size: query.pageSize, aggregates },
      }
    },
  })

  return {
    items: pageDTO.data.map(stockedProductFromDTO),
    total: pageDTO.meta.total,
    page: pageDTO.meta.page,
    pageSize: pageDTO.meta.page_size,
    aggregates: {
      totalProducts: pageDTO.meta.aggregates.total_productos,
      lowStock: pageDTO.meta.aggregates.stock_bajo,
      outOfStock: pageDTO.meta.aggregates.sin_stock,
      totalValue: pageDTO.meta.aggregates.valor_inventario,
    },
  }
}

// Exportar Stock Actual (mismo patron que exportLowStock, mas abajo):
// reusa filterAndSortStockedProducts, no duplica el filtro+orden.
export async function exportStockedProducts(
  filters: StockedProductsQueryFilters,
  sort?: { field: StockedProductSortField; direction: 'asc' | 'desc' }
): Promise<ExportResult<StockedInventoryItem>> {
  // BE-4 (C3: el export por job es BE-10): se arma en el cliente recorriendo las paginas de /stock.
  if (isHttpService('stock')) return getAllStockFromWire(filters, false, sort)
  if (isHttpService('products')) {
    const { items, truncated } = await fetchAllProductsFromWire(filters.search, sort)
    return { items: items.map(i => toUnstockedItem(i, filters.branchId)), truncated }
  }
  return httpClient.request<ExportResult<StockedInventoryItem>>({
    method: 'GET',
    path: '/products/stock-by-branch/export',
    params: { empresaId: filters.empresaId, branchId: filters.branchId, search: filters.search },
    mock: () => {
      const { sorted } = filterAndSortStockedProducts(filters, sort)
      const truncated = sorted.length > MAX_EXPORT_ROWS
      const items = sorted.slice(0, MAX_EXPORT_ROWS).map(stockedProductFromDTO)
      return { items, truncated }
    },
  })
}

// ============================================================
// BAJO STOCK MÍNIMO — PAGINADO SERVER-SIDE (ya existía antes de esta
// tanda, migrado acá sin cambios de comportamiento). A diferencia de
// getStockedProductsPage (left join, E5), este listado SÍ excluye los
// productos sin registro de stock en la sucursal: un producto no dado
// de alta ahí no tiene mínimo definido, no puede estar "bajo mínimo".
// Compartida entre getLowStockPage y exportLowStock (no se duplica la
// lógica de filtrado/orden entre paginado y export). Sin dateFrom/
// dateTo a propósito: StockedInventoryItem no tiene ningún campo de
// fecha — es una foto del stock actual, no un registro con fecha
// propia.
// ============================================================

function compareLowStock(
  a: StockedProductDTO,
  b: StockedProductDTO,
  field: LowStockSortField
): number {
  if (field === 'deficit') {
    return a.stock_minimo - a.stock - (b.stock_minimo - b.stock)
  }
  return compareStockedProducts(a, b, field)
}

function filterAndSortLowStock(
  filters: LowStockQueryFilters,
  sort: { field: LowStockSortField; direction: 'asc' | 'desc' } | undefined
): StockedProductDTO[] {
  const productById = new Map(productsDTOStore.map(p => [p.id, p]))

  const matches: StockedProductDTO[] = []
  for (const record of stockDTOStore) {
    if (
      record.sucursal_id !== filters.branchId ||
      !isBelowMinStock(record.stock, record.stock_minimo)
    )
      continue
    const product = productById.get(record.producto_id)
    // Tanda 14 (hallazgo Tanda 12 a medias): un producto dado de baja
    // (estado inactive) no necesita reposicion — a diferencia de Stock
    // Actual (getStockedProductsPage/computeStockAggregates), que sigue
    // mostrando TODO con su badge ACTIVO/INACTIVO (es una foto literal
    // del inventario, no una lista accionable), Bajo Stock Minimo SI
    // excluye: es la lista de "que hay que reponer", y un producto
    // discontinuado no entra en esa pregunta.
    if (!product || product.estado === 'inactive' || !matchesSearch(product, filters.search))
      continue
    matches.push(joinProductWithStock(product, record, filters.branchId))
  }

  const sortField = sort?.field ?? 'sku'
  const direction = sort?.direction ?? 'asc'
  return matches.sort((a, b) => {
    const cmp = compareLowStock(a, b, sortField)
    const primary = direction === 'asc' ? cmp : -cmp
    // Desempate estable por id (3.4).
    return primary !== 0 ? primary : a.id.localeCompare(b.id)
  })
}

export async function getLowStockPage(
  query: PageQuery<LowStockQueryFilters, LowStockSortField>,
  signal?: AbortSignal
): Promise<PageResult<StockedInventoryItem>> {
  // BE-3: sin stock en el backend (BE-4) ningun producto tiene minimo definido, asi que ninguno
  // esta "bajo minimo" (E5): el listado queda vacio, igual que en el mock para un producto sin registro.
  if (isHttpService('stock')) {
    // BE-4: GET /stock?lowStockOnly=true (available <= minStock y minStock > 0).
    const result = await getStockPageFromWire(query, true, signal)
    return {
      items: result.items,
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
    }
  }
  if (isHttpService('products')) {
    return { items: [], total: 0, page: 1, pageSize: query.pageSize }
  }
  const pageDTO = await httpClient.request<LowStockPageDTO>({
    method: 'GET',
    path: '/products/low-stock',
    params: {
      empresaId: query.filters.empresaId,
      branchId: query.filters.branchId,
      search: query.filters.search,
      page: query.page,
      pageSize: query.pageSize,
      sortField: query.sort?.field,
      sortDirection: query.sort?.direction,
    },
    signal,
    mock: () => {
      const { filters, sort, page, pageSize } = query
      // Agregados sobre TODO lo filtrado (búsqueda incluida), antes de
      // paginar — mismo criterio que getStockedProductsPage (P3): el
      // total tiene que reflejar el resultado filtrado, no el listado
      // completo de bajo stock.
      const sorted = filterAndSortLowStock(filters, sort)

      const total = sorted.length
      const totalPages = Math.max(1, Math.ceil(total / pageSize))
      const safePage = Math.min(Math.max(1, page), totalPages)
      const start = (safePage - 1) * pageSize

      return {
        data: sorted.slice(start, start + pageSize),
        meta: { total, page: safePage, page_size: pageSize },
      }
    },
  })

  return {
    // Mock: la solicitud abierta (replenishment.service) marca la fila, igual que
    // `openReplenishmentRequestId` del contrato.
    items: pageDTO.data.map(dto => ({
      ...stockedProductFromDTO(dto),
      openReplenishmentRequestId: getOpenReplenishmentRequestId(dto.sucursal_id, dto.producto_id),
    })),
    total: pageDTO.meta.total,
    page: pageDTO.meta.page,
    pageSize: pageDTO.meta.page_size,
  }
}

// Exportar (tarea transversal): TODO lo que matchea filtros, sin
// paginar, hasta MAX_EXPORT_ROWS.
export async function exportLowStock(
  filters: LowStockQueryFilters,
  sort?: { field: LowStockSortField; direction: 'asc' | 'desc' }
): Promise<ExportResult<StockedInventoryItem>> {
  if (isHttpService('stock')) return getAllStockFromWire(filters, true, sort)
  if (isHttpService('products')) return { items: [], truncated: false }
  return httpClient.request<ExportResult<StockedInventoryItem>>({
    method: 'GET',
    path: '/products/low-stock/export',
    params: { empresaId: filters.empresaId, branchId: filters.branchId, search: filters.search },
    mock: () => {
      const sorted = filterAndSortLowStock(filters, sort)
      const truncated = sorted.length > MAX_EXPORT_ROWS
      const items = sorted.slice(0, MAX_EXPORT_ROWS).map(stockedProductFromDTO)

      return { items, truncated }
    },
  })
}

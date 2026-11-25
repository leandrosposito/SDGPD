import type { ClientAccount } from '@/shared/types/client.types'
import type { PageQuery, PageResult, ExportResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import {
  clientSchema,
  clientPageSchema,
  clientSearchResultSchema,
  DEFAULT_SEARCH_LIMIT,
  MAX_SEARCH_LIMIT,
  type Client as ClientWire,
} from '@sdgpd/contracts'
import { httpClient, isHttpService } from '@/shared/api/httpClient'
import { ApiError } from '@/shared/api/ApiError'
import { asClientId, type ClientId } from '@/shared/types/ids.types'
import { moneyFromWire, moneyToWire } from '@/shared/utils/money'
import type { ClientAccountDTO, ClientsPageDTO } from './dto'
import { clientFromDTO, clientToDTO, clientFormInputToDTO, type ClientFormInput } from './mapper'
import type { ClientsQueryFilters, ClientsSortField } from './clients.types'
import { listClients, findClient, addClient, replaceClient } from './clients.store'

// ============================================================
// DIRECTORIO DE CLIENTES — paginado server-side (Tanda 3d). Los
// filtros de zona/vendedor/estado, que antes corrían en memoria en
// ClientsPage.tsx#filteredClients, pasan acá.
//
// BE-3: con 'clients' en VITE_HTTP_SERVICES el wire es el de
// @sdgpd/contracts (camelCase, sin empresaId: el tenant sale de la sesion,
// ADR-BE-002; limite de credito en Money; lista de precios por id), validado
// con su schema. El backend solo sirve el MAESTRO del cliente, sin
// transacciones ni campos derivados de la cuenta corriente (saldo, deuda,
// dias vencido, estado): llegan con BE-9, asi que hasta entonces valen
// cero y el estado es 'al-dia'. Cuentas Corrientes y Clientes Morosos
// (clients.accounts.ts / clients.overdue.ts) siguen leyendo el store mock.
// El mapper y el dto.ts son solo del mock.
// ============================================================

const NO_MOCK = (): never => {
  throw new Error('clients: el mock no aplica con el service por http.')
}

function clientFromWire(wire: ClientWire): ClientAccount {
  return {
    id: asClientId(wire.id),
    clientName: wire.clientName,
    cuit: wire.cuit,
    address: wire.address,
    phone: wire.phone,
    zone: wire.zone,
    sellerName: wire.sellerName,
    creditLimit: moneyFromWire(wire.creditLimit),
    priceListId: wire.priceListId,
    saleCondition: wire.saleCondition,
    tradeName: wire.tradeName,
    ivaCondition: wire.ivaCondition,
    email: wire.email,
    googleMapsLink: wire.googleMapsLink,
    deliveryAddressSameAsFiscal: wire.deliveryAddressSameAsFiscal,
    deliveryAddress: wire.deliveryAddress,
    deliveryReferences: wire.deliveryReferences,
    businessCategory: wire.businessCategory,
    notes: wire.notes,
    isActive: wire.isActive,
    totalDebit: 0,
    totalCredit: 0,
    currentBalance: 0,
    daysOverdue: 0,
    status: 'al-dia',
    transactions: [],
    version: wire.version,
  }
}

// Campos de alta/edicion en forma de wire. El estado (isActive) NO viaja: cambia con
// activate/deactivate (ver applyActiveOnWire).
function clientWireFields(input: ClientFormInput) {
  return {
    clientName: input.clientName,
    cuit: input.cuit,
    priceListId: input.priceListId,
    tradeName: input.tradeName,
    address: input.address,
    phone: input.phone,
    email: input.email,
    zone: input.zone,
    sellerName: input.sellerName,
    creditLimit: moneyToWire(input.creditLimit),
    saleCondition: input.saleCondition,
    ivaCondition: input.ivaCondition,
    googleMapsLink: input.googleMapsLink,
    deliveryAddressSameAsFiscal: input.deliveryAddressSameAsFiscal,
    deliveryAddress: input.deliveryAddress,
    deliveryReferences: input.deliveryReferences,
    businessCategory: input.businessCategory,
    notes: input.notes,
  }
}

interface ClientsWirePageQuery {
  search?: string
  zone?: string
  page: number
  pageSize: number
  sortDirection?: 'asc' | 'desc'
}

// Filtros del Directorio que el backend NO tiene (lista blanca del contrato):
// - `seller`: no esta en la lista blanca de GET /clients, no se aplica con 'clients' por http.
// - `status` (al-dia/con-deuda): sale de la cuenta corriente (BE-9). Hasta entonces todo cliente
//   esta 'al-dia', asi que 'con-deuda' no encuentra a nadie.
function hasNoMatchesOnWire(filters: ClientsQueryFilters): boolean {
  return filters.status === 'con-deuda'
}

async function fetchClientsWirePage(query: ClientsWirePageQuery, signal?: AbortSignal) {
  const raw = await httpClient.request<unknown>({
    method: 'GET',
    path: 'clients',
    service: 'clients',
    params: {
      search: query.search?.trim() || undefined,
      zone: query.zone || undefined,
      page: query.page,
      pageSize: query.pageSize,
      sortField: 'clientName',
      sortDirection: query.sortDirection,
    },
    signal,
    mock: NO_MOCK,
  })
  return clientPageSchema.parse(raw)
}

// Todo lo de la empresa para selectores y exportacion: recorre las paginas (tope de 100 por
// pagina, ADR-BE-004) hasta MAX_EXPORT_ROWS. Los selectores nuevos usan searchClients (ADR-016) y
// la exportacion por job llega en BE-10.
async function fetchAllClientsFromWire(
  filters: Pick<ClientsQueryFilters, 'search' | 'zone'>,
  sortDirection: 'asc' | 'desc' | undefined,
  signal?: AbortSignal
): Promise<{ items: ClientAccount[]; truncated: boolean }> {
  const items: ClientAccount[] = []
  for (let page = 1; items.length < MAX_EXPORT_ROWS; page++) {
    const result = await fetchClientsWirePage(
      { ...filters, page, pageSize: 100, sortDirection },
      signal
    )
    items.push(...result.items.map(clientFromWire))
    if (items.length >= result.total || result.items.length === 0)
      return { items, truncated: false }
  }
  return { items: items.slice(0, MAX_EXPORT_ROWS), truncated: true }
}

// Cambia el estado de un cliente en el backend (POST /clients/{id}/activate|deactivate, con la
// version leida). Devuelve el cliente ya con su version nueva.
async function setClientActiveOnWire(
  id: string,
  isActive: boolean,
  version: number | undefined
): Promise<ClientAccount> {
  const raw = await httpClient.request<unknown>({
    method: 'POST',
    path: `clients/${id}/${isActive ? 'activate' : 'deactivate'}`,
    service: 'clients',
    body: { version },
    idempotencyKey: crypto.randomUUID(),
    mock: NO_MOCK,
  })
  return clientFromWire(clientSchema.parse(raw))
}

function matchesDirectoryFilters(client: ClientAccount, filters: ClientsQueryFilters): boolean {
  const search = filters.search?.trim().toLowerCase()
  const matchesSearch =
    !search || client.clientName.toLowerCase().includes(search) || client.cuit.includes(search)
  const matchesZone = !filters.zone || client.zone === filters.zone
  const matchesSeller = !filters.seller || client.sellerName === filters.seller
  const matchesStatus = !filters.status || client.status === filters.status
  return matchesSearch && matchesZone && matchesSeller && matchesStatus
}

function resolveMockClientsPage(
  query: PageQuery<ClientsQueryFilters, ClientsSortField>
): ClientsPageDTO {
  const inScope = listClients().filter(c => matchesDirectoryFilters(c, query.filters))
  const sorted = [...inScope].sort((a, b) => {
    const cmp = a.clientName.localeCompare(b.clientName)
    return query.sort?.direction === 'desc' ? -cmp : cmp
  })

  const total = sorted.length
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize))
  const safePage = Math.min(Math.max(1, query.page), totalPages)
  const start = (safePage - 1) * query.pageSize

  return {
    data: sorted.slice(start, start + query.pageSize).map(clientToDTO),
    meta: { total, page: safePage, page_size: query.pageSize },
  }
}

export async function getClientsPage(
  query: PageQuery<ClientsQueryFilters, ClientsSortField>,
  signal?: AbortSignal
): Promise<PageResult<ClientAccount>> {
  if (isHttpService('clients')) {
    if (hasNoMatchesOnWire(query.filters)) {
      return { items: [], total: 0, page: 1, pageSize: query.pageSize }
    }
    const result = await fetchClientsWirePage(
      {
        search: query.filters.search,
        zone: query.filters.zone,
        page: query.page,
        pageSize: query.pageSize,
        sortDirection: query.sort?.direction,
      },
      signal
    )
    return {
      items: result.items.map(clientFromWire),
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
    }
  }
  const pageDTO = await httpClient.request<ClientsPageDTO>({
    method: 'GET',
    path: '/clients',
    params: {
      empresaId: query.filters.empresaId,
      search: query.filters.search,
      zone: query.filters.zone,
      seller: query.filters.seller,
      status: query.filters.status,
      page: query.page,
      pageSize: query.pageSize,
    },
    signal,
    mock: () => resolveMockClientsPage(query),
  })

  return {
    items: pageDTO.data.map(clientFromDTO),
    total: pageDTO.meta.total,
    page: pageDTO.meta.page,
    pageSize: pageDTO.meta.page_size,
  }
}

// Exportar Directorio de Clientes (mismo patron que exportClientAccounts,
// mas abajo): reusa matchesDirectoryFilters, no duplica el filtro.
export async function exportClients(
  filters: ClientsQueryFilters,
  sort?: { field: ClientsSortField; direction: 'asc' | 'desc' }
): Promise<ExportResult<ClientAccount>> {
  if (isHttpService('clients')) {
    if (hasNoMatchesOnWire(filters)) return { items: [], truncated: false }
    return fetchAllClientsFromWire(filters, sort?.direction)
  }
  return httpClient.request<ExportResult<ClientAccount>>({
    method: 'GET',
    path: '/clients/export',
    params: {
      empresaId: filters.empresaId,
      search: filters.search,
      zone: filters.zone,
      seller: filters.seller,
      status: filters.status,
    },
    mock: () => {
      const inScope = listClients().filter(c => matchesDirectoryFilters(c, filters))
      const sorted = [...inScope].sort((a, b) => {
        const cmp = a.clientName.localeCompare(b.clientName)
        return sort?.direction === 'desc' ? -cmp : cmp
      })
      const truncated = sorted.length > MAX_EXPORT_ROWS
      const items = sorted.slice(0, MAX_EXPORT_ROWS)
      return { items: structuredClone(items), truncated }
    },
  })
}

// Catalogo completo, sin paginar (Tanda 5, ADR-006/AUDIT_4_IDS_RELACIONES.md
// hallazgo ALTO #1). Sigue existiendo para quien necesite TODO el catalogo (hoy
// solo lo ejercita v17-clientes-inactivos.mjs): ningun selector lo usa desde BE-3,
// que pasaron a searchClients (busqueda acotada, ADR-016). No usar para ninguna
// vista de exhibicion de listado — para eso esta getClientsPage, que si pagina server-side.
export async function fetchClientsCatalog(
  empresaId: string,
  signal?: AbortSignal
): Promise<ClientAccount[]> {
  if (isHttpService('clients')) {
    return (await fetchAllClientsFromWire({}, undefined, signal)).items
  }
  return httpClient.request<ClientAccount[]>({
    method: 'GET',
    path: '/clients/catalog',
    params: { empresaId },
    signal,
    mock: () => structuredClone(listClients()),
  })
}

// ADR-016 (punto 2): la busqueda acotada que reemplaza al "catalogo completo" en el selector
// de cliente del alta de pedido. Ordenada por razon social y con tope de resultados
// (MAX_SEARCH_LIMIT = 50). `isActive` es parametro a proposito: el alta de pedido pide 'true'
// (un cliente dado de baja no recibe pedidos nuevos, ADR-015), una pantalla de administracion
// puede pedir todos.
export interface ClientSearchParams {
  q?: string
  isActive?: boolean
  limit?: number
}

export async function searchClients(
  empresaId: string,
  query: ClientSearchParams,
  signal?: AbortSignal
): Promise<ClientAccount[]> {
  const limit = Math.min(query.limit ?? DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT)
  if (isHttpService('clients')) {
    const raw = await httpClient.request<unknown>({
      method: 'GET',
      path: 'clients/search',
      service: 'clients',
      params: { q: query.q?.trim() || undefined, isActive: query.isActive, limit },
      signal,
      mock: NO_MOCK,
    })
    return clientSearchResultSchema.parse(raw).items.map(clientFromWire)
  }
  return httpClient.request<ClientAccount[]>({
    method: 'GET',
    path: '/clients/search',
    params: { empresaId, q: query.q, isActive: query.isActive, limit },
    signal,
    mock: () => {
      const q = query.q?.trim().toLowerCase()
      return structuredClone(
        listClients()
          .filter(
            c =>
              (query.isActive === undefined || c.isActive === query.isActive) &&
              (!q || c.clientName.toLowerCase().includes(q) || c.cuit.toLowerCase().includes(q))
          )
          .sort((a, b) => a.clientName.localeCompare(b.clientName) || a.id.localeCompare(b.id))
          .slice(0, limit)
      )
    },
  })
}

// Lookup de UN cliente por id (Tanda 17, ADR-015 punto 4): lo usa
// orders.service.ts#createOrder del lado del servidor para validar
// existencia y estado del cliente sin traer el catalogo entero — a
// proposito NO reusa fetchClientsCatalog, que es exactamente la deuda
// de ADR-016 (catalogo completo sin limite dentro de otro request).
// null = 404 (no existe en esta empresa); cualquier otro error se
// propaga.
export async function getClientById(
  empresaId: string,
  clientId: ClientId,
  signal?: AbortSignal
): Promise<ClientAccount | null> {
  try {
    if (isHttpService('clients')) {
      const raw = await httpClient.request<unknown>({
        method: 'GET',
        path: `clients/${clientId}`,
        service: 'clients',
        signal,
        mock: NO_MOCK,
      })
      return clientFromWire(clientSchema.parse(raw))
    }
    const dto = await httpClient.request<ClientAccountDTO>({
      method: 'GET',
      path: `/clients/${clientId}`,
      params: { empresaId },
      signal,
      mock: () => {
        const client = findClient(clientId)
        if (!client) throw new ApiError(404, 'CLIENT_ERROR', 'El cliente no existe.')
        return clientToDTO(client)
      },
    })
    return clientFromDTO(dto)
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

export async function createClient(
  empresaId: string,
  input: ClientFormInput,
  // BE-3: todo POST lleva Idempotency-Key (ADR-BE-005). Sin clave del formulario, una por llamada.
  idempotencyKey: string = crypto.randomUUID()
): Promise<ClientAccount> {
  if (isHttpService('clients')) {
    const raw = await httpClient.request<unknown>({
      method: 'POST',
      path: 'clients',
      service: 'clients',
      body: clientWireFields(input),
      idempotencyKey,
      mock: NO_MOCK,
    })
    const created = clientFromWire(clientSchema.parse(raw))
    // El alta siempre nace activa: si el formulario la pidio inactiva, va por su endpoint.
    return input.isActive ? created : setClientActiveOnWire(created.id, false, created.version)
  }
  const dto = await httpClient.request<ClientAccountDTO>({
    method: 'POST',
    path: '/clients',
    body: { empresaId, ...clientFormInputToDTO(input) },
    mock: () => {
      const newClient: ClientAccount = {
        ...input,
        id: asClientId(`cli-${Date.now()}`),
        totalDebit: 0,
        totalCredit: 0,
        currentBalance: 0,
        daysOverdue: 0,
        status: 'al-dia',
        transactions: [],
      }
      addClient(newClient)
      return clientToDTO(newClient)
    },
  })
  return clientFromDTO(dto)
}

export async function updateClient(
  empresaId: string,
  id: string,
  input: ClientFormInput,
  // BE-3: la version que leyo el formulario (409 version-conflict si cambio). Solo la usa http.
  version?: number
): Promise<ClientAccount> {
  if (isHttpService('clients')) {
    const raw = await httpClient.request<unknown>({
      method: 'PUT',
      path: `clients/${id}`,
      service: 'clients',
      body: { ...clientWireFields(input), version },
      idempotencyKey: crypto.randomUUID(),
      mock: NO_MOCK,
    })
    const updated = clientFromWire(clientSchema.parse(raw))
    // El PUT no cambia el estado: si el formulario pidio otro, va por su endpoint.
    if (updated.isActive === input.isActive) return updated
    return setClientActiveOnWire(id, input.isActive, updated.version)
  }
  const dto = await httpClient.request<ClientAccountDTO>({
    method: 'PUT',
    path: `/clients/${id}`,
    body: { empresaId, ...clientFormInputToDTO(input) },
    mock: () => {
      const existing = findClient(id)
      if (!existing)
        throw new ApiError(404, 'CLIENT_ERROR', 'El cliente que intenta editar ya no existe.')

      const updated: ClientAccount = { ...existing, ...input }
      replaceClient(id, updated)
      return clientToDTO(updated)
    },
  })
  return clientFromDTO(dto)
}

import { useEffect, useState, useMemo, type FC } from 'react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import type { ClientAccount } from '@/shared/types/client.types'
import { moneyToNumber } from '@/shared/utils/money'
import { CLIENT_ACCOUNT_STATUS_LABEL, isClientAccountStatus } from './clientStatusLabels'
import {
  getClientsPage,
  createClient,
  updateClient,
  exportClients,
  type ClientFormInput,
  type ClientsQueryFilters,
} from './api/clients.service'
import type { ExportColumn } from '@/shared/components/ui/ExportButton'
import { usePagedQuery } from '@/shared/hooks/usePagedQuery'
import { cachedQueryKey } from '@/shared/api/queryKeys'
import { useUrlListState } from '@/shared/hooks/useUrlListState'
import { useSessionStore } from '@/shared/state/useSessionStore'
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue'
import { Pagination } from '@/shared/components/ui/Pagination'
import { ErrorBoundary } from '@/shared/components/ui/ErrorBoundary'
import { ErrorState } from '@/shared/components/ui/ErrorState'
import { LoadingState } from '@/shared/components/ui/LoadingState'
import { FetchingOverlay } from '@/shared/components/ui/FetchingOverlay'
import { ClientActionBar } from './components/ClientActionBar'
import { ClientFilters } from './components/ClientFilters'
import { ClientPortfolioView } from './components/ClientPortfolioView'
import { ClientDirectoryTable } from './components/ClientDirectoryTable'
import { ClientAccountsTable } from './components/ClientAccountsTable'
import { ClientOverdueTable } from './components/ClientOverdueTable'
import { ClientDetailPanel } from './components/ClientDetailPanel'
import { CreateClientModal } from './components/create-client/CreateClientModal'
import { ENABLED_MODULES } from '@/shared/config/modulesConfig'
import './ClientsPage.css'

// ============================================================
// ClientsPage — Main Clients Module Container (Tanda 3d de
// escalabilidad: el Directorio de Contacto migró de useCachedQuery +
// filtrado en memoria a usePagedQuery server-side).
//
// Las 3 pestañas se autoconsultan contra el contrato de paginación
// server-side (ver ClientDirectoryTable/ClientAccountsTable/
// ClientOverdueTable) — reciben `search` ya debounced (M6), no el
// array completo. Zona/vendedor/estado del filtro superior siguen
// aplicando SOLO al Directorio (decisión ya vigente antes de esta
// tanda, ver DECISIONES_TECNICAS.md): Cuentas Corrientes/Clientes
// Morosos no los soportan en su contrato paginado.
// ============================================================

type ActiveTab = 'portfolio' | 'directory' | 'accounts' | 'overdue'

// M6: debounce generico (useDebouncedValue) para no disparar un fetch
// por tecla contra un dataset de decenas de miles de cuentas. Vive en
// ClientsPage (no dentro de cada tab) porque las dos tabs paginadas
// comparten el mismo input de busqueda de arriba — un solo debounce,
// no uno por tab.
const SEARCH_DEBOUNCE_MS = 300

const TAB_VALUES: readonly ActiveTab[] = ['portfolio', 'directory', 'accounts', 'overdue']

function isActiveTab(value: string | undefined): value is ActiveTab {
  return TAB_VALUES.includes(value as ActiveTab)
}

const directoryExportColumns: ExportColumn<ClientAccount>[] = [
  { header: 'Razon Social', accessor: c => c.clientName },
  { header: 'CUIT', accessor: c => c.cuit },
  { header: 'Direccion', accessor: c => c.address },
  { header: 'Telefono', accessor: c => c.phone },
  { header: 'Zona', accessor: c => c.zone },
  { header: 'Vendedor', accessor: c => c.sellerName },
  { header: 'Limite de Credito', accessor: c => moneyToNumber(c.creditLimit) },
  { header: 'Saldo Actual', accessor: c => c.currentBalance },
  { header: 'Estado', accessor: c => CLIENT_ACCOUNT_STATUS_LABEL[c.status] },
  // Tanda 18: mismo dato que la columna "Activo" del Directorio
  // (ClientDirectoryTable) — el archivo exportado coincide con lo que
  // se ve en pantalla (ADR-004).
  { header: 'Activo', accessor: c => (c.isActive ? 'Activo' : 'Inactivo') },
]

export const ClientsPage: FC = () => {
  const empresaId = useSessionStore(s => s.session?.company.id)
  const queryClient = useQueryClient()
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<ClientAccount | null>(null)
  const [selectedClient, setSelectedClient] = useState<ClientAccount | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)

  // Tanda 4 (corrida completa, A13): tab activa, busqueda/zona/vendedor/
  // estado (compartidos por las 3 tabs, ver comentario de cabecera) y la
  // pagina del Directorio viven en la URL, sin prefijo — es el filtro
  // "principal" de la pagina. Cuentas Corrientes/Morosos tienen su
  // propia pagina prefijada (`acc_`/`over_`) en sus propios componentes,
  // pero comparten esta misma busqueda via prop `search`, igual que antes.
  const urlState = useUrlListState<never, 'q' | 'zone' | 'seller' | 'status' | 'tab'>({
    filterKeys: ['q', 'zone', 'seller', 'status', 'tab'],
  })

  const defaultTab: ActiveTab = ENABLED_MODULES.orders ? 'directory' : 'portfolio'
  const requestedTab = urlState.filters.tab
  const isAvailableTab =
    requestedTab === 'directory' ||
    (ENABLED_MODULES.orders
      ? requestedTab === 'accounts' || requestedTab === 'overdue'
      : requestedTab === 'portfolio')
  const activeTab: ActiveTab = isActiveTab(requestedTab) && isAvailableTab
    ? requestedTab
    : defaultTab
  const setActiveTab = (tab: ActiveTab) =>
    urlState.setFilter('tab', tab === defaultTab ? undefined : tab)

  const [searchQuery, setSearchQuery] = useState(urlState.filters.q ?? '')
  const debouncedSearchQuery = useDebouncedValue(searchQuery, SEARCH_DEBOUNCE_MS)

  useEffect(() => {
    const current = urlState.filters.q ?? ''
    if (debouncedSearchQuery !== current) {
      urlState.setFilter('q', debouncedSearchQuery || undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo debe reaccionar al valor debounceado
  }, [debouncedSearchQuery])

  // V3 de VERIFICACION_CORRIDA_COMPLETA.md: si la URL cambia externamente
  // (back/forward del navegador) mientras el componente sigue montado,
  // el input debe reflejarlo — sin este efecto quedaba mostrando texto
  // viejo aunque el listado ya se hubiera re-filtrado segun la URL real.
  useEffect(() => {
    // Microtask (mismo patron ya usado en ReprogramarModal/AlertsBell/
    // RegistrarEntregaModal) para no disparar setState sincronico en
    // el cuerpo del efecto.
    Promise.resolve().then(() => setSearchQuery(urlState.filters.q ?? ''))
  }, [urlState.filters.q])

  const zone = urlState.filters.zone ?? ''
  const setZone = (value: string) => urlState.setFilter('zone', value || undefined)
  const seller = urlState.filters.seller ?? ''
  const setSeller = (value: string) => urlState.setFilter('seller', value || undefined)
  const status = urlState.filters.status ?? ''
  const setStatus = (value: string) => urlState.setFilter('status', value || undefined)

  // Directorio de Clientes (Tanda 3d): usePagedQuery server-side,
  // reemplaza al useCachedQuery + filtrado en memoria de Tanda 2.5.
  // Los filtros de zona/vendedor/estado, que antes corrian en memoria
  // acá (filteredClients), pasan al service — igual que la busqueda,
  // ahora debounced (antes el Directorio no debounceaba: filtrar en
  // memoria era instantaneo, pero ahora dispara una consulta real).
  const directoryFilters: ClientsQueryFilters = useMemo(
    () => ({
      empresaId: empresaId ?? '',
      search: urlState.filters.q || undefined,
      zone: urlState.filters.zone || undefined,
      seller: urlState.filters.seller || undefined,
      // Un valor que no es un codigo de estado (un link viejo con 'Al dia') se trata como sin filtro.
      status: isClientAccountStatus(urlState.filters.status) ? urlState.filters.status : undefined,
    }),
    [
      empresaId,
      urlState.filters.q,
      urlState.filters.zone,
      urlState.filters.seller,
      urlState.filters.status,
    ]
  )

  const {
    items: clients,
    page,
    pageSize,
    totalItems,
    totalPages,
    isLoading,
    isFetching,
    error,
    setPage,
    setPageSize,
    refetch,
  } = usePagedQuery(getClientsPage, directoryFilters, {
    enabled: Boolean(empresaId),
    page: urlState.page,
    onPageChange: urlState.setPage,
  })

  useEffect(() => {
    if (error) toast.error('No se pudo cargar el listado de clientes.')
  }, [error])

  // RF-CLI-001: Alta / Modificacion de cliente contra el service nuevo
  // (persiste en memoria durante la sesion, ver modules/clients/api/clients.service.ts).
  // P10 (DECISIONES_TECNICAS.md): tras guardar se vuelve a pedir la
  // pagina vigente del Directorio (refetch), en vez de la invalidacion
  // de useCachedQuery que usaba Tanda 2.5 — mismo criterio que el
  // resto de los listados ya migrados a usePagedQuery.
  //
  // Tanda 17 (ADR-015 punto 5): ademas invalida el cache de clientes que
  // usa el alta/detalle de pedidos — sin esto, dar de baja un cliente y abrir
  // "Nuevo Pedido" enseguida seguia ofreciendolo con el isActive viejo.
  // BE-3 (ADR-016): ya no hay catalogo completo; son la busqueda del selector
  // ('clients-search') y el lookup por id del detalle ('client-by-id').
  const handleSaveClient = async (input: ClientFormInput, clientId?: string) => {
    if (!empresaId) throw new Error('Todavia no hay una sesion activa.')
    const saved = clientId
      ? await updateClient(
          empresaId,
          clientId,
          input,
          clients.find(c => c.id === clientId)?.version
        )
      : await createClient(empresaId, input)
    if (selectedClient?.id === saved.id) {
      setSelectedClient(saved)
    }
    refetch()
    for (const queryName of ['clients-search', 'client-by-id']) {
      void queryClient.invalidateQueries({ queryKey: cachedQueryKey({ queryName, empresaId }) })
    }
    return saved
  }

  return (
    <div className="clients-page page-enter">
      <header className="page-header" style={{ alignItems: 'flex-start' }}>
        <div>
          <h2 className="page-header__title">Clientes</h2>
          <p className="page-header__subtitle">
            {ENABLED_MODULES.orders
              ? 'Directorio comercial y gestion de cuentas corrientes'
              : 'Fichas de clientes, proyectos vinculados, contratos y cobros'}
          </p>
        </div>
        <ClientActionBar
          onNewClient={() => {
            setEditingClient(null)
            setIsCreateModalOpen(true)
          }}
          exportColumns={directoryExportColumns}
          exportRows={() => exportClients(directoryFilters)}
        />
      </header>

      <ClientFilters
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        zone={zone}
        onZoneChange={setZone}
        seller={seller}
        onSellerChange={setSeller}
        status={status}
        onStatusChange={setStatus}
      />

      {ENABLED_MODULES.orders && (
        <div className="client-tabs">
          <button
            className={`client-tab ${activeTab === 'directory' ? 'active' : ''}`}
            onClick={() => setActiveTab('directory')}
          >
            Directorio de Contacto
          </button>
          <button
            className={`client-tab ${activeTab === 'accounts' ? 'active' : ''}`}
            onClick={() => setActiveTab('accounts')}
          >
            Cuentas Corrientes
          </button>
          <button
            className={`client-tab ${activeTab === 'overdue' ? 'active' : ''}`}
            onClick={() => setActiveTab('overdue')}
          >
            Clientes Morosos
          </button>
        </div>
      )}
      {!ENABLED_MODULES.orders && (
        <div className="client-tabs client-tabs--demo" aria-label="Vista de clientes">
          <button
            type="button"
            className={`client-tab ${activeTab === 'portfolio' ? 'active' : ''}`}
            aria-pressed={activeTab === 'portfolio'}
            onClick={() => setActiveTab('portfolio')}
          >
            Cartera comercial
          </button>
          <button
            type="button"
            className={`client-tab ${activeTab === 'directory' ? 'active' : ''}`}
            aria-pressed={activeTab === 'directory'}
            onClick={() => setActiveTab('directory')}
          >
            Directorio
          </button>
        </div>
      )}

      <div className="clients-page__content mt-4">
        {(activeTab === 'directory' || activeTab === 'portfolio') &&
          (!empresaId || isLoading ? (
            <LoadingState message="Cargando directorio de clientes..." />
          ) : error ? (
            <ErrorState message="No se pudo cargar el directorio de clientes." onRetry={refetch} />
          ) : (
            <ErrorBoundary
              fallbackTitle="No se pudo mostrar el directorio de clientes."
              fallbackMessage="Intenta de nuevo o volve al inicio."
            >
              <FetchingOverlay isFetching={isFetching}>
                {activeTab === 'portfolio' && !ENABLED_MODULES.orders ? (
                  <ClientPortfolioView
                    clients={clients}
                    onViewClient={client => {
                      setSelectedClient(client)
                      setIsDetailOpen(true)
                    }}
                  />
                ) : (
                  <ClientDirectoryTable
                    clients={clients}
                    onViewClient={client => {
                      setSelectedClient(client)
                      setIsDetailOpen(true)
                    }}
                    onEditClient={client => {
                      setEditingClient(client)
                      setIsCreateModalOpen(true)
                    }}
                  />
                )}
              </FetchingOverlay>
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                totalItems={totalItems}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </ErrorBoundary>
          ))}
        {ENABLED_MODULES.orders && activeTab === 'accounts' && (
          <ClientAccountsTable search={debouncedSearchQuery} />
        )}
        {ENABLED_MODULES.orders && activeTab === 'overdue' && (
          <ClientOverdueTable search={debouncedSearchQuery} />
        )}
      </div>

      <CreateClientModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false)
          setEditingClient(null)
        }}
        client={editingClient}
        onSave={handleSaveClient}
      />

      <ClientDetailPanel
        client={selectedClient}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        onEdit={client => {
          setIsDetailOpen(false)
          setEditingClient(client)
          setIsCreateModalOpen(true)
        }}
      />
    </div>
  )
}

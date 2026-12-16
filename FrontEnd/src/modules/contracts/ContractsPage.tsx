import { useEffect, useMemo, useState, type FC } from 'react'
import {
  ArrowUpRight,
  CalendarDays,
  FileSignature,
  FileText,
  LayoutGrid,
  List,
  Plus,
  Search,
} from 'lucide-react'
import { toast } from 'sonner'
import type { Contract, ContractFormInput, ContractStatus } from '@/shared/types/contract.types'
import { usePagedQuery } from '@/shared/hooks/usePagedQuery'
import { useUrlListState } from '@/shared/hooks/useUrlListState'
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue'
import { useSessionStore } from '@/shared/state/useSessionStore'
import { Table } from '@/shared/components/ui/Table'
import { Badge } from '@/shared/components/ui/Badge'
import { Pagination } from '@/shared/components/ui/Pagination'
import { ErrorBoundary } from '@/shared/components/ui/ErrorBoundary'
import { ErrorState } from '@/shared/components/ui/ErrorState'
import { LoadingState } from '@/shared/components/ui/LoadingState'
import { FetchingOverlay } from '@/shared/components/ui/FetchingOverlay'
import { ExportButton, type ExportColumn } from '@/shared/components/ui/ExportButton'
import {
  getContractsPage,
  createContract,
  updateContract,
  updateContractStatus,
  registerContractAcceptance,
  exportContracts,
  type ContractsQueryFilters,
  type ContractsSortField,
} from './api/contracts.service'
import {
  CONTRACT_BILLING_LABEL,
  CONTRACT_STATUS_META,
  CONTRACT_STATUS_ORDER,
  CONTRACT_TYPE_LABEL,
  CONTRACT_TYPE_ORDER,
  isContractStatus,
  isContractType,
} from './contractStatusLabels'
import { ContractFormModal } from './components/ContractFormModal'
import { ContractDetailPanel } from './components/ContractDetailPanel'
import { ContractDocumentModal } from './components/ContractDocumentModal'
import './ContractsPage.css'

const exportColumns: ExportColumn<Contract>[] = [
  { header: 'Número', accessor: c => c.contractNumber },
  { header: 'Título', accessor: c => c.title },
  { header: 'Cliente', accessor: c => c.clientName },
  { header: 'Proyecto', accessor: c => c.projectName ?? '' },
  { header: 'Tipo', accessor: c => CONTRACT_TYPE_LABEL[c.type] },
  { header: 'Licencia', accessor: c => c.license },
  { header: 'Moneda', accessor: c => c.currency },
  { header: 'Monto', accessor: c => c.amount },
  { header: 'Modalidad', accessor: c => CONTRACT_BILLING_LABEL[c.billingCycle] },
  { header: 'Estado', accessor: c => CONTRACT_STATUS_META[c.status].label },
  { header: 'Inicio', accessor: c => c.startDate },
  { header: 'Fin', accessor: c => c.endDate },
]

export const ContractsPage: FC = () => {
  const empresaId = useSessionStore(s => s.session?.company.id)

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingContract, setEditingContract] = useState<Contract | null>(null)
  const [selectedContract, setSelectedContract] = useState<Contract | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [isDocumentOpen, setIsDocumentOpen] = useState(false)
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards')

  const urlState = useUrlListState<ContractsSortField, 'q' | 'status' | 'type'>({
    sortFields: ['contractNumber', 'title', 'startDate', 'amount'],
    filterKeys: ['q', 'status', 'type'],
  })

  const [searchTerm, setSearchTerm] = useState(urlState.filters.q ?? '')
  const debouncedSearch = useDebouncedValue(searchTerm, 300)

  useEffect(() => {
    const current = urlState.filters.q ?? ''
    if (debouncedSearch !== current) {
      urlState.setFilter('q', debouncedSearch || undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch])

  const statusFilter = isContractStatus(urlState.filters.status) ? urlState.filters.status : ''
  const setStatusFilter = (val: string) => urlState.setFilter('status', val || undefined)

  const typeFilter = isContractType(urlState.filters.type) ? urlState.filters.type : ''
  const setTypeFilter = (val: string) => urlState.setFilter('type', val || undefined)

  const filters: ContractsQueryFilters = useMemo(
    () => ({
      empresaId: empresaId ?? '',
      search: urlState.filters.q || undefined,
      status: isContractStatus(urlState.filters.status) ? urlState.filters.status : undefined,
      type: isContractType(urlState.filters.type) ? urlState.filters.type : undefined,
    }),
    [empresaId, urlState.filters.q, urlState.filters.status, urlState.filters.type]
  )

  const {
    items: contracts,
    aggregates,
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
  } = usePagedQuery(getContractsPage, filters, {
    enabled: Boolean(empresaId),
    page: urlState.page,
    onPageChange: urlState.setPage,
    sort: urlState.sort,
    onSortChange: urlState.setSort,
  })

  useEffect(() => {
    if (error) toast.error('No se pudieron cargar los contratos.')
  }, [error])

  async function handleSaveContract(input: ContractFormInput, contractId?: string) {
    if (!empresaId) throw new Error('Sesión no disponible.')
    if (contractId) {
      const updated = await updateContract(empresaId, contractId, input)
      if (selectedContract?.id === contractId) setSelectedContract(updated)
    } else {
      await createContract(empresaId, input)
    }
    refetch()
  }

  async function handleStatusChange(contractId: string, nextStatus: ContractStatus) {
    if (!empresaId) return
    try {
      const updated = await updateContractStatus(empresaId, contractId, nextStatus)
      setSelectedContract(updated)
      toast.success(`Contrato marcado como ${CONTRACT_STATUS_META[nextStatus].label}.`)
      refetch()
    } catch {
      toast.error('No se pudo actualizar el estado del contrato.')
    }
  }

  async function handleRegisterAcceptance(
    contractId: string,
    acceptedBy: string,
    method: string,
    note?: string
  ) {
    if (!empresaId) return
    try {
      const updated = await registerContractAcceptance(
        empresaId,
        contractId,
        acceptedBy,
        method,
        note
      )
      setSelectedContract(updated)
      toast.success('Aceptación comercial registrada.')
      refetch()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo registrar la aceptación.')
    }
  }

  function openNewModal() {
    setEditingContract(null)
    setIsFormOpen(true)
  }

  function openEditModal(contract: Contract) {
    setIsDetailOpen(false)
    setEditingContract(contract)
    setIsFormOpen(true)
  }

  function openDetail(contract: Contract) {
    setSelectedContract(contract)
    setIsDetailOpen(true)
  }

  const hasAnyContracts = (aggregates?.total ?? 0) > 0

  function formatContractDate(value: string) {
    return new Date(`${value}T12:00:00`).toLocaleDateString('es-AR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  }

  return (
    <div className="innov-module-page page-enter">
      <header className="page-header">
        <div>
          <h2 className="page-header__title">Contratos</h2>
          <p className="page-header__subtitle">
            Acuerdos comerciales, licenciamiento de software libre y condiciones de entrega
          </p>
        </div>
        <div className="innov-module-actions">
          <div className="contracts-view-toggle" role="group" aria-label="Vista de contratos">
            <button
              type="button"
              className={`client-modal-btn ${viewMode === 'cards' ? 'client-modal-btn--primary' : 'client-modal-btn--outline'}`}
              onClick={() => setViewMode('cards')}
              aria-pressed={viewMode === 'cards'}
            >
              <LayoutGrid size={15} aria-hidden="true" />
              Tarjetas
            </button>
            <button
              type="button"
              className={`client-modal-btn ${viewMode === 'table' ? 'client-modal-btn--primary' : 'client-modal-btn--outline'}`}
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
            >
              <List size={15} aria-hidden="true" />
              Tabla
            </button>
          </div>
          <ExportButton
            fileNamePrefix="contratos-innov"
            columns={exportColumns}
            fetchRows={() => exportContracts(filters)}
            disabled={!hasAnyContracts}
          />
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={openNewModal}
          >
            <Plus size={16} aria-hidden="true" />
            Nuevo Contrato
          </button>
        </div>
      </header>

      <div
        className="innov-kpi-strip contracts-kpi-strip"
        role="list"
        aria-label="Resumen de contratos"
      >
        <div className="innov-kpi-mini contracts-kpi" data-tone="primary" role="listitem">
          <span className="innov-kpi-mini__label">Total Contratos</span>
          <span className="innov-kpi-mini__value">{aggregates?.total ?? 0}</span>
        </div>
        <div className="innov-kpi-mini contracts-kpi" data-tone="success" role="listitem">
          <span className="innov-kpi-mini__label">Vigentes / Firmados</span>
          <span className="innov-kpi-mini__value">{aggregates?.activeOrSigned ?? 0}</span>
        </div>
        <div className="innov-kpi-mini contracts-kpi" data-tone="info" role="listitem">
          <span className="innov-kpi-mini__label">Borrador / Enviados</span>
          <span className="innov-kpi-mini__value">{aggregates?.pendingSignature ?? 0}</span>
        </div>
        <div className="innov-kpi-mini contracts-kpi" data-tone="muted" role="listitem">
          <span className="innov-kpi-mini__label">Finalizados</span>
          <span className="innov-kpi-mini__value">{aggregates?.completed ?? 0}</span>
        </div>
      </div>

      <div className="innov-filters-bar">
        <div className="innov-filters-bar__search">
          <Search size={16} className="innov-filters-bar__icon" aria-hidden="true" />
          <input
            type="text"
            className="innov-filters-bar__input"
            placeholder="Buscar por número, título, cliente o proyecto..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>
        <select
          className="innov-filters-bar__select"
          aria-label="Filtrar por tipo de contrato"
          value={typeFilter}
          onChange={e => setTypeFilter(e.target.value)}
        >
          <option value="">Todos los tipos</option>
          {CONTRACT_TYPE_ORDER.map(t => (
            <option key={t} value={t}>
              {CONTRACT_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        <select
          className="innov-filters-bar__select"
          aria-label="Filtrar por estado"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
        >
          <option value="">Todos los estados</option>
          {CONTRACT_STATUS_ORDER.map(s => (
            <option key={s} value={s}>
              {CONTRACT_STATUS_META[s].label}
            </option>
          ))}
        </select>
      </div>

      {!empresaId || isLoading ? (
        <LoadingState message="Cargando contratos..." />
      ) : error ? (
        <ErrorState message="No se pudieron cargar los contratos." onRetry={refetch} />
      ) : !hasAnyContracts && !filters.search && !filters.status && !filters.type ? (
        <div className="innov-empty-state">
          <div className="innov-empty-state__icon" aria-hidden="true">
            <FileSignature size={24} />
          </div>
          <h3 className="innov-empty-state__title">Todavía no tenés contratos cargados</h3>
          <p className="innov-empty-state__desc">
            Registrá tus propuestas enviadas, acuerdos firmados, licencias open source y condiciones
            de pago para tener todo ordenado desde tu primer cliente.
          </p>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={openNewModal}
          >
            <Plus size={16} aria-hidden="true" />
            Crear primer contrato
          </button>
        </div>
      ) : (
        <ErrorBoundary
          fallbackTitle="Error al mostrar los contratos."
          fallbackMessage="Reintentá o volvé al inicio."
        >
          {viewMode === 'cards' ? (
            <FetchingOverlay isFetching={isFetching}>
              {contracts.length === 0 ? (
                <div className="table-empty">No hay contratos que coincidan con la búsqueda.</div>
              ) : (
                <div className="contracts-card-grid" aria-label="Contratos comerciales">
                  {contracts.map(contract => {
                    const statusMeta = CONTRACT_STATUS_META[contract.status]
                    return (
                      <article
                        key={contract.id}
                        className="contract-card"
                        data-status={contract.status}
                      >
                        <div className="contract-card__header">
                          <span className="contract-card__number">
                            <FileSignature size={16} aria-hidden="true" />
                            {contract.contractNumber}
                          </span>
                          <Badge label={statusMeta.label} variant={statusMeta.variant} />
                        </div>
                        <div className="contract-card__content">
                          <span className="contract-card__type">
                            {CONTRACT_TYPE_LABEL[contract.type]}
                          </span>
                          <h3 className="contract-card__title">{contract.title}</h3>
                          <p className="contract-card__client">{contract.clientName}</p>
                          <div className="contract-card__amount">
                            <span className="contract-card__amount-label">Monto acordado</span>
                            <span className="contract-card__amount-value">
                              {contract.currency}{' '}
                              {contract.amount.toLocaleString('es-AR', {
                                minimumFractionDigits: 0,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                            <span className="contract-card__billing">
                              {CONTRACT_BILLING_LABEL[contract.billingCycle]}
                            </span>
                          </div>
                          <div className="contract-card__dates">
                            <CalendarDays size={15} aria-hidden="true" />
                            <span>
                              {formatContractDate(contract.startDate)} —{' '}
                              {formatContractDate(contract.endDate)}
                            </span>
                          </div>
                        </div>
                        <div className="contract-card__footer">
                          <span className="contract-card__origin">
                            {contract.quoteNumber ? (
                              <>
                                <FileText size={14} aria-hidden="true" />
                                {contract.quoteNumber}
                              </>
                            ) : (
                              'Sin presupuesto asociado'
                            )}
                          </span>
                          <button
                            type="button"
                            className="contract-card__action"
                            onClick={() => openDetail(contract)}
                            aria-label={`Ver detalle de ${contract.contractNumber}`}
                          >
                            Ver contrato
                            <ArrowUpRight size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </FetchingOverlay>
          ) : (
            <FetchingOverlay isFetching={isFetching}>
              <Table
                data={contracts}
                keyExtractor={c => c.id}
                emptyMessage="No hay contratos que coincidan con la búsqueda."
                columns={[
                  {
                    header: 'Número',
                    accessor: row => (
                      <span className="font-mono text-xs">{row.contractNumber}</span>
                    ),
                  },
                  {
                    header: 'Contrato',
                    accessor: row => (
                      <div className="innov-cell-stack">
                        <span className="font-medium">{row.title}</span>
                        <span className="innov-cell-sub">{CONTRACT_TYPE_LABEL[row.type]}</span>
                      </div>
                    ),
                  },
                  {
                    header: 'Cliente',
                    accessor: 'clientName',
                  },
                  {
                    header: 'Proyecto',
                    accessor: row => row.projectName || '—',
                  },
                  {
                    header: 'Monto',
                    align: 'right',
                    accessor: row => (
                      <div className="innov-cell-stack">
                        <span>
                          {row.currency} {row.amount.toLocaleString('es-AR')}
                        </span>
                        <span className="innov-cell-sub">
                          {CONTRACT_BILLING_LABEL[row.billingCycle]}
                        </span>
                      </div>
                    ),
                  },
                  {
                    header: 'Estado',
                    accessor: row => {
                      const meta = CONTRACT_STATUS_META[row.status]
                      return <Badge label={meta.label} variant={meta.variant} />
                    },
                  },
                  {
                    header: 'Acciones',
                    align: 'right',
                    accessor: row => (
                      <button
                        type="button"
                        className="innov-row-btn"
                        onClick={() => openDetail(row)}
                      >
                        Ver detalle
                      </button>
                    ),
                  },
                ]}
              />
            </FetchingOverlay>
          )}
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </ErrorBoundary>
      )}

      <ContractFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        contract={editingContract}
        onSave={handleSaveContract}
      />

      <ContractDetailPanel
        contract={selectedContract}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        onEdit={openEditModal}
        onPrint={contract => {
          setSelectedContract(contract)
          setIsDocumentOpen(true)
        }}
        onChangeStatus={handleStatusChange}
        onRegisterAcceptance={handleRegisterAcceptance}
      />

      <ContractDocumentModal
        contract={selectedContract}
        isOpen={isDocumentOpen}
        onClose={() => setIsDocumentOpen(false)}
      />
    </div>
  )
}

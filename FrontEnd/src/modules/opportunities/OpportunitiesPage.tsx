import { useEffect, useMemo, useState, type FC } from 'react'
import { useNavigate } from 'react-router-dom'
import { Kanban, List, Plus, Search, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import type {
  Opportunity,
  OpportunityFormInput,
  OpportunityStage,
} from '@/shared/types/opportunity.types'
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
  changeOpportunityStage,
  createOpportunity,
  exportOpportunities,
  getOpportunitiesPage,
  updateOpportunity,
  type OpportunitiesQueryFilters,
  type OpportunitiesSortField,
} from './api/opportunities.service'
import {
  isOpportunityStage,
  OPPORTUNITY_STAGE_META,
  OPPORTUNITY_STAGE_ORDER,
} from './opportunityStatusLabels'
import { OpportunityFormModal } from './components/OpportunityFormModal'
import { OpportunityDetailPanel } from './components/OpportunityDetailPanel'
import '@/modules/projects/ProjectsPage.css'
import './OpportunitiesPage.css'

const exportColumns: ExportColumn<Opportunity>[] = [
  { header: 'Código', accessor: o => o.code },
  { header: 'Oportunidad', accessor: o => o.title },
  { header: 'Cliente', accessor: o => o.clientName },
  { header: 'Servicio', accessor: o => o.requestedService },
  { header: 'Moneda', accessor: o => o.currency },
  { header: 'Importe Estimado', accessor: o => o.estimatedAmount },
  { header: 'Probabilidad (%)', accessor: o => o.probability },
  { header: 'Etapa', accessor: o => OPPORTUNITY_STAGE_META[o.stage].label },
  { header: 'Próxima Acción', accessor: o => o.nextAction },
  { header: 'Seguimiento', accessor: o => o.followUpDate },
]

export const OpportunitiesPage: FC = () => {
  const navigate = useNavigate()
  const session = useSessionStore(s => s.session)
  const empresaId = session?.company.id

  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingOpp, setEditingOpp] = useState<Opportunity | null>(null)
  const [selectedOpp, setSelectedOpp] = useState<Opportunity | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)

  const urlState = useUrlListState<OpportunitiesSortField, 'q' | 'stage'>({
    sortFields: ['code', 'title', 'estimatedAmount', 'followUpDate'],
    filterKeys: ['q', 'stage'],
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

  const stageFilter = isOpportunityStage(urlState.filters.stage) ? urlState.filters.stage : ''
  const setStageFilter = (val: string) => urlState.setFilter('stage', val || undefined)

  const filters: OpportunitiesQueryFilters = useMemo(
    () => ({
      empresaId: empresaId ?? '',
      search: urlState.filters.q || undefined,
      stage: isOpportunityStage(urlState.filters.stage) ? urlState.filters.stage : undefined,
    }),
    [empresaId, urlState.filters.q, urlState.filters.stage]
  )

  const {
    items: opportunities,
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
  } = usePagedQuery(getOpportunitiesPage, filters, {
    enabled: Boolean(empresaId),
    page: urlState.page,
    onPageChange: urlState.setPage,
    pageSize: 50,
    sort: urlState.sort,
    onSortChange: urlState.setSort,
  })

  useEffect(() => {
    if (error) toast.error('No se pudieron cargar las oportunidades.')
  }, [error])

  async function handleSave(input: OpportunityFormInput, oppId?: string) {
    if (!empresaId) throw new Error('Sesión no disponible.')
    const actor = session?.fullName ?? 'INNOV'
    if (oppId) {
      const updated = await updateOpportunity(empresaId, oppId, input, actor)
      if (selectedOpp?.id === oppId) setSelectedOpp(updated)
    } else {
      await createOpportunity(empresaId, input, actor)
    }
    refetch()
  }

  async function handleStageChange(oppId: string, nextStage: OpportunityStage) {
    if (!empresaId) return
    try {
      const updated = await changeOpportunityStage(
        empresaId,
        oppId,
        nextStage,
        '',
        session?.fullName ?? 'INNOV'
      )
      setSelectedOpp(updated)
      toast.success(`Etapa cambiada a ${OPPORTUNITY_STAGE_META[nextStage].label}.`)
      refetch()
    } catch {
      toast.error('No se pudo actualizar la etapa.')
    }
  }

  function handleConvertToQuote(opp: Opportunity) {
    setIsDetailOpen(false)
    navigate(`/presupuestos?fromOpportunity=${opp.id}`)
  }

  const hasAny = (aggregates?.total ?? 0) > 0

  return (
    <div className="innov-module-page page-enter">
      <header className="page-header">
        <div>
          <h2 className="page-header__title">Oportunidades Comerciales</h2>
          <p className="page-header__subtitle">
            Embudo CRM, seguimientos y conversión directa a presupuestos
          </p>
        </div>
        <div className="innov-module-actions">
          <button
            type="button"
            className={`client-modal-btn ${viewMode === 'kanban' ? 'client-modal-btn--primary' : 'client-modal-btn--outline'}`}
            onClick={() => setViewMode('kanban')}
          >
            <Kanban size={15} aria-hidden="true" />
            Kanban
          </button>
          <button
            type="button"
            className={`client-modal-btn ${viewMode === 'table' ? 'client-modal-btn--primary' : 'client-modal-btn--outline'}`}
            onClick={() => setViewMode('table')}
          >
            <List size={15} aria-hidden="true" />
            Tabla
          </button>
          <ExportButton
            fileNamePrefix="oportunidades-innov"
            columns={exportColumns}
            fetchRows={() => exportOpportunities(filters)}
            disabled={!hasAny}
          />
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={() => {
              setEditingOpp(null)
              setIsFormOpen(true)
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Nueva Oportunidad
          </button>
        </div>
      </header>

      <div className="innov-kpi-strip">
        <div className="innov-kpi-mini">
          <span className="innov-kpi-mini__label">Abiertas</span>
          <span className="innov-kpi-mini__value">{aggregates?.openCount ?? 0}</span>
        </div>
        <div className="innov-kpi-mini">
          <span className="innov-kpi-mini__label">Ganadas / Perdidas</span>
          <span className="innov-kpi-mini__value">
            {aggregates?.wonCount ?? 0} / {aggregates?.lostCount ?? 0}
          </span>
        </div>
        <div className="innov-kpi-mini">
          <span className="innov-kpi-mini__label">Pipeline ARS</span>
          <span className="innov-kpi-mini__value">
            ${(aggregates?.pipelineArs ?? 0).toLocaleString('es-AR')}
          </span>
        </div>
        <div className="innov-kpi-mini">
          <span className="innov-kpi-mini__label">Pipeline USD</span>
          <span className="innov-kpi-mini__value">
            USD {(aggregates?.pipelineUsd ?? 0).toLocaleString('es-AR')}
          </span>
        </div>
      </div>

      <div className="innov-filters-bar">
        <div className="innov-filters-bar__search">
          <Search size={16} className="innov-filters-bar__icon" aria-hidden="true" />
          <input
            type="text"
            className="innov-filters-bar__input"
            placeholder="Buscar por código, título, cliente o servicio..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>
        <select
          className="innov-filters-bar__select"
          value={stageFilter}
          onChange={e => setStageFilter(e.target.value)}
        >
          <option value="">Todas las etapas</option>
          {OPPORTUNITY_STAGE_ORDER.map(s => (
            <option key={s} value={s}>
              {OPPORTUNITY_STAGE_META[s].label}
            </option>
          ))}
        </select>
      </div>

      {!empresaId || isLoading ? (
        <LoadingState message="Cargando oportunidades..." />
      ) : error ? (
        <ErrorState message="No se pudieron cargar las oportunidades." onRetry={refetch} />
      ) : !hasAny && !filters.search && !filters.stage ? (
        <div className="innov-empty-state">
          <div className="innov-empty-state__icon">
            <TrendingUp size={24} />
          </div>
          <h3 className="innov-empty-state__title">Sin oportunidades cargadas todavía</h3>
          <p className="innov-empty-state__desc">
            Registrá cada consulta o contacto comercial para seguir reuniones, próximos pasos y
            convertirlas en presupuestos con un clic.
          </p>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={() => {
              setEditingOpp(null)
              setIsFormOpen(true)
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Crear primera oportunidad
          </button>
        </div>
      ) : viewMode === 'kanban' ? (
        <>
          <div className="opportunities-board-intro">
            <span className="opportunities-board-intro__title">Embudo comercial</span>
            <span className="opportunities-board-intro__hint">
              Deslizá horizontalmente para recorrer todas las etapas
            </span>
          </div>
          <div className="opportunities-kanban">
            {OPPORTUNITY_STAGE_ORDER.map(st => {
              const colItems = opportunities.filter(o => o.stage === st)
              return (
                <section
                  key={st}
                  className="opportunities-col"
                  data-stage={st}
                  aria-label={OPPORTUNITY_STAGE_META[st].label}
                >
                  <header className="opportunities-col__header">
                    <div className="opportunities-col__heading">
                      <span className="opportunities-col__title">
                        {OPPORTUNITY_STAGE_META[st].label}
                      </span>
                      <span
                        className="opportunities-col__count"
                        aria-label={`${colItems.length} oportunidades`}
                      >
                        {String(colItems.length).padStart(2, '0')}
                      </span>
                    </div>
                  </header>
                  <div className="opportunities-col__cards">
                    {colItems.length === 0 ? (
                      <p className="opportunities-col__empty">Sin oportunidades en esta etapa</p>
                    ) : (
                      colItems.map(item => (
                        <button
                          key={item.id}
                          type="button"
                          className="opportunity-card"
                          onClick={() => {
                            setSelectedOpp(item)
                            setIsDetailOpen(true)
                          }}
                        >
                          <span className="opportunity-card__topline">
                            <span className="opportunity-card__code">{item.code}</span>
                            <span className="opportunity-card__probability">
                              {item.probability}%
                            </span>
                          </span>
                          <span className="opportunity-card__title">{item.title}</span>
                          <span className="opportunity-card__client">{item.clientName}</span>
                          <span className="opportunity-card__footer">
                            <span className="opportunity-card__amount">
                              {item.currency} {item.estimatedAmount.toLocaleString('es-AR')}
                            </span>
                            <span className="opportunity-card__open">Ver detalle</span>
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </section>
              )
            })}
          </div>
        </>
      ) : (
        <ErrorBoundary
          fallbackTitle="Error al mostrar oportunidades."
          fallbackMessage="Reintentá o volvé al inicio."
        >
          <FetchingOverlay isFetching={isFetching}>
            <Table
              data={opportunities}
              keyExtractor={o => o.id}
              emptyMessage="No hay oportunidades que coincidan con el filtro."
              columns={[
                {
                  header: 'Código',
                  accessor: row => <span className="font-mono text-xs">{row.code}</span>,
                },
                {
                  header: 'Oportunidad',
                  accessor: row => (
                    <div className="innov-cell-stack">
                      <span className="font-medium">{row.title}</span>
                      <span className="innov-cell-sub">{row.requestedService || 'A definir'}</span>
                    </div>
                  ),
                },
                { header: 'Cliente', accessor: 'clientName' },
                {
                  header: 'Importe',
                  align: 'right',
                  accessor: row =>
                    `${row.currency} ${row.estimatedAmount.toLocaleString('es-AR')} (${row.probability}%)`,
                },
                {
                  header: 'Etapa',
                  accessor: row => {
                    const m = OPPORTUNITY_STAGE_META[row.stage]
                    return <Badge label={m.label} variant={m.variant} />
                  },
                },
                { header: 'Seguimiento', accessor: row => row.followUpDate || '—' },
                {
                  header: 'Acciones',
                  align: 'right',
                  accessor: row => (
                    <button
                      type="button"
                      className="innov-row-btn"
                      onClick={() => {
                        setSelectedOpp(row)
                        setIsDetailOpen(true)
                      }}
                    >
                      Ver detalle
                    </button>
                  ),
                },
              ]}
            />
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
      )}

      <OpportunityFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        opportunity={editingOpp}
        onSave={handleSave}
      />

      <OpportunityDetailPanel
        opportunity={selectedOpp}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        onEdit={opp => {
          setIsDetailOpen(false)
          setEditingOpp(opp)
          setIsFormOpen(true)
        }}
        onChangeStage={handleStageChange}
        onConvertToQuote={handleConvertToQuote}
      />
    </div>
  )
}

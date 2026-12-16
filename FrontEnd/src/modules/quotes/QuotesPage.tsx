import { useEffect, useMemo, useState, type FC } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, FileSpreadsheet, LayoutGrid, List, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import type { Quote, QuoteFormInput, QuoteStatus } from '@/shared/types/quote.types'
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
import { findOpportunity } from '@/modules/opportunities/api/opportunities.store'
import {
  convertQuoteToContractAndProject,
  createQuote,
  duplicateQuote,
  exportQuotes,
  getQuotesPage,
  updateQuote,
  updateQuoteStatus,
  type QuotesQueryFilters,
  type QuotesSortField,
} from './api/quotes.service'
import { isQuoteStatus, QUOTE_STATUS_META, QUOTE_STATUS_ORDER } from './quoteStatusLabels'
import { QuoteFormModal } from './components/QuoteFormModal'
import { QuoteDetailPanel } from './components/QuoteDetailPanel'
import { QuoteDocumentModal } from './components/QuoteDocumentModal'
import '@/modules/projects/ProjectsPage.css'
import './QuotesPage.css'

const exportColumns: ExportColumn<Quote>[] = [
  { header: 'Número', accessor: q => q.quoteNumber },
  { header: 'Cliente', accessor: q => q.clientName },
  { header: 'Descripción', accessor: q => q.description },
  { header: 'Moneda', accessor: q => q.currency },
  { header: 'Total', accessor: q => q.total },
  { header: 'Estado', accessor: q => QUOTE_STATUS_META[q.status].label },
  { header: 'Emisión', accessor: q => q.issueDate },
  { header: 'Vencimiento', accessor: q => q.validUntil },
]

export const QuotesPage: FC = () => {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const session = useSessionStore(s => s.session)
  const empresaId = session?.company.id

  const fromOpportunityId = searchParams.get('fromOpportunity')
  const initialOpportunity = useMemo(
    () => (fromOpportunityId ? findOpportunity(fromOpportunityId) ?? null : null),
    [fromOpportunityId]
  )

  const [isFormOpen, setIsFormOpen] = useState(() => Boolean(initialOpportunity))
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null)
  const [selectedQuote, setSelectedQuote] = useState<Quote | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [isDocOpen, setIsDocOpen] = useState(false)
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards')

  const urlState = useUrlListState<QuotesSortField, 'q' | 'status'>({
    sortFields: ['quoteNumber', 'issueDate', 'validUntil', 'total'],
    filterKeys: ['q', 'status'],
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

  const statusFilter = isQuoteStatus(urlState.filters.status) ? urlState.filters.status : ''
  const setStatusFilter = (val: string) => urlState.setFilter('status', val || undefined)

  const filters: QuotesQueryFilters = useMemo(
    () => ({
      empresaId: empresaId ?? '',
      search: urlState.filters.q || undefined,
      status: isQuoteStatus(urlState.filters.status) ? urlState.filters.status : undefined,
    }),
    [empresaId, urlState.filters.q, urlState.filters.status]
  )

  const {
    items: quotes,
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
  } = usePagedQuery(getQuotesPage, filters, {
    enabled: Boolean(empresaId),
    page: urlState.page,
    onPageChange: urlState.setPage,
    sort: urlState.sort,
    onSortChange: urlState.setSort,
  })

  useEffect(() => {
    if (error) toast.error('No se pudieron cargar los presupuestos.')
  }, [error])

  function closeFormModal() {
    setIsFormOpen(false)
    if (fromOpportunityId) {
      const next = new URLSearchParams(searchParams)
      next.delete('fromOpportunity')
      setSearchParams(next, { replace: true })
    }
  }

  async function handleSave(input: QuoteFormInput, quoteId?: string, versionNote?: string) {
    if (!empresaId) throw new Error('Sesión no disponible.')
    if (quoteId) {
      const updated = await updateQuote(empresaId, quoteId, input, versionNote)
      if (selectedQuote?.id === quoteId) setSelectedQuote(updated)
    } else {
      await createQuote(empresaId, input)
    }
    refetch()
  }

  async function handleStatusChange(quoteId: string, nextStatus: QuoteStatus) {
    if (!empresaId) return
    try {
      const updated = await updateQuoteStatus(
        empresaId,
        quoteId,
        nextStatus,
        session?.fullName
      )
      setSelectedQuote(current =>
        current?.id === updated.id
          ? { ...current, status: updated.status, updatedAt: new Date().toISOString() }
          : current
      )
      toast.success(`Presupuesto marcado como ${QUOTE_STATUS_META[nextStatus].label}.`)
      refetch()
    } catch {
      toast.error('No se pudo actualizar el estado.')
    }
  }

  async function handleDuplicate(q: Quote) {
    if (!empresaId) return
    try {
      const copy = await duplicateQuote(empresaId, q.id)
      toast.success(`Presupuesto duplicado como ${copy.quoteNumber}.`)
      setIsDetailOpen(false)
      refetch()
    } catch {
      toast.error('No se pudo duplicar el presupuesto.')
    }
  }

  async function handleConvert(q: Quote) {
    if (!empresaId) return
    try {
      await convertQuoteToContractAndProject(empresaId, q.id)
      toast.success('Contrato y Proyecto generados desde el presupuesto.')
      refetch()
      navigate('/contratos')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo convertir el presupuesto.')
    }
  }

  const hasAny = (aggregates?.total ?? 0) > 0

  return (
    <div className="innov-module-page page-enter">
      <header className="page-header">
        <div>
          <h2 className="page-header__title">Presupuestos</h2>
          <p className="page-header__subtitle">
            Propuestas numeradas, PDF comercial y conversión directa a Contrato + Proyecto
          </p>
        </div>
        <div className="innov-module-actions">
          <div className="quotes-view-toggle" role="group" aria-label="Vista de presupuestos">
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
            fileNamePrefix="presupuestos-innov"
            columns={exportColumns}
            fetchRows={() => exportQuotes(filters)}
            disabled={!hasAny}
          />
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={() => {
              setEditingQuote(null)
              setIsFormOpen(true)
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Nuevo Presupuesto
          </button>
        </div>
      </header>

      <div className="innov-kpi-strip">
        <div className="innov-kpi-mini">
          <span className="innov-kpi-mini__label">Total</span>
          <span className="innov-kpi-mini__value">{aggregates?.total ?? 0}</span>
        </div>
        <div className="innov-kpi-mini">
          <span className="innov-kpi-mini__label">Pendientes</span>
          <span className="innov-kpi-mini__value">{aggregates?.pendingCount ?? 0}</span>
        </div>
        <div className="innov-kpi-mini">
          <span className="innov-kpi-mini__label">Aprobados</span>
          <span className="innov-kpi-mini__value">{aggregates?.approvedCount ?? 0}</span>
        </div>
        <div className="innov-kpi-mini">
          <span className="innov-kpi-mini__label">Aprobado ARS / USD</span>
          <span className="innov-kpi-mini__value" style={{ fontSize: '1.1rem' }}>
            ${(aggregates?.approvedArs ?? 0).toLocaleString('es-AR')} · USD{' '}
            {(aggregates?.approvedUsd ?? 0).toLocaleString('es-AR')}
          </span>
        </div>
      </div>

      <div className="innov-filters-bar">
        <div className="innov-filters-bar__search">
          <Search size={16} className="innov-filters-bar__icon" aria-hidden="true" />
          <input
            type="text"
            className="innov-filters-bar__input"
            placeholder="Buscar por PRE-XXX, cliente o descripción..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>
        <select
          className="innov-filters-bar__select"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
        >
          <option value="">Todos los estados</option>
          {QUOTE_STATUS_ORDER.map(s => (
            <option key={s} value={s}>
              {QUOTE_STATUS_META[s].label}
            </option>
          ))}
        </select>
      </div>

      {!empresaId || isLoading ? (
        <LoadingState message="Cargando presupuestos..." />
      ) : error ? (
        <ErrorState message="No se pudieron cargar los presupuestos." onRetry={refetch} />
      ) : !hasAny && !filters.search && !filters.status ? (
        <div className="innov-empty-state">
          <div className="innov-empty-state__icon">
            <FileSpreadsheet size={24} />
          </div>
          <h3 className="innov-empty-state__title">Todavía no tenés presupuestos</h3>
          <p className="innov-empty-state__desc">
            Creá tu primer presupuesto con conceptos, descuentos y PDF profesional. Cuando el
            cliente apruebe, lo convertís en Contrato y Proyecto en un clic.
          </p>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={() => {
              setEditingQuote(null)
              setIsFormOpen(true)
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Crear primer presupuesto
          </button>
        </div>
      ) : (
        <ErrorBoundary
          fallbackTitle="Error al mostrar presupuestos."
          fallbackMessage="Reintentá o volvé al inicio."
        >
          {viewMode === 'cards' ? (
            <FetchingOverlay isFetching={isFetching}>
              {quotes.length === 0 ? (
                <div className="table-empty">No hay presupuestos que coincidan con el filtro.</div>
              ) : (
                <div className="quotes-card-grid" aria-label="Propuestas comerciales">
                  {quotes.map(quote => {
                    const statusMeta = QUOTE_STATUS_META[quote.status]
                    return (
                      <article key={quote.id} className="quote-card" data-status={quote.status}>
                        <div className="quote-card__header">
                          <div className="quote-card__number">
                            <FileSpreadsheet size={16} aria-hidden="true" />
                            {quote.quoteNumber}
                          </div>
                          <Badge label={statusMeta.label} variant={statusMeta.variant} />
                        </div>
                        <div className="quote-card__content">
                          <h3 className="quote-card__title">
                            {quote.description || 'Propuesta comercial'}
                          </h3>
                          <p className="quote-card__client">{quote.clientName}</p>
                          <div className="quote-card__amount">
                            <span className="quote-card__amount-label">Valor de la propuesta</span>
                            <span className="quote-card__amount-value">
                              {quote.currency}{' '}
                              {quote.total.toLocaleString('es-AR', {
                                minimumFractionDigits: 0,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          </div>
                          <div className="quote-card__details">
                            <span>{quote.items.length} concepto(s)</span>
                            <span>Válido hasta {quote.validUntil || '—'}</span>
                          </div>
                        </div>
                        <div className="quote-card__footer">
                          <span className="quote-card__version">
                            Versión {quote.version} · Emitido {quote.issueDate}
                          </span>
                          <button
                            type="button"
                            className="quote-card__action"
                            onClick={() => {
                              setSelectedQuote(quote)
                              setIsDetailOpen(true)
                            }}
                            aria-label={`Ver detalle de ${quote.quoteNumber}`}
                          >
                            Ver propuesta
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
                data={quotes}
                keyExtractor={q => q.id}
                emptyMessage="No hay presupuestos que coincidan con el filtro."
                columns={[
                  {
                    header: 'Número',
                    accessor: row => <span className="font-mono text-xs">{row.quoteNumber}</span>,
                  },
                  {
                    header: 'Propuesta',
                    accessor: row => (
                      <div className="innov-cell-stack">
                        <span className="font-medium">{row.description || 'Sin título'}</span>
                        <span className="innov-cell-sub">
                          v{row.version} · {row.items.length} concepto(s)
                        </span>
                      </div>
                    ),
                  },
                  { header: 'Cliente', accessor: 'clientName' },
                  {
                    header: 'Total',
                    align: 'right',
                    accessor: row => `${row.currency} ${row.total.toLocaleString('es-AR')}`,
                  },
                  { header: 'Vence', accessor: row => row.validUntil || '—' },
                  {
                    header: 'Estado',
                    accessor: row => {
                      const m = QUOTE_STATUS_META[row.status]
                      return <Badge label={m.label} variant={m.variant} />
                    },
                  },
                  {
                    header: 'Acciones',
                    align: 'right',
                    accessor: row => (
                      <button
                        type="button"
                        className="innov-row-btn"
                        onClick={() => {
                          setSelectedQuote(row)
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

      <QuoteFormModal
        isOpen={isFormOpen}
        onClose={closeFormModal}
        quote={editingQuote}
        initialOpportunity={initialOpportunity}
        onSave={handleSave}
      />

      <QuoteDetailPanel
        quote={selectedQuote}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        onEdit={q => {
          setIsDetailOpen(false)
          setEditingQuote(q)
          setIsFormOpen(true)
        }}
        onPrint={q => {
          setSelectedQuote(q)
          setIsDocOpen(true)
        }}
        onDuplicate={q => void handleDuplicate(q)}
        onChangeStatus={handleStatusChange}
        onConvert={q => void handleConvert(q)}
      />

      <QuoteDocumentModal
        quote={selectedQuote}
        isOpen={isDocOpen}
        onClose={() => setIsDocOpen(false)}
      />
    </div>
  )
}

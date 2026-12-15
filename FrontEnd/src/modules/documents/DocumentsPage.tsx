import { useEffect, useMemo, useState, type FC } from 'react'
import { FolderArchive, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import type { DocumentFormInput, DocumentRecord } from '@/shared/types/document.types'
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
import {
  addDocumentVersion,
  createDocument,
  deleteDocument,
  getDocumentsPage,
  type DocumentsQueryFilters,
} from './api/documents.service'
import {
  DOCUMENT_CATEGORY_LABEL,
  DOCUMENT_CATEGORY_ORDER,
  DOCUMENT_ENTITY_LABEL,
  isDocumentCategory,
} from './documentLabels'
import { DocumentFormModal } from './components/DocumentFormModal'
import { DocumentDetailPanel } from './components/DocumentDetailPanel'
import '../projects/ProjectsPage.css'

export const DocumentsPage: FC = () => {
  const empresaId = useSessionStore(s => s.session?.company.id)
  const actorName = useSessionStore(s => s.session?.fullName ?? 'INNOV')

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [selectedDoc, setSelectedDoc] = useState<DocumentRecord | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)

  const urlState = useUrlListState<'code' | 'title' | 'updatedAt', 'q' | 'category'>({
    sortFields: ['code', 'title', 'updatedAt'],
    filterKeys: ['q', 'category'],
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

  const categoryFilter = isDocumentCategory(urlState.filters.category)
    ? urlState.filters.category
    : ''

  const filters: DocumentsQueryFilters = useMemo(
    () => ({
      empresaId: empresaId ?? '',
      search: urlState.filters.q || undefined,
      category: isDocumentCategory(urlState.filters.category)
        ? urlState.filters.category
        : undefined,
    }),
    [empresaId, urlState.filters.q, urlState.filters.category]
  )

  const {
    items: docs,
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
  } = usePagedQuery(getDocumentsPage, filters, {
    enabled: Boolean(empresaId),
    page: urlState.page,
    onPageChange: urlState.setPage,
    sort: urlState.sort,
    onSortChange: urlState.setSort,
  })

  useEffect(() => {
    if (error) toast.error('No se pudieron cargar los documentos.')
  }, [error])

  async function handleCreateDoc(input: DocumentFormInput) {
    if (!empresaId) throw new Error('Sesión no disponible.')
    await createDocument(empresaId, input, actorName)
    refetch()
  }

  async function handleAddVersion(
    docId: string,
    input: Pick<
      DocumentFormInput,
      'fileName' | 'mimeType' | 'sizeBytes' | 'dataUrl' | 'externalUrl' | 'note'
    >
  ) {
    if (!empresaId) return
    const updated = await addDocumentVersion(empresaId, docId, input, actorName)
    setSelectedDoc(updated)
    toast.success(`Versión v${updated.currentVersion} publicada.`)
    refetch()
  }

  async function handleDelete(docId: string) {
    if (!empresaId) return
    await deleteDocument(empresaId, docId)
    setIsDetailOpen(false)
    setSelectedDoc(null)
    toast.success('Documento eliminado.')
    refetch()
  }

  return (
    <div className="innov-module-page page-enter">
      <header className="page-header">
        <div>
          <h2 className="page-header__title">Biblioteca Documental</h2>
          <p className="page-header__subtitle">
            Adjuntos, contratos firmados, especificaciones y comprobantes con historial de versiones
          </p>
        </div>
        <div className="innov-module-actions">
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={() => setIsFormOpen(true)}
          >
            <Plus size={16} />
            Nuevo Documento
          </button>
        </div>
      </header>

      <div className="innov-kpi-strip" role="list" aria-label="Resumen documental">
        <div className="innov-kpi-mini" role="listitem">
          <span className="innov-kpi-mini__label">Total Archivos</span>
          <span className="innov-kpi-mini__value">{aggregates?.total ?? 0}</span>
        </div>
        <div className="innov-kpi-mini" role="listitem">
          <span className="innov-kpi-mini__label">Límite por archivo</span>
          <span className="innov-kpi-mini__value">2 MB</span>
        </div>
      </div>

      <div className="innov-filters-bar">
        <div className="innov-filters-bar__search">
          <Search size={16} className="innov-filters-bar__icon" aria-hidden="true" />
          <input
            type="text"
            className="innov-filters-bar__input"
            placeholder="Buscar por código, título, archivo o cliente/proyecto..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>
        <select
          className="innov-filters-bar__select"
          value={categoryFilter}
          onChange={e => urlState.setFilter('category', e.target.value || undefined)}
        >
          <option value="">Todas las categorías</option>
          {DOCUMENT_CATEGORY_ORDER.map(cat => (
            <option key={cat} value={cat}>
              {DOCUMENT_CATEGORY_LABEL[cat]}
            </option>
          ))}
        </select>
      </div>

      {!empresaId || isLoading ? (
        <LoadingState message="Cargando documentos..." />
      ) : error ? (
        <ErrorState message="No se pudieron cargar los documentos." onRetry={refetch} />
      ) : docs.length === 0 ? (
        <div className="innov-empty-card">
          <FolderArchive size={40} strokeWidth={1.5} color="var(--color-accent-light)" />
          <h3>Sin documentos archivados todavía</h3>
          <p>
            Subí archivos (hasta 2 MB) o guardá enlaces de especificaciones, contratos o comprobantes
            vinculados a tus clientes y proyectos.
          </p>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={() => setIsFormOpen(true)}
          >
            <Plus size={16} /> Subir primer documento
          </button>
        </div>
      ) : (
        <ErrorBoundary fallbackTitle="Error en biblioteca documental" fallbackMessage="Intentá recargar.">
          <FetchingOverlay isFetching={isFetching}>
            <Table
              data={docs}
              keyExtractor={d => d.id}
              columns={[
                {
                  header: 'Código',
                  accessor: row => (
                    <span className="innov-code-badge">
                      {row.code} v{row.currentVersion}
                    </span>
                  ),
                },
                {
                  header: 'Documento',
                  accessor: row => (
                    <div className="innov-cell-stack">
                      <span className="innov-cell-main">{row.title}</span>
                      <span className="innov-cell-sub">{row.fileName}</span>
                    </div>
                  ),
                },
                {
                  header: 'Categoría',
                  accessor: row => (
                    <Badge label={DOCUMENT_CATEGORY_LABEL[row.category]} variant="info" />
                  ),
                },
                {
                  header: 'Asociado a',
                  accessor: row => row.entityLabel || DOCUMENT_ENTITY_LABEL[row.entityType],
                },
                {
                  header: 'Actualización',
                  accessor: row => new Date(row.updatedAt).toLocaleDateString('es-AR'),
                },
                {
                  header: 'Acciones',
                  align: 'right',
                  accessor: row => (
                    <button
                      type="button"
                      className="innov-row-btn"
                      onClick={() => {
                        setSelectedDoc(row)
                        setIsDetailOpen(true)
                      }}
                    >
                      Ver / Versiones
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

      <DocumentFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSave={handleCreateDoc}
      />

      <DocumentDetailPanel
        doc={selectedDoc}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        onAddVersion={handleAddVersion}
        onDelete={handleDelete}
      />
    </div>
  )
}

import { useEffect, useMemo, useState, type FC } from 'react'
import { FolderGit2, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import type {
  Project,
  ProjectCurrency,
  ProjectFormInput,
  ProjectStatus,
} from '@/shared/types/project.types'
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
  getProjectsPage,
  createProject,
  updateProject,
  updateProjectStatus,
  addProjectMilestone,
  toggleProjectMilestone,
  deleteProjectMilestone,
  addProjectTimeEntry,
  addProjectCostEntry,
  addProjectComment,
  exportProjects,
  type ProjectsQueryFilters,
  type ProjectsSortField,
} from './api/projects.service'
import {
  isProjectStatus,
  PROJECT_STATUS_META,
  PROJECT_STATUS_ORDER,
} from './projectStatusLabels'
import { ProjectFormModal } from './components/ProjectFormModal'
import { ProjectDetailPanel } from './components/ProjectDetailPanel'
import './ProjectsPage.css'

const exportColumns: ExportColumn<Project>[] = [
  { header: 'Código', accessor: p => p.code },
  { header: 'Proyecto', accessor: p => p.name },
  { header: 'Cliente', accessor: p => p.clientName },
  { header: 'Stack', accessor: p => p.stack },
  { header: 'Licencia', accessor: p => p.license },
  { header: 'Moneda', accessor: p => p.currency },
  { header: 'Presupuesto', accessor: p => p.budget },
  { header: 'Avance (%)', accessor: p => p.progress },
  { header: 'Estado', accessor: p => PROJECT_STATUS_META[p.status].label },
  { header: 'Entrega Estimada', accessor: p => p.targetDate },
]

export const ProjectsPage: FC = () => {
  const empresaId = useSessionStore(s => s.session?.company.id)

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)

  const urlState = useUrlListState<ProjectsSortField, 'q' | 'status'>({
    sortFields: ['code', 'name', 'targetDate', 'budget'],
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

  const statusFilter = isProjectStatus(urlState.filters.status) ? urlState.filters.status : ''
  const setStatusFilter = (val: string) => urlState.setFilter('status', val || undefined)

  const filters: ProjectsQueryFilters = useMemo(
    () => ({
      empresaId: empresaId ?? '',
      search: urlState.filters.q || undefined,
      status: isProjectStatus(urlState.filters.status) ? urlState.filters.status : undefined,
    }),
    [empresaId, urlState.filters.q, urlState.filters.status]
  )

  const {
    items: projects,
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
  } = usePagedQuery(getProjectsPage, filters, {
    enabled: Boolean(empresaId),
    page: urlState.page,
    onPageChange: urlState.setPage,
    sort: urlState.sort,
    onSortChange: urlState.setSort,
  })

  useEffect(() => {
    if (error) toast.error('No se pudieron cargar los proyectos.')
  }, [error])

  async function handleSaveProject(input: ProjectFormInput, projectId?: string) {
    if (!empresaId) throw new Error('Sesión no disponible.')
    if (projectId) {
      const updated = await updateProject(empresaId, projectId, input)
      if (selectedProject?.id === projectId) setSelectedProject(updated)
    } else {
      await createProject(empresaId, input)
    }
    refetch()
  }

  async function handleStatusChange(projectId: string, nextStatus: ProjectStatus) {
    if (!empresaId) return
    try {
      const updated = await updateProjectStatus(empresaId, projectId, nextStatus)
      setSelectedProject(updated)
      toast.success(`Estado actualizado a ${PROJECT_STATUS_META[nextStatus].label}.`)
      refetch()
    } catch {
      toast.error('No se pudo actualizar el estado.')
    }
  }

  async function handleAddMilestone(projectId: string, title: string, dueDate?: string) {
    if (!empresaId) return
    try {
      const updated = await addProjectMilestone(empresaId, projectId, title, dueDate)
      setSelectedProject(updated)
      toast.success('Hito agregado.')
      refetch()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo agregar el hito.')
    }
  }

  async function handleToggleMilestone(projectId: string, milestoneId: string) {
    if (!empresaId) return
    try {
      const updated = await toggleProjectMilestone(empresaId, projectId, milestoneId)
      setSelectedProject(updated)
      refetch()
    } catch {
      toast.error('No se pudo actualizar el hito.')
    }
  }

  async function handleDeleteMilestone(projectId: string, milestoneId: string) {
    if (!empresaId) return
    try {
      const updated = await deleteProjectMilestone(empresaId, projectId, milestoneId)
      setSelectedProject(updated)
      toast.success('Hito eliminado.')
      refetch()
    } catch {
      toast.error('No se pudo eliminar el hito.')
    }
  }

  async function handleAddTimeEntry(
    projectId: string,
    hours: number,
    person: string,
    description: string,
    date: string
  ) {
    if (!empresaId) return
    try {
      const updated = await addProjectTimeEntry(empresaId, projectId, hours, person, description, date)
      setSelectedProject(updated)
      toast.success('Horas registradas.')
      refetch()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudieron registrar las horas.')
    }
  }

  async function handleAddCostEntry(
    projectId: string,
    concept: string,
    amount: number,
    currency: ProjectCurrency,
    date: string
  ) {
    if (!empresaId) return
    try {
      const updated = await addProjectCostEntry(empresaId, projectId, concept, amount, currency, date)
      setSelectedProject(updated)
      toast.success('Costo registrado.')
      refetch()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo registrar el costo.')
    }
  }

  async function handleAddComment(projectId: string, text: string, author: string) {
    if (!empresaId) return
    try {
      const updated = await addProjectComment(empresaId, projectId, text, author)
      setSelectedProject(updated)
      toast.success('Comentario agregado.')
      refetch()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo agregar el comentario.')
    }
  }

  function openNewModal() {
    setEditingProject(null)
    setIsFormOpen(true)
  }

  function openEditModal(project: Project) {
    setIsDetailOpen(false)
    setEditingProject(project)
    setIsFormOpen(true)
  }

  function openDetail(project: Project) {
    setSelectedProject(project)
    setIsDetailOpen(true)
  }

  const hasAnyProjects = (aggregates?.total ?? 0) > 0

  return (
    <div className="innov-module-page page-enter">
      <header className="page-header">
        <div>
          <h2 className="page-header__title">Proyectos de Software</h2>
          <p className="page-header__subtitle">
            Seguimiento de desarrollos a medida, repositorios open source y entregas
          </p>
        </div>
        <div className="innov-module-actions">
          <ExportButton
            fileNamePrefix="proyectos-innov"
            columns={exportColumns}
            fetchRows={() => exportProjects(filters)}
            disabled={!hasAnyProjects}
          />
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={openNewModal}
          >
            <Plus size={16} aria-hidden="true" />
            Nuevo Proyecto
          </button>
        </div>
      </header>

      <div className="innov-kpi-strip" role="list" aria-label="Resumen de proyectos">
        <div className="innov-kpi-mini" role="listitem">
          <span className="innov-kpi-mini__label">Total Proyectos</span>
          <span className="innov-kpi-mini__value">{aggregates?.total ?? 0}</span>
        </div>
        <div className="innov-kpi-mini" role="listitem">
          <span className="innov-kpi-mini__label">En Curso</span>
          <span className="innov-kpi-mini__value">{aggregates?.inProgress ?? 0}</span>
        </div>
        <div className="innov-kpi-mini" role="listitem">
          <span className="innov-kpi-mini__label">En Revisión / QA</span>
          <span className="innov-kpi-mini__value">{aggregates?.qaReview ?? 0}</span>
        </div>
        <div className="innov-kpi-mini" role="listitem">
          <span className="innov-kpi-mini__label">Entregados</span>
          <span className="innov-kpi-mini__value">{aggregates?.delivered ?? 0}</span>
        </div>
      </div>

      <div className="innov-filters-bar">
        <div className="innov-filters-bar__search">
          <Search size={16} className="innov-filters-bar__icon" aria-hidden="true" />
          <input
            type="text"
            className="innov-filters-bar__input"
            placeholder="Buscar por código, nombre, cliente o stack..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>
        <select
          className="innov-filters-bar__select"
          aria-label="Filtrar por estado"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
        >
          <option value="">Todos los estados</option>
          {PROJECT_STATUS_ORDER.map(s => (
            <option key={s} value={s}>
              {PROJECT_STATUS_META[s].label}
            </option>
          ))}
        </select>
      </div>

      {!empresaId || isLoading ? (
        <LoadingState message="Cargando proyectos..." />
      ) : error ? (
        <ErrorState message="No se pudieron cargar los proyectos." onRetry={refetch} />
      ) : !hasAnyProjects && !filters.search && !filters.status ? (
        <div className="innov-empty-state">
          <div className="innov-empty-state__icon" aria-hidden="true">
            <FolderGit2 size={24} />
          </div>
          <h3 className="innov-empty-state__title">Todavía no tenés proyectos cargados</h3>
          <p className="innov-empty-state__desc">
            Cuando ingrese tu primer cliente o quieras planificar un desarrollo de software libre,
            podés registrarlo acá con su stack, repositorio, licencia y presupuesto.
          </p>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={openNewModal}
          >
            <Plus size={16} aria-hidden="true" />
            Crear primer proyecto
          </button>
        </div>
      ) : (
        <ErrorBoundary
          fallbackTitle="Error al mostrar la tabla de proyectos."
          fallbackMessage="Reintentá o volvé al inicio."
        >
          <FetchingOverlay isFetching={isFetching}>
            <Table
              data={projects}
              keyExtractor={p => p.id}
              emptyMessage="No hay proyectos que coincidan con la búsqueda."
              columns={[
                {
                  header: 'Código',
                  accessor: row => <span className="font-mono text-xs">{row.code}</span>,
                },
                {
                  header: 'Proyecto',
                  accessor: row => (
                    <div className="innov-cell-stack">
                      <span className="font-medium">{row.name}</span>
                      <span className="innov-cell-sub">{row.stack || 'Stack a definir'}</span>
                    </div>
                  ),
                },
                {
                  header: 'Cliente',
                  accessor: 'clientName',
                },
                {
                  header: 'Licencia',
                  accessor: row => <span className="font-mono text-xs">{row.license}</span>,
                },
                {
                  header: 'Presupuesto',
                  align: 'right',
                  accessor: row => `${row.currency} ${row.budget.toLocaleString('es-AR')}`,
                },
                {
                  header: 'Avance',
                  accessor: row => (
                    <div className="innov-progress">
                      <div className="innov-progress__track">
                        <div
                          className="innov-progress__fill"
                          style={{ width: `${row.progress}%` }}
                        />
                      </div>
                      <span className="innov-progress__label">{row.progress}%</span>
                    </div>
                  ),
                },
                {
                  header: 'Estado',
                  accessor: row => {
                    const meta = PROJECT_STATUS_META[row.status]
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

      <ProjectFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        project={editingProject}
        onSave={handleSaveProject}
      />

      <ProjectDetailPanel
        project={selectedProject}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        onEdit={openEditModal}
        onChangeStatus={handleStatusChange}
        onAddMilestone={handleAddMilestone}
        onToggleMilestone={handleToggleMilestone}
        onDeleteMilestone={handleDeleteMilestone}
        onAddTimeEntry={handleAddTimeEntry}
        onAddCostEntry={handleAddCostEntry}
        onAddComment={handleAddComment}
      />
    </div>
  )
}

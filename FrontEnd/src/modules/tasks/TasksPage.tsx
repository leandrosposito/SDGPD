import { useEffect, useMemo, useState, type FC, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Calendar,
  CalendarDays,
  CheckSquare,
  Columns3,
  List,
  Plus,
  Search,
  Sun,
  UserRound,
} from 'lucide-react'
import { toast } from 'sonner'
import type { TaskFormInput, TaskItem, TaskStatus } from '@/shared/types/task.types'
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
  addTaskComment,
  addTaskSubtask,
  createTask,
  deleteTask,
  exportTasks,
  getTasksPage,
  toggleTaskSubtask,
  updateTask,
  type TasksQueryFilters,
  type TasksSortField,
} from './api/tasks.service'
import {
  TASK_CATEGORY_LABEL,
  TASK_CATEGORY_ORDER,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  TASK_STATUS_ORDER,
  isTaskCategory,
  isTaskStatus,
} from './taskLabels'
import { TaskFormModal } from './components/TaskFormModal'
import { TaskDetailPanel } from './components/TaskDetailPanel'
import '../projects/ProjectsPage.css'
import './TasksPage.css'

type TaskViewMode = 'my_day' | 'list' | 'kanban' | 'calendar'

const exportColumns: ExportColumn<TaskItem>[] = [
  { header: 'Código', accessor: t => t.code },
  { header: 'Título', accessor: t => t.title },
  { header: 'Categoría', accessor: t => TASK_CATEGORY_LABEL[t.category] },
  { header: 'Prioridad', accessor: t => TASK_PRIORITY_META[t.priority].label },
  { header: 'Estado', accessor: t => TASK_STATUS_META[t.status].label },
  { header: 'Vencimiento', accessor: t => t.dueDate },
  { header: 'Responsable', accessor: t => t.assignee },
  { header: 'Cliente', accessor: t => t.clientName ?? '' },
]

export const TasksPage: FC = () => {
  const empresaId = useSessionStore(s => s.session?.company.id)

  const [viewMode, setViewMode] = useState<TaskViewMode>('my_day')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null)
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)

  const urlState = useUrlListState<TasksSortField, 'q' | 'status' | 'category'>({
    sortFields: ['code', 'dueDate', 'priority', 'title'],
    filterKeys: ['q', 'status', 'category'],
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

  const statusFilter = isTaskStatus(urlState.filters.status) ? urlState.filters.status : ''
  const categoryFilter = isTaskCategory(urlState.filters.category) ? urlState.filters.category : ''

  const filters: TasksQueryFilters = useMemo(
    () => ({
      empresaId: empresaId ?? '',
      search: urlState.filters.q || undefined,
      status: isTaskStatus(urlState.filters.status) ? urlState.filters.status : undefined,
      category: isTaskCategory(urlState.filters.category) ? urlState.filters.category : undefined,
      onlyMyDay: viewMode === 'my_day',
    }),
    [empresaId, urlState.filters.q, urlState.filters.status, urlState.filters.category, viewMode]
  )

  const {
    items: tasks,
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
  } = usePagedQuery(getTasksPage, filters, {
    enabled: Boolean(empresaId),
    page: urlState.page,
    onPageChange: urlState.setPage,
    sort: urlState.sort,
    onSortChange: urlState.setSort,
  })

  useEffect(() => {
    if (error) toast.error('No se pudieron cargar las tareas.')
  }, [error])

  async function handleSaveTask(input: TaskFormInput, taskId?: string) {
    if (!empresaId) throw new Error('Sesión no disponible.')
    if (taskId) {
      const updated = await updateTask(empresaId, taskId, input)
      if (selectedTask?.id === taskId) setSelectedTask(updated)
    } else {
      await createTask(empresaId, input)
    }
    refetch()
  }

  async function handleChangeStatus(taskId: string, nextStatus: TaskStatus) {
    if (!empresaId) return
    const updated = await updateTask(empresaId, taskId, { status: nextStatus })
    if (selectedTask?.id === taskId) setSelectedTask(updated)
    toast.success(`Tarea marcada como ${TASK_STATUS_META[nextStatus].label}.`)
    refetch()
  }

  async function handleToggleMyDay(taskId: string, nextVal: boolean) {
    if (!empresaId) return
    const updated = await updateTask(empresaId, taskId, { isMyDay: nextVal })
    setSelectedTask(updated)
    toast.success(nextVal ? 'Agregada a Mi Día.' : 'Quitada de Mi Día.')
    refetch()
  }

  async function handleAddSubtask(taskId: string, title: string) {
    if (!empresaId) return
    const updated = await addTaskSubtask(empresaId, taskId, title)
    setSelectedTask(updated)
    refetch()
  }

  async function handleToggleSubtask(taskId: string, subtaskId: string) {
    if (!empresaId) return
    const updated = await toggleTaskSubtask(empresaId, taskId, subtaskId)
    setSelectedTask(updated)
    refetch()
  }

  async function handleAddComment(taskId: string, text: string, author: string) {
    if (!empresaId) return
    const updated = await addTaskComment(empresaId, taskId, text, author)
    setSelectedTask(updated)
    refetch()
  }

  async function handleDelete(taskId: string) {
    if (!empresaId) return
    await deleteTask(empresaId, taskId)
    setIsDetailOpen(false)
    setSelectedTask(null)
    toast.success('Tarea eliminada.')
    refetch()
  }

  const calendarGroups = useMemo(() => {
    const map = new Map<string, TaskItem[]>()
    for (const t of tasks) {
      const dateKey = t.dueDate || 'Sin fecha'
      const arr = map.get(dateKey) ?? []
      arr.push(t)
      map.set(dateKey, arr)
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b))
  }, [tasks])

  function formatTaskDate(value: string) {
    if (!value) return 'Sin vencimiento'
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
          <h2 className="page-header__title">Tareas y Actividades</h2>
          <p className="page-header__subtitle">
            Pendientes comerciales, seguimientos, proyectos y agenda diaria en un solo lugar
          </p>
        </div>
        <div className="innov-module-actions">
          <div className="tasks-view-switch" role="group" aria-label="Vistas de tareas">
            {(
              [
                ['my_day', 'Mi Día', <Sun key="s" size={14} />],
                ['list', 'Lista', <List key="l" size={14} />],
                ['kanban', 'Kanban', <Columns3 key="k" size={14} />],
                ['calendar', 'Calendario', <Calendar key="c" size={14} />],
              ] as Array<[TaskViewMode, string, ReactNode]>
            ).map(([mode, label, icon]) => (
              <button
                key={mode}
                type="button"
                className={`client-modal-btn ${viewMode === mode ? 'client-modal-btn--primary' : 'client-modal-btn--outline'}`}
                style={{ height: '2.2rem', padding: '0 0.75rem', fontSize: '0.75rem' }}
                onClick={() => setViewMode(mode)}
                aria-pressed={viewMode === mode}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>

          <ExportButton
            fileNamePrefix="tareas-innov"
            columns={exportColumns}
            fetchRows={() => exportTasks(filters)}
            disabled={(aggregates?.total ?? 0) === 0}
          />
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={() => {
              setEditingTask(null)
              setIsFormOpen(true)
            }}
          >
            <Plus size={16} />
            Nueva Tarea
          </button>
        </div>
      </header>

      <div className="innov-kpi-strip tasks-kpi-strip" role="list" aria-label="Resumen de tareas">
        <div className="innov-kpi-mini tasks-kpi" data-tone="primary" role="listitem">
          <span className="innov-kpi-mini__label">Mi Día</span>
          <span className="innov-kpi-mini__value">{aggregates?.myDayCount ?? 0}</span>
        </div>
        <div className="innov-kpi-mini tasks-kpi" data-tone="info" role="listitem">
          <span className="innov-kpi-mini__label">Pendientes</span>
          <span className="innov-kpi-mini__value">{aggregates?.pendingCount ?? 0}</span>
        </div>
        <div className="innov-kpi-mini tasks-kpi" data-tone="danger" role="listitem">
          <span className="innov-kpi-mini__label">Vencidas</span>
          <span
            className="innov-kpi-mini__value"
            style={{
              color: (aggregates?.overdueCount ?? 0) > 0 ? 'var(--color-danger)' : undefined,
            }}
          >
            {aggregates?.overdueCount ?? 0}
          </span>
        </div>
        <div className="innov-kpi-mini tasks-kpi" data-tone="success" role="listitem">
          <span className="innov-kpi-mini__label">Completadas</span>
          <span className="innov-kpi-mini__value">{aggregates?.doneCount ?? 0}</span>
        </div>
      </div>

      <div className="innov-filters-bar">
        <div className="innov-filters-bar__search">
          <Search size={16} className="innov-filters-bar__icon" aria-hidden="true" />
          <input
            type="text"
            className="innov-filters-bar__input"
            placeholder="Buscar por código, título, cliente o responsable..."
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
          {TASK_CATEGORY_ORDER.map(c => (
            <option key={c} value={c}>
              {TASK_CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
        <select
          className="innov-filters-bar__select"
          value={statusFilter}
          onChange={e => urlState.setFilter('status', e.target.value || undefined)}
        >
          <option value="">Todos los estados</option>
          {TASK_STATUS_ORDER.map(s => (
            <option key={s} value={s}>
              {TASK_STATUS_META[s].label}
            </option>
          ))}
        </select>
      </div>

      {!empresaId || isLoading ? (
        <LoadingState message="Cargando tareas..." />
      ) : error ? (
        <ErrorState message="No se pudieron cargar las tareas." onRetry={refetch} />
      ) : tasks.length === 0 ? (
        <div className="innov-empty-card">
          <CheckSquare size={40} strokeWidth={1.5} color="var(--color-accent-light)" />
          <h3>
            {viewMode === 'my_day'
              ? 'Sin tareas marcadas para Mi Día'
              : 'Todavía no tenés tareas cargadas'}
          </h3>
          <p>
            Centralizá recordatorios de seguimiento comercial, entregables técnicos y compromisos
            internos.
          </p>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={() => {
              setEditingTask(null)
              setIsFormOpen(true)
            }}
          >
            <Plus size={16} /> Crear primera tarea
          </button>
        </div>
      ) : viewMode === 'my_day' ? (
        <ErrorBoundary fallbackTitle="Error al mostrar Mi Día" fallbackMessage="Intentá recargar.">
          <FetchingOverlay isFetching={isFetching}>
            <section className="tasks-my-day" aria-labelledby="tasks-my-day-title">
              <header className="tasks-my-day__header">
                <div>
                  <h3 id="tasks-my-day-title">Tu agenda personal</h3>
                  <p>Tareas seleccionadas para mantener el trabajo en movimiento</p>
                </div>
                <span className="tasks-my-day__count">
                  {tasks.length} {tasks.length === 1 ? 'tarea' : 'tareas'}
                </span>
              </header>
              <div className="tasks-my-day__grid">
                {tasks.map(task => (
                  <button
                    key={task.id}
                    type="button"
                    className="task-focus-card"
                    data-priority={task.priority}
                    onClick={() => {
                      setSelectedTask(task)
                      setIsDetailOpen(true)
                    }}
                    aria-label={`Abrir tarea ${task.code}: ${task.title}`}
                  >
                    <span className="task-focus-card__header">
                      <span className="task-focus-card__code">
                        {task.code} · {TASK_CATEGORY_LABEL[task.category]}
                      </span>
                      <Badge
                        label={TASK_PRIORITY_META[task.priority].label}
                        variant={TASK_PRIORITY_META[task.priority].variant}
                      />
                    </span>
                    <span className="task-focus-card__title">{task.title}</span>
                    <span className="task-focus-card__description">
                      {task.description || 'Sin descripción adicional.'}
                    </span>
                    <span className="task-focus-card__client">
                      {task.clientName || task.assignee}
                    </span>
                    <span className="task-focus-card__status">
                      <Badge
                        label={TASK_STATUS_META[task.status].label}
                        variant={TASK_STATUS_META[task.status].variant}
                      />
                    </span>
                    <span className="task-focus-card__footer">
                      <span>
                        <CalendarDays size={14} aria-hidden="true" />
                        {formatTaskDate(task.dueDate)}
                      </span>
                      <span>
                        <UserRound size={14} aria-hidden="true" />
                        {task.assignee}
                      </span>
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </FetchingOverlay>
          {totalPages > 1 && (
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={totalItems}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          )}
        </ErrorBoundary>
      ) : viewMode === 'kanban' ? (
        <div className="tasks-kanban">
          {TASK_STATUS_ORDER.map(status => {
            const colItems = tasks.filter(t => t.status === status)
            return (
              <div key={status} className="tasks-col">
                <div className="tasks-col__header">
                  <span className="tasks-col__title">{TASK_STATUS_META[status].label}</span>
                  <span className="opportunities-col__count">{colItems.length}</span>
                </div>
                {colItems.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    className="task-card"
                    onClick={() => {
                      setSelectedTask(item)
                      setIsDetailOpen(true)
                    }}
                  >
                    <span className="opportunity-card__code">
                      {item.code} · {TASK_CATEGORY_LABEL[item.category]}
                    </span>
                    <span className="opportunity-card__title">{item.title}</span>
                    <span className="opportunity-card__meta">
                      {item.dueDate || 'Sin fecha'} · {TASK_PRIORITY_META[item.priority].label}
                    </span>
                  </button>
                ))}
              </div>
            )
          })}
        </div>
      ) : viewMode === 'calendar' ? (
        <div className="tasks-calendar-grid">
          {calendarGroups.map(([dateKey, dayTasks]) => (
            <div key={dateKey} className="tasks-calendar-day">
              <div className="tasks-calendar-day__date">
                {dateKey} ({dayTasks.length})
              </div>
              {dayTasks.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className="task-card"
                  onClick={() => {
                    setSelectedTask(item)
                    setIsDetailOpen(true)
                  }}
                >
                  <span className="opportunity-card__title">{item.title}</span>
                  <span className="opportunity-card__meta">
                    {TASK_STATUS_META[item.status].label} · {item.clientName || item.assignee}
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <ErrorBoundary fallbackTitle="Error al mostrar tareas" fallbackMessage="Intentá recargar.">
          <FetchingOverlay isFetching={isFetching}>
            <Table
              data={tasks}
              keyExtractor={t => t.id}
              columns={[
                {
                  header: 'Código',
                  accessor: row => <span className="innov-code-badge">{row.code}</span>,
                },
                {
                  header: 'Tarea',
                  accessor: row => (
                    <div className="innov-cell-stack">
                      <span className="innov-cell-main">
                        {row.title} {row.isMyDay ? '☀' : ''}
                      </span>
                      <span className="innov-cell-sub">
                        {TASK_CATEGORY_LABEL[row.category]}
                        {row.clientName ? ` · ${row.clientName}` : ''}
                      </span>
                    </div>
                  ),
                },
                {
                  header: 'Prioridad',
                  accessor: row => (
                    <Badge
                      label={TASK_PRIORITY_META[row.priority].label}
                      variant={TASK_PRIORITY_META[row.priority].variant}
                    />
                  ),
                },
                {
                  header: 'Vencimiento',
                  accessor: row => row.dueDate || '-',
                },
                {
                  header: 'Estado',
                  accessor: row => (
                    <Badge
                      label={TASK_STATUS_META[row.status].label}
                      variant={TASK_STATUS_META[row.status].variant}
                    />
                  ),
                },
                {
                  header: 'Acciones',
                  align: 'right',
                  accessor: row => (
                    <button
                      type="button"
                      className="innov-row-btn"
                      onClick={() => {
                        setSelectedTask(row)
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

      <TaskFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        task={editingTask}
        onSave={handleSaveTask}
      />

      <TaskDetailPanel
        task={selectedTask}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        onEdit={t => {
          setIsDetailOpen(false)
          setEditingTask(t)
          setIsFormOpen(true)
        }}
        onChangeStatus={(id, s) => void handleChangeStatus(id, s)}
        onToggleMyDay={(id, val) => void handleToggleMyDay(id, val)}
        onAddSubtask={handleAddSubtask}
        onToggleSubtask={handleToggleSubtask}
        onAddComment={handleAddComment}
        onDelete={handleDelete}
      />
    </div>
  )
}

import type { PageQuery, PageResult, ExportResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import type { TaskCategory, TaskFormInput, TaskItem, TaskStatus } from '@/shared/types/task.types'
import { httpClient } from '@/shared/api/httpClient'
import { ApiError } from '@/shared/api/ApiError'
import { addTask, findTask, listTasks, removeTask, replaceTask } from './tasks.store'

export interface TasksQueryFilters {
  empresaId: string
  search?: string
  status?: TaskStatus
  category?: TaskCategory
  onlyMyDay?: boolean
}

export type TasksSortField = 'code' | 'dueDate' | 'priority' | 'title'

export interface TasksAggregates {
  total: number
  myDayCount: number
  pendingCount: number
  overdueCount: number
  doneCount: number
}

function matchesFilters(task: TaskItem, filters: TasksQueryFilters): boolean {
  if (filters.status && task.status !== filters.status) return false
  if (filters.category && task.category !== filters.category) return false
  if (filters.onlyMyDay && !task.isMyDay) return false
  if (filters.search) {
    const q = filters.search.trim().toLowerCase()
    if (q) {
      const hay = [task.code, task.title, task.description, task.clientName ?? '', task.assignee]
        .join(' ')
        .toLowerCase()
      if (!hay.includes(q)) return false
    }
  }
  return true
}

function computeAggregates(items: readonly TaskItem[]): TasksAggregates {
  const today = new Date().toISOString().slice(0, 10)
  return {
    total: items.length,
    myDayCount: items.filter(t => t.isMyDay && t.status !== 'done').length,
    pendingCount: items.filter(t => t.status !== 'done').length,
    overdueCount: items.filter(t => t.status !== 'done' && t.dueDate && t.dueDate < today).length,
    doneCount: items.filter(t => t.status === 'done').length,
  }
}

export async function getTasksPage(
  query: PageQuery<TasksQueryFilters, TasksSortField>,
  signal?: AbortSignal
): Promise<PageResult<TaskItem, TasksAggregates>> {
  return httpClient.request<PageResult<TaskItem, TasksAggregates>>({
    method: 'GET',
    service: 'innov',
    path: '/innov/tasks',
    params: {
      empresaId: query.filters.empresaId,
      search: query.filters.search,
      status: query.filters.status,
      category: query.filters.category,
      page: query.page,
      pageSize: query.pageSize,
    },
    signal,
    mock: () => {
      const all = listTasks()
      const filtered = all
        .filter(t => matchesFilters(t, query.filters))
        .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
      const total = filtered.length
      const totalPages = Math.max(1, Math.ceil(total / query.pageSize))
      const safePage = Math.min(Math.max(1, query.page), totalPages)
      const start = (safePage - 1) * query.pageSize
      return {
        items: structuredClone(filtered.slice(start, start + query.pageSize)),
        total,
        page: safePage,
        pageSize: query.pageSize,
        aggregates: computeAggregates(all),
      }
    },
  })
}

export async function exportTasks(filters: TasksQueryFilters): Promise<ExportResult<TaskItem>> {
  return httpClient.request<ExportResult<TaskItem>>({
    method: 'GET',
    path: '/tasks/export',
    params: { empresaId: filters.empresaId },
    mock: () => {
      const filtered = listTasks().filter(t => matchesFilters(t, filters))
      return {
        items: structuredClone(filtered.slice(0, MAX_EXPORT_ROWS)),
        truncated: filtered.length > MAX_EXPORT_ROWS,
      }
    },
  })
}

function nextTaskCode(): string {
  return `TSK-${String(listTasks().length + 1).padStart(3, '0')}`
}

export async function createTask(empresaId: string, input: TaskFormInput): Promise<TaskItem> {
  return httpClient.request<TaskItem>({
    method: 'POST',
    service: 'innov',
    path: '/innov/tasks',
    body: { empresaId, ...input },
    mock: () => {
      if (!input.title.trim()) {
        throw new ApiError(400, 'CLIENT_ERROR', 'El título de la tarea es obligatorio.')
      }
      const now = new Date().toISOString()
      const created: TaskItem = {
        id: `tsk-${Date.now()}`,
        code: nextTaskCode(),
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category,
        priority: input.priority,
        status: input.status,
        dueDate: input.dueDate,
        assignee: input.assignee.trim() || 'Usuario de Demostracion',
        isMyDay: input.isMyDay,
        clientId: input.clientId || undefined,
        clientName: input.clientName || undefined,
        opportunityId: input.opportunityId || undefined,
        projectId: input.projectId || undefined,
        contractId: input.contractId || undefined,
        subtasks: [],
        comments: [],
        createdAt: now,
        updatedAt: now,
      }
      addTask(created)
      return structuredClone(created)
    },
  })
}

export async function updateTask(
  empresaId: string,
  taskId: string,
  input: Partial<TaskFormInput>
): Promise<TaskItem> {
  return httpClient.request<TaskItem>({
    method: 'PUT',
    service: 'innov',
    path: `/innov/tasks/${taskId}`,
    body: { empresaId, ...input },
    mock: () => {
      const existing = findTask(taskId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Tarea no encontrada.')
      const updated: TaskItem = {
        ...existing,
        ...input,
        title: input.title !== undefined ? input.title.trim() || existing.title : existing.title,
        description:
          input.description !== undefined ? input.description.trim() : existing.description,
        updatedAt: new Date().toISOString(),
      }
      replaceTask(taskId, updated)
      return structuredClone(updated)
    },
  })
}

export async function addTaskSubtask(
  empresaId: string,
  taskId: string,
  title: string
): Promise<TaskItem> {
  return httpClient.request<TaskItem>({
    method: 'POST',
    path: `/tasks/${taskId}/subtasks`,
    body: { empresaId, title },
    mock: () => {
      const existing = findTask(taskId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Tarea no encontrada.')
      const updated: TaskItem = {
        ...existing,
        subtasks: [...existing.subtasks, { id: `sub-${Date.now()}`, title: title.trim(), done: false }],
        updatedAt: new Date().toISOString(),
      }
      replaceTask(taskId, updated)
      return structuredClone(updated)
    },
  })
}

export async function toggleTaskSubtask(
  empresaId: string,
  taskId: string,
  subtaskId: string
): Promise<TaskItem> {
  return httpClient.request<TaskItem>({
    method: 'PATCH',
    path: `/tasks/${taskId}/subtasks/${subtaskId}`,
    body: { empresaId },
    mock: () => {
      const existing = findTask(taskId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Tarea no encontrada.')
      const updated: TaskItem = {
        ...existing,
        subtasks: existing.subtasks.map(s => (s.id === subtaskId ? { ...s, done: !s.done } : s)),
        updatedAt: new Date().toISOString(),
      }
      replaceTask(taskId, updated)
      return structuredClone(updated)
    },
  })
}

export async function addTaskComment(
  empresaId: string,
  taskId: string,
  text: string,
  author: string
): Promise<TaskItem> {
  return httpClient.request<TaskItem>({
    method: 'POST',
    path: `/tasks/${taskId}/comments`,
    body: { empresaId, text, author },
    mock: () => {
      const existing = findTask(taskId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Tarea no encontrada.')
      const updated: TaskItem = {
        ...existing,
        comments: [
          {
            id: `tc-${Date.now()}`,
            author: author || 'INNOV',
            createdAt: new Date().toISOString(),
            text: text.trim(),
          },
          ...existing.comments,
        ],
        updatedAt: new Date().toISOString(),
      }
      replaceTask(taskId, updated)
      return structuredClone(updated)
    },
  })
}

export async function deleteTask(empresaId: string, taskId: string): Promise<void> {
  return httpClient.request<void>({
    method: 'DELETE',
    service: 'innov',
    path: `/innov/tasks/${taskId}`,
    params: { empresaId },
    mock: () => {
      removeTask(taskId)
    },
  })
}

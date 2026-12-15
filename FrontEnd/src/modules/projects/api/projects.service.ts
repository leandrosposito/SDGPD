import type {
  Project,
  ProjectFormInput,
  ProjectMilestone,
  ProjectStatus,
} from '@/shared/types/project.types'
import type { PageQuery, PageResult, ExportResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import { httpClient } from '@/shared/api/httpClient'
import { ApiError } from '@/shared/api/ApiError'
import { getCommercialSettingsSnapshot } from '@/modules/settings/api/settingsPreferences.service'
import { listProjects, findProject, addProject, replaceProject } from './projects.store'
import { progressFromMilestones } from './projectProgress'

export interface ProjectsQueryFilters {
  empresaId: string
  search?: string
  status?: ProjectStatus
}

export type ProjectsSortField = 'code' | 'name' | 'targetDate' | 'budget'

export interface ProjectsAggregates {
  total: number
  inProgress: number
  qaReview: number
  delivered: number
}

function matchesFilters(project: Project, filters: ProjectsQueryFilters): boolean {
  if (filters.status && project.status !== filters.status) return false
  if (filters.search) {
    const q = filters.search.trim().toLowerCase()
    if (q) {
      const hay = [
        project.code,
        project.name,
        project.clientName,
        project.stack,
        project.license,
        project.quoteNumber ?? '',
        project.contractNumber ?? '',
      ]
        .join(' ')
        .toLowerCase()
      if (!hay.includes(q)) return false
    }
  }
  return true
}

function sortProjects(
  items: Project[],
  sort?: PageQuery<ProjectsQueryFilters, ProjectsSortField>['sort']
): Project[] {
  const copy = [...items]
  if (!sort) {
    return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
  const dir = sort.direction === 'asc' ? 1 : -1
  return copy.sort((a, b) => {
    switch (sort.field) {
      case 'code':
        return a.code.localeCompare(b.code) * dir
      case 'name':
        return a.name.localeCompare(b.name) * dir
      case 'targetDate':
        return a.targetDate.localeCompare(b.targetDate) * dir
      case 'budget':
        return (a.budget - b.budget) * dir
    }
  })
}

function computeAggregates(items: readonly Project[]): ProjectsAggregates {
  return {
    total: items.length,
    inProgress: items.filter(
      p => p.status === 'in_progress' || p.status === 'discovery' || p.status === 'planning'
    ).length,
    qaReview: items.filter(p => p.status === 'qa_review' || p.status === 'waiting_client').length,
    delivered: items.filter(p => p.status === 'delivered').length,
  }
}

export async function getProjectsPage(
  query: PageQuery<ProjectsQueryFilters, ProjectsSortField>,
  signal?: AbortSignal
): Promise<PageResult<Project, ProjectsAggregates>> {
  return httpClient.request<PageResult<Project, ProjectsAggregates>>({
    method: 'GET',
    service: 'innov',
    path: '/innov/projects',
    params: {
      empresaId: query.filters.empresaId,
      search: query.filters.search,
      status: query.filters.status,
      page: query.page,
      pageSize: query.pageSize,
    },
    signal,
    mock: () => {
      const all = listProjects()
      const filtered = sortProjects(
        all.filter(p => matchesFilters(p, query.filters)),
        query.sort
      )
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

export async function exportProjects(
  filters: ProjectsQueryFilters
): Promise<ExportResult<Project>> {
  return httpClient.request<ExportResult<Project>>({
    method: 'GET',
    path: '/projects/export',
    params: {
      empresaId: filters.empresaId,
      search: filters.search,
      status: filters.status,
    },
    mock: () => {
      const filtered = sortProjects(listProjects().filter(p => matchesFilters(p, filters)))
      return {
        items: structuredClone(filtered.slice(0, MAX_EXPORT_ROWS)),
        truncated: filtered.length > MAX_EXPORT_ROWS,
      }
    },
  })
}

function nextProjectCode(): string {
  const prefix = getCommercialSettingsSnapshot().projectPrefix || 'PRJ'
  const count = listProjects().length + 1
  return `${prefix}-${String(count).padStart(3, '0')}`
}

export async function createProject(empresaId: string, input: ProjectFormInput): Promise<Project> {
  return httpClient.request<Project>({
    method: 'POST',
    service: 'innov',
    path: '/innov/projects',
    body: { empresaId, ...input },
    mock: () => {
      if (!input.name.trim()) {
        throw new ApiError(400, 'CLIENT_ERROR', 'El nombre del proyecto es obligatorio.')
      }
      const now = new Date().toISOString()
      const created: Project = {
        id: `prj-${Date.now()}`,
        code: nextProjectCode(),
        name: input.name.trim(),
        clientId: input.clientId,
        clientName: input.clientName.trim() || 'Cliente sin asignar',
        contractId: input.contractId || undefined,
        contractNumber: input.contractNumber || undefined,
        quoteId: input.quoteId || undefined,
        quoteNumber: input.quoteNumber || undefined,
        description: input.description.trim(),
        scope: input.scope?.trim() || undefined,
        stack: input.stack.trim(),
        repoUrl: input.repoUrl.trim(),
        docsUrl: input.docsUrl?.trim() || undefined,
        demoUrl: input.demoUrl?.trim() || undefined,
        license: input.license.trim() || 'MIT',
        owner: input.owner?.trim() || 'Usuario de Demostracion',
        status: input.status,
        budget: Number.isFinite(input.budget) ? Math.max(0, input.budget) : 0,
        currency: input.currency,
        estimatedHours: input.estimatedHours,
        startDate: input.startDate,
        targetDate: input.targetDate,
        progress: Math.min(100, Math.max(0, Math.round(input.progress))),
        milestones: [],
        timeEntries: [],
        costs: [],
        comments: [],
        activityLog: [
          {
            id: `act-${Date.now()}`,
            at: now,
            actor: input.owner?.trim() || 'INNOV',
            action: 'Proyecto creado',
          },
        ],
        createdAt: now,
      }
      addProject(created)
      return structuredClone(created)
    },
  })
}

export async function updateProject(
  empresaId: string,
  projectId: string,
  input: ProjectFormInput
): Promise<Project> {
  return httpClient.request<Project>({
    method: 'PUT',
    service: 'innov',
    path: `/innov/projects/${projectId}`,
    body: { empresaId, ...input },
    mock: () => {
      const existing = findProject(projectId)
      if (!existing) {
        throw new ApiError(404, 'CLIENT_ERROR', 'Proyecto no encontrado.')
      }
      const updated: Project = {
        ...existing,
        name: input.name.trim() || existing.name,
        clientId: input.clientId,
        clientName: input.clientName.trim() || existing.clientName,
        contractId: input.contractId || existing.contractId,
        contractNumber: input.contractNumber || existing.contractNumber,
        quoteId: input.quoteId || existing.quoteId,
        quoteNumber: input.quoteNumber || existing.quoteNumber,
        description: input.description.trim(),
        scope: input.scope?.trim() || existing.scope,
        stack: input.stack.trim(),
        repoUrl: input.repoUrl.trim(),
        docsUrl: input.docsUrl?.trim() || undefined,
        demoUrl: input.demoUrl?.trim() || undefined,
        license: input.license.trim() || existing.license,
        owner: input.owner?.trim() || existing.owner,
        status: input.status,
        budget: Number.isFinite(input.budget) ? Math.max(0, input.budget) : existing.budget,
        currency: input.currency,
        estimatedHours: input.estimatedHours ?? existing.estimatedHours,
        startDate: input.startDate,
        targetDate: input.targetDate,
        progress: Math.min(100, Math.max(0, Math.round(input.progress))),
      }
      replaceProject(projectId, updated)
      return structuredClone(updated)
    },
  })
}

export async function updateProjectStatus(
  empresaId: string,
  projectId: string,
  status: ProjectStatus
): Promise<Project> {
  return httpClient.request<Project>({
    method: 'PATCH',
    service: 'innov',
    path: `/innov/projects/${projectId}/status`,
    body: { empresaId, status },
    mock: () => {
      const existing = findProject(projectId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Proyecto no encontrado.')
      const updated: Project = {
        ...existing,
        status,
        progress: status === 'delivered' ? 100 : existing.progress,
        activityLog: [
          {
            id: `act-${Date.now()}`,
            at: new Date().toISOString(),
            actor: existing.owner || 'INNOV',
            action: `Estado cambiado a ${status}`,
          },
          ...(existing.activityLog ?? []),
        ],
      }
      replaceProject(projectId, updated)
      return structuredClone(updated)
    },
  })
}

export async function addProjectMilestone(
  empresaId: string,
  projectId: string,
  title: string,
  dueDate?: string
): Promise<Project> {
  return httpClient.request<Project>({
    method: 'POST',
    path: `/projects/${projectId}/milestones`,
    body: { empresaId, title, dueDate },
    mock: () => {
      const existing = findProject(projectId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Proyecto no encontrado.')
      if (!title.trim()) {
        throw new ApiError(400, 'CLIENT_ERROR', 'El título del hito es obligatorio.')
      }
      const nextMilestones: ProjectMilestone[] = [
        ...(existing.milestones ?? []),
        {
          id: `ms-${Date.now()}`,
          title: title.trim(),
          dueDate: dueDate?.trim() || undefined,
          completed: false,
        },
      ]
      const updated: Project = {
        ...existing,
        milestones: nextMilestones,
        progress: progressFromMilestones(nextMilestones, existing.progress),
      }
      replaceProject(projectId, updated)
      return structuredClone(updated)
    },
  })
}

export async function toggleProjectMilestone(
  empresaId: string,
  projectId: string,
  milestoneId: string
): Promise<Project> {
  return httpClient.request<Project>({
    method: 'PATCH',
    path: `/projects/${projectId}/milestones/${milestoneId}`,
    body: { empresaId },
    mock: () => {
      const existing = findProject(projectId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Proyecto no encontrado.')
      const nextMilestones = (existing.milestones ?? []).map(m =>
        m.id === milestoneId ? { ...m, completed: !m.completed } : m
      )
      const updated: Project = {
        ...existing,
        milestones: nextMilestones,
        progress: progressFromMilestones(nextMilestones, existing.progress),
      }
      replaceProject(projectId, updated)
      return structuredClone(updated)
    },
  })
}

export async function deleteProjectMilestone(
  empresaId: string,
  projectId: string,
  milestoneId: string
): Promise<Project> {
  return httpClient.request<Project>({
    method: 'DELETE',
    path: `/projects/${projectId}/milestones/${milestoneId}`,
    body: { empresaId },
    mock: () => {
      const existing = findProject(projectId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Proyecto no encontrado.')
      const nextMilestones = (existing.milestones ?? []).filter(m => m.id !== milestoneId)
      const updated: Project = {
        ...existing,
        milestones: nextMilestones,
        progress: progressFromMilestones(nextMilestones, existing.progress),
      }
      replaceProject(projectId, updated)
      return structuredClone(updated)
    },
  })
}

export async function addProjectTimeEntry(
  empresaId: string,
  projectId: string,
  hours: number,
  person: string,
  description: string,
  date: string
): Promise<Project> {
  return httpClient.request<Project>({
    method: 'POST',
    path: `/projects/${projectId}/time-entries`,
    body: { empresaId, hours, person, description, date },
    mock: () => {
      const existing = findProject(projectId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Proyecto no encontrado.')
      if (!(hours > 0)) throw new ApiError(400, 'CLIENT_ERROR', 'Las horas deben ser mayores a 0.')
      const updated: Project = {
        ...existing,
        timeEntries: [
          {
            id: `te-${Date.now()}`,
            date: date || new Date().toISOString().slice(0, 10),
            person: person.trim() || 'INNOV',
            hours,
            description: description.trim(),
          },
          ...(existing.timeEntries ?? []),
        ],
      }
      replaceProject(projectId, updated)
      return structuredClone(updated)
    },
  })
}

export async function addProjectCostEntry(
  empresaId: string,
  projectId: string,
  concept: string,
  amount: number,
  currency: Project['currency'],
  date: string
): Promise<Project> {
  return httpClient.request<Project>({
    method: 'POST',
    path: `/projects/${projectId}/costs`,
    body: { empresaId, concept, amount, currency, date },
    mock: () => {
      const existing = findProject(projectId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Proyecto no encontrado.')
      if (!(amount > 0)) throw new ApiError(400, 'CLIENT_ERROR', 'El monto debe ser mayor a 0.')
      const updated: Project = {
        ...existing,
        costs: [
          {
            id: `cost-${Date.now()}`,
            date: date || new Date().toISOString().slice(0, 10),
            concept: concept.trim() || 'Costo operativo',
            amount,
            currency,
          },
          ...(existing.costs ?? []),
        ],
      }
      replaceProject(projectId, updated)
      return structuredClone(updated)
    },
  })
}

export async function addProjectComment(
  empresaId: string,
  projectId: string,
  text: string,
  author: string
): Promise<Project> {
  return httpClient.request<Project>({
    method: 'POST',
    path: `/projects/${projectId}/comments`,
    body: { empresaId, text, author },
    mock: () => {
      const existing = findProject(projectId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Proyecto no encontrado.')
      if (!text.trim()) throw new ApiError(400, 'CLIENT_ERROR', 'Escribí un comentario.')
      const updated: Project = {
        ...existing,
        comments: [
          {
            id: `pc-${Date.now()}`,
            author: author.trim() || 'INNOV',
            createdAt: new Date().toISOString(),
            text: text.trim(),
          },
          ...(existing.comments ?? []),
        ],
      }
      replaceProject(projectId, updated)
      return structuredClone(updated)
    },
  })
}

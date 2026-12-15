import type {
  Opportunity,
  OpportunityFormInput,
  OpportunityStage,
} from '@/shared/types/opportunity.types'
import type { PageQuery, PageResult, ExportResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import { httpClient } from '@/shared/api/httpClient'
import { ApiError } from '@/shared/api/ApiError'
import { getCommercialSettingsSnapshot } from '@/modules/settings/api/settingsPreferences.service'
import {
  addOpportunity,
  findOpportunity,
  listOpportunities,
  replaceOpportunity,
} from './opportunities.store'
import { OPPORTUNITY_STAGE_META } from '../opportunityStatusLabels'

export interface OpportunitiesQueryFilters {
  empresaId: string
  search?: string
  stage?: OpportunityStage
  owner?: string
}

export type OpportunitiesSortField = 'code' | 'title' | 'estimatedAmount' | 'followUpDate'

export interface OpportunitiesAggregates {
  total: number
  openCount: number
  wonCount: number
  lostCount: number
  pipelineArs: number
  pipelineUsd: number
}

function matchesFilters(op: Opportunity, filters: OpportunitiesQueryFilters): boolean {
  if (filters.stage && op.stage !== filters.stage) return false
  if (filters.owner && op.owner !== filters.owner) return false
  if (filters.search) {
    const q = filters.search.trim().toLowerCase()
    if (q) {
      const hay = [op.code, op.title, op.clientName, op.requestedService, op.nextAction]
        .join(' ')
        .toLowerCase()
      if (!hay.includes(q)) return false
    }
  }
  return true
}

function sortOpportunities(
  items: Opportunity[],
  sort?: PageQuery<OpportunitiesQueryFilters, OpportunitiesSortField>['sort']
): Opportunity[] {
  const copy = [...items]
  if (!sort) {
    return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
  const dir = sort.direction === 'asc' ? 1 : -1
  return copy.sort((a, b) => {
    switch (sort.field) {
      case 'code':
        return a.code.localeCompare(b.code) * dir
      case 'title':
        return a.title.localeCompare(b.title) * dir
      case 'estimatedAmount':
        return (a.estimatedAmount - b.estimatedAmount) * dir
      case 'followUpDate':
        return a.followUpDate.localeCompare(b.followUpDate) * dir
    }
  })
}

function computeAggregates(items: readonly Opportunity[]): OpportunitiesAggregates {
  const open = items.filter(o => o.stage !== 'ganado' && o.stage !== 'perdido')
  return {
    total: items.length,
    openCount: open.length,
    wonCount: items.filter(o => o.stage === 'ganado').length,
    lostCount: items.filter(o => o.stage === 'perdido').length,
    pipelineArs: open
      .filter(o => o.currency === 'ARS')
      .reduce((sum, o) => sum + o.estimatedAmount, 0),
    pipelineUsd: open
      .filter(o => o.currency === 'USD')
      .reduce((sum, o) => sum + o.estimatedAmount, 0),
  }
}

export async function getOpportunitiesPage(
  query: PageQuery<OpportunitiesQueryFilters, OpportunitiesSortField>,
  signal?: AbortSignal
): Promise<PageResult<Opportunity, OpportunitiesAggregates>> {
  return httpClient.request<PageResult<Opportunity, OpportunitiesAggregates>>({
    method: 'GET',
    service: 'innov',
    path: '/innov/opportunities',
    params: {
      empresaId: query.filters.empresaId,
      search: query.filters.search,
      stage: query.filters.stage,
      owner: query.filters.owner,
      page: query.page,
      pageSize: query.pageSize,
    },
    signal,
    mock: () => {
      const all = listOpportunities()
      const filtered = sortOpportunities(
        all.filter(o => matchesFilters(o, query.filters)),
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

export async function exportOpportunities(
  filters: OpportunitiesQueryFilters
): Promise<ExportResult<Opportunity>> {
  return httpClient.request<ExportResult<Opportunity>>({
    method: 'GET',
    path: '/opportunities/export',
    params: {
      empresaId: filters.empresaId,
      search: filters.search,
      stage: filters.stage,
      owner: filters.owner,
    },
    mock: () => {
      const filtered = sortOpportunities(
        listOpportunities().filter(o => matchesFilters(o, filters))
      )
      return {
        items: structuredClone(filtered.slice(0, MAX_EXPORT_ROWS)),
        truncated: filtered.length > MAX_EXPORT_ROWS,
      }
    },
  })
}

function nextOpportunityCode(): string {
  const prefix = getCommercialSettingsSnapshot().opportunityPrefix || 'OPP'
  const count = listOpportunities().length + 1
  return `${prefix}-${String(count).padStart(3, '0')}`
}

export async function createOpportunity(
  empresaId: string,
  input: OpportunityFormInput,
  actorName = 'INNOV'
): Promise<Opportunity> {
  return httpClient.request<Opportunity>({
    method: 'POST',
    service: 'innov',
    path: '/innov/opportunities',
    body: { empresaId, ...input },
    mock: () => {
      if (!input.title.trim()) {
        throw new ApiError(400, 'CLIENT_ERROR', 'El nombre de la oportunidad es obligatorio.')
      }
      const now = new Date().toISOString()
      const created: Opportunity = {
        id: `opp-${Date.now()}`,
        code: nextOpportunityCode(),
        clientId: input.clientId,
        clientName: input.clientName.trim() || 'Sin cliente asignado',
        title: input.title.trim(),
        description: input.description.trim(),
        requestedService: input.requestedService.trim(),
        estimatedAmount: Number.isFinite(input.estimatedAmount)
          ? Math.max(0, input.estimatedAmount)
          : 0,
        currency: input.currency,
        probability: Math.min(100, Math.max(0, Math.round(input.probability))),
        owner: input.owner.trim() || actorName,
        nextAction: input.nextAction.trim(),
        followUpDate: input.followUpDate,
        notes: input.notes.trim(),
        stage: input.stage,
        history: [
          {
            id: `oh-${Date.now()}`,
            date: now,
            toStage: input.stage,
            note: `Oportunidad creada en etapa ${OPPORTUNITY_STAGE_META[input.stage].label}`,
            author: actorName,
          },
        ],
        createdAt: now,
        updatedAt: now,
      }
      addOpportunity(created)
      return structuredClone(created)
    },
  })
}

export async function updateOpportunity(
  empresaId: string,
  opportunityId: string,
  input: OpportunityFormInput,
  actorName = 'INNOV'
): Promise<Opportunity> {
  return httpClient.request<Opportunity>({
    method: 'PUT',
    service: 'innov',
    path: `/innov/opportunities/${opportunityId}`,
    body: { empresaId, ...input },
    mock: () => {
      const existing = findOpportunity(opportunityId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Oportunidad no encontrada.')
      const now = new Date().toISOString()
      const stageChanged = existing.stage !== input.stage
      const nextHistory = stageChanged
        ? [
            {
              id: `oh-${Date.now()}`,
              date: now,
              fromStage: existing.stage,
              toStage: input.stage,
              note: `Cambio de etapa a ${OPPORTUNITY_STAGE_META[input.stage].label}`,
              author: actorName,
            },
            ...existing.history,
          ]
        : existing.history
      const updated: Opportunity = {
        ...existing,
        clientId: input.clientId,
        clientName: input.clientName.trim() || existing.clientName,
        title: input.title.trim() || existing.title,
        description: input.description.trim(),
        requestedService: input.requestedService.trim(),
        estimatedAmount: Number.isFinite(input.estimatedAmount)
          ? Math.max(0, input.estimatedAmount)
          : existing.estimatedAmount,
        currency: input.currency,
        probability: Math.min(100, Math.max(0, Math.round(input.probability))),
        owner: input.owner.trim() || existing.owner,
        nextAction: input.nextAction.trim(),
        followUpDate: input.followUpDate,
        notes: input.notes.trim(),
        stage: input.stage,
        history: nextHistory,
        updatedAt: now,
      }
      replaceOpportunity(opportunityId, updated)
      return structuredClone(updated)
    },
  })
}

export async function changeOpportunityStage(
  empresaId: string,
  opportunityId: string,
  nextStage: OpportunityStage,
  note = '',
  actorName = 'INNOV'
): Promise<Opportunity> {
  return httpClient.request<Opportunity>({
    method: 'PATCH',
    service: 'innov',
    path: `/innov/opportunities/${opportunityId}/stage`,
    body: { empresaId, stage: nextStage, note },
    mock: () => {
      const existing = findOpportunity(opportunityId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Oportunidad no encontrada.')
      if (existing.stage === nextStage && !note.trim()) return structuredClone(existing)
      const now = new Date().toISOString()
      const updated: Opportunity = {
        ...existing,
        stage: nextStage,
        probability: OPPORTUNITY_STAGE_META[nextStage].defaultProbability,
        history: [
          {
            id: `oh-${Date.now()}`,
            date: now,
            fromStage: existing.stage,
            toStage: nextStage,
            note:
              note.trim() || `Etapa actualizada a ${OPPORTUNITY_STAGE_META[nextStage].label}`,
            author: actorName,
          },
          ...existing.history,
        ],
        updatedAt: now,
      }
      replaceOpportunity(opportunityId, updated)
      return structuredClone(updated)
    },
  })
}

export function linkOpportunityQuote(
  opportunityId: string,
  quoteId: string,
  quoteNumber: string,
  actorName = 'INNOV'
): void {
  const existing = findOpportunity(opportunityId)
  if (!existing) return
  const now = new Date().toISOString()
  const updated: Opportunity = {
    ...existing,
    convertedQuoteId: quoteId,
    convertedQuoteNumber: quoteNumber,
    stage:
      existing.stage === 'ganado' || existing.stage === 'perdido'
        ? existing.stage
        : 'presupuesto_enviado',
    history: [
      {
        id: `oh-${Date.now()}`,
        date: now,
        fromStage: existing.stage,
        toStage:
          existing.stage === 'ganado' || existing.stage === 'perdido'
            ? existing.stage
            : 'presupuesto_enviado',
        note: `Presupuesto generado: ${quoteNumber}`,
        author: actorName,
      },
      ...existing.history,
    ],
    updatedAt: now,
  }
  replaceOpportunity(opportunityId, updated)
}

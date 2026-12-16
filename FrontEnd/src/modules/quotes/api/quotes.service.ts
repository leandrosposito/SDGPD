import type { PageQuery, PageResult, ExportResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import type { Quote, QuoteFormInput, QuoteStatus } from '@/shared/types/quote.types'
import { httpClient } from '@/shared/api/httpClient'
import { ApiError } from '@/shared/api/ApiError'
import { getCommercialSettingsSnapshot } from '@/modules/settings/api/settingsPreferences.service'
import { linkOpportunityQuote } from '@/modules/opportunities/api/opportunities.service'
import { createContract } from '@/modules/contracts/api/contracts.service'
import { createProject } from '@/modules/projects/api/projects.service'
import { computeQuoteTotals } from './quoteCalculations'
import { addQuote, findQuote, listQuotes, replaceQuote } from './quotes.store'

export interface QuotesQueryFilters {
  empresaId: string
  search?: string
  status?: QuoteStatus
}

export type QuotesSortField = 'quoteNumber' | 'issueDate' | 'validUntil' | 'total'

export interface QuotesAggregates {
  total: number
  pendingCount: number
  approvedCount: number
  approvedArs: number
  approvedUsd: number
}

function resolveEffectiveStatus(q: Quote): QuoteStatus {
  if (
    (q.status === 'sent' || q.status === 'viewed') &&
    q.validUntil &&
    q.validUntil < new Date().toISOString().slice(0, 10)
  ) {
    return 'expired'
  }
  return q.status
}

function matchesFilters(q: Quote, filters: QuotesQueryFilters): boolean {
  const effectiveStatus = resolveEffectiveStatus(q)
  if (filters.status && effectiveStatus !== filters.status) return false
  if (filters.search) {
    const term = filters.search.trim().toLowerCase()
    if (term) {
      const hay = [q.quoteNumber, q.clientName, q.description, q.opportunityCode ?? '']
        .join(' ')
        .toLowerCase()
      if (!hay.includes(term)) return false
    }
  }
  return true
}

function sortQuotes(
  items: Quote[],
  sort?: PageQuery<QuotesQueryFilters, QuotesSortField>['sort']
): Quote[] {
  const copy = [...items]
  if (!sort) return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const dir = sort.direction === 'asc' ? 1 : -1
  return copy.sort((a, b) => {
    switch (sort.field) {
      case 'quoteNumber':
        return a.quoteNumber.localeCompare(b.quoteNumber) * dir
      case 'issueDate':
        return a.issueDate.localeCompare(b.issueDate) * dir
      case 'validUntil':
        return a.validUntil.localeCompare(b.validUntil) * dir
      case 'total':
        return (a.total - b.total) * dir
    }
  })
}

function computeAggregates(items: readonly Quote[]): QuotesAggregates {
  const approved = items.filter(q => q.status === 'approved')
  return {
    total: items.length,
    pendingCount: items.filter(q => {
      const s = resolveEffectiveStatus(q)
      return s === 'draft' || s === 'sent' || s === 'viewed'
    }).length,
    approvedCount: approved.length,
    approvedArs: approved.filter(q => q.currency === 'ARS').reduce((sum, q) => sum + q.total, 0),
    approvedUsd: approved.filter(q => q.currency === 'USD').reduce((sum, q) => sum + q.total, 0),
  }
}

export async function getQuotesPage(
  query: PageQuery<QuotesQueryFilters, QuotesSortField>,
  signal?: AbortSignal
): Promise<PageResult<Quote, QuotesAggregates>> {
  return httpClient.request<PageResult<Quote, QuotesAggregates>>({
    method: 'GET',
    service: 'innov',
    path: '/innov/quotes',
    params: {
      search: query.filters.search,
      status: query.filters.status,
      page: query.page,
      pageSize: query.pageSize,
    },
    signal,
    mock: () => {
      const all = listQuotes().map(q => ({ ...q, status: resolveEffectiveStatus(q) }))
      const filtered = sortQuotes(
        all.filter(q => matchesFilters(q, query.filters)),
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

export async function exportQuotes(filters: QuotesQueryFilters): Promise<ExportResult<Quote>> {
  return httpClient.request<ExportResult<Quote>>({
    method: 'GET',
    path: '/quotes/export',
    params: {
      search: filters.search,
      status: filters.status,
    },
    mock: () => {
      const filtered = sortQuotes(listQuotes().filter(q => matchesFilters(q, filters)))
      return {
        items: structuredClone(filtered.slice(0, MAX_EXPORT_ROWS)),
        truncated: filtered.length > MAX_EXPORT_ROWS,
      }
    },
  })
}

function nextQuoteNumber(): string {
  const prefix = getCommercialSettingsSnapshot().quotePrefix || 'PRE'
  const count = listQuotes().length + 1
  return `${prefix}-${String(count).padStart(3, '0')}`
}

export async function createQuote(_empresaId: string, input: QuoteFormInput): Promise<Quote> {
  return httpClient.request<Quote>({
    method: 'POST',
    service: 'innov',
    path: '/innov/quotes',
    body: input,
    mock: () => {
      if (!input.clientName.trim()) {
        throw new ApiError(400, 'CLIENT_ERROR', 'El cliente es obligatorio en el presupuesto.')
      }
      if (input.items.length === 0) {
        throw new ApiError(400, 'CLIENT_ERROR', 'Agregá al menos un concepto al presupuesto.')
      }
      const computed = computeQuoteTotals(input.items, input.taxRatePercent)
      const now = new Date().toISOString()
      const quoteNumber = nextQuoteNumber()
      const created: Quote = {
        id: `quo-${Date.now()}`,
        quoteNumber,
        clientId: input.clientId,
        clientName: input.clientName.trim(),
        opportunityId: input.opportunityId || undefined,
        opportunityCode: input.opportunityCode || undefined,
        issueDate: input.issueDate,
        validUntil: input.validUntil,
        currency: input.currency,
        description: input.description.trim(),
        commercialTerms: input.commercialTerms.trim(),
        paymentTerms: input.paymentTerms.trim(),
        notes: input.notes.trim(),
        taxRatePercent: input.taxRatePercent,
        items: computed.items,
        subtotal: computed.subtotal,
        discountTotal: computed.discountTotal,
        taxAmount: computed.taxAmount,
        total: computed.total,
        status: input.status,
        version: 1,
        versions: [
          {
            version: 1,
            savedAt: now,
            total: computed.total,
            currency: input.currency,
            status: input.status,
            note: 'Versión inicial',
          },
        ],
        shareToken: `${quoteNumber.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: now,
        updatedAt: now,
      }
      addQuote(created)
      if (created.opportunityId) {
        linkOpportunityQuote(created.opportunityId, created.id, created.quoteNumber)
      }
      return structuredClone(created)
    },
  })
}

export async function updateQuote(
  _empresaId: string,
  quoteId: string,
  input: QuoteFormInput,
  versionNote = 'Actualización de presupuesto'
): Promise<Quote> {
  return httpClient.request<Quote>({
    method: 'PUT',
    service: 'innov',
    path: `/innov/quotes/${quoteId}`,
    body: input,
    mock: () => {
      const existing = findQuote(quoteId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Presupuesto no encontrado.')
      const computed = computeQuoteTotals(input.items, input.taxRatePercent)
      const now = new Date().toISOString()
      const nextVersion = existing.version + 1
      const updated: Quote = {
        ...existing,
        clientId: input.clientId,
        clientName: input.clientName.trim() || existing.clientName,
        opportunityId: input.opportunityId || existing.opportunityId,
        opportunityCode: input.opportunityCode || existing.opportunityCode,
        issueDate: input.issueDate,
        validUntil: input.validUntil,
        currency: input.currency,
        description: input.description.trim(),
        commercialTerms: input.commercialTerms.trim(),
        paymentTerms: input.paymentTerms.trim(),
        notes: input.notes.trim(),
        taxRatePercent: input.taxRatePercent,
        items: computed.items,
        subtotal: computed.subtotal,
        discountTotal: computed.discountTotal,
        taxAmount: computed.taxAmount,
        total: computed.total,
        status: input.status,
        version: nextVersion,
        versions: [
          {
            version: nextVersion,
            savedAt: now,
            total: computed.total,
            currency: input.currency,
            status: input.status,
            note: versionNote,
          },
          ...existing.versions,
        ],
        updatedAt: now,
      }
      replaceQuote(quoteId, updated)
      return structuredClone(updated)
    },
  })
}

export async function updateQuoteStatus(
  _empresaId: string,
  quoteId: string,
  status: QuoteStatus,
  approvedBy?: string
): Promise<{ id: string; status: QuoteStatus }> {
  return httpClient.request<{ id: string; status: QuoteStatus }>({
    method: 'PATCH',
    service: 'innov',
    path: `/innov/quotes/${quoteId}/status`,
    body: { status, approvedBy },
    mock: () => {
      const existing = findQuote(quoteId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Presupuesto no encontrado.')
      const now = new Date().toISOString()
      const updated: Quote = {
        ...existing,
        status,
        viewedAt: status === 'viewed' ? now : existing.viewedAt,
        approvedAt: status === 'approved' ? now : existing.approvedAt,
        approvedBy: status === 'approved' ? approvedBy || existing.clientName : existing.approvedBy,
        updatedAt: now,
      }
      replaceQuote(quoteId, updated)
      return { id: updated.id, status: updated.status }
    },
  })
}

export async function duplicateQuote(empresaId: string, quoteId: string): Promise<Quote> {
  const existing = findQuote(quoteId)
  if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Presupuesto no encontrado.')
  const validityDays = getCommercialSettingsSnapshot().defaultQuoteValidityDays || 15
  const today = new Date()
  const validUntil = new Date(today)
  validUntil.setDate(validUntil.getDate() + validityDays)
  return createQuote(empresaId, {
    clientId: existing.clientId,
    clientName: existing.clientName,
    opportunityId: existing.opportunityId,
    opportunityCode: existing.opportunityCode,
    issueDate: today.toISOString().slice(0, 10),
    validUntil: validUntil.toISOString().slice(0, 10),
    currency: existing.currency,
    description: `${existing.description} (Copia)`,
    commercialTerms: existing.commercialTerms,
    paymentTerms: existing.paymentTerms,
    notes: existing.notes,
    taxRatePercent: existing.taxRatePercent,
    status: 'draft',
    items: existing.items.map(i => ({
      name: i.name,
      description: i.description,
      quantity: i.quantity,
      unit: i.unit,
      unitPrice: i.unitPrice,
      discountPercent: i.discountPercent,
    })),
  })
}

export async function convertQuoteToContractAndProject(
  empresaId: string,
  quoteId: string
): Promise<{ contractId: string; projectId: string }> {
  const idempotencyKey = crypto.randomUUID()
  return httpClient.request<{ contractId: string; projectId: string }>({
    method: 'POST',
    service: 'innov',
    path: `/innov/quotes/${quoteId}/convert`,
    idempotencyKey,
    mock: async () => {
      const existing = findQuote(quoteId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Presupuesto no encontrado.')
      if (existing.convertedContractId || existing.convertedProjectId) {
        throw new ApiError(
          409,
          'CLIENT_ERROR',
          'Este presupuesto ya fue convertido a contrato y proyecto (sin duplicados).'
        )
      }
      if (existing.status !== 'approved') {
        throw new ApiError(
          409,
          'CLIENT_ERROR',
          'Solo se pueden convertir presupuestos aprobados.'
        )
      }

      const today = new Date().toISOString().slice(0, 10)
      const scopeSummary = existing.items.map(i => `• ${i.name} (${i.quantity} ${i.unit})`).join('\n')
      const project = await createProject(empresaId, {
        name: existing.description || `Proyecto ${existing.quoteNumber}`,
        clientId: existing.clientId,
        clientName: existing.clientName,
        quoteId: existing.id,
        quoteNumber: existing.quoteNumber,
        description: existing.notes || existing.description,
        scope: scopeSummary,
        stack: '',
        repoUrl: '',
        license: 'MIT',
        status: 'planning',
        budget: existing.total,
        currency: existing.currency,
        startDate: today,
        targetDate: existing.validUntil || '',
        progress: 0,
      })
      const contract = await createContract(empresaId, {
        title: `Contrato ${existing.quoteNumber} — ${existing.description || existing.clientName}`,
        clientId: existing.clientId,
        clientName: existing.clientName,
        projectId: project.id,
        projectName: project.name,
        quoteId: existing.id,
        quoteNumber: existing.quoteNumber,
        type: 'development',
        license: 'MIT',
        amount: existing.total,
        currency: existing.currency,
        billingCycle: 'milestone',
        startDate: today,
        endDate: '',
        status: 'draft',
        termsSummary: `${existing.commercialTerms}\n\nConceptos:\n${scopeSummary}`.trim(),
        commercialConditions: existing.paymentTerms,
      })

      replaceQuote(quoteId, {
        ...existing,
        convertedContractId: contract.id,
        convertedProjectId: project.id,
        updatedAt: new Date().toISOString(),
      })
      return { contractId: contract.id, projectId: project.id }
    },
  })
}

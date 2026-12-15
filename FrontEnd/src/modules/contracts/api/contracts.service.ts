import type {
  Contract,
  ContractFormInput,
  ContractStatus,
  ContractType,
} from '@/shared/types/contract.types'
import type { PageQuery, PageResult, ExportResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import { httpClient } from '@/shared/api/httpClient'
import { ApiError } from '@/shared/api/ApiError'
import { getCommercialSettingsSnapshot } from '@/modules/settings/api/settingsPreferences.service'
import { listContracts, findContract, addContract, replaceContract } from './contracts.store'

export interface ContractsQueryFilters {
  empresaId: string
  search?: string
  status?: ContractStatus
  type?: ContractType
}

export type ContractsSortField = 'contractNumber' | 'title' | 'startDate' | 'amount'

export interface ContractsAggregates {
  total: number
  activeOrSigned: number
  pendingSignature: number
  completed: number
}

function matchesFilters(contract: Contract, filters: ContractsQueryFilters): boolean {
  if (filters.status && contract.status !== filters.status) return false
  if (filters.type && contract.type !== filters.type) return false
  if (filters.search) {
    const q = filters.search.trim().toLowerCase()
    if (q) {
      const hay = [
        contract.contractNumber,
        contract.title,
        contract.clientName,
        contract.projectName ?? '',
        contract.quoteNumber ?? '',
        contract.license,
      ]
        .join(' ')
        .toLowerCase()
      if (!hay.includes(q)) return false
    }
  }
  return true
}

function sortContracts(
  items: Contract[],
  sort?: PageQuery<ContractsQueryFilters, ContractsSortField>['sort']
): Contract[] {
  const copy = [...items]
  if (!sort) {
    return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
  const dir = sort.direction === 'asc' ? 1 : -1
  return copy.sort((a, b) => {
    switch (sort.field) {
      case 'contractNumber':
        return a.contractNumber.localeCompare(b.contractNumber) * dir
      case 'title':
        return a.title.localeCompare(b.title) * dir
      case 'startDate':
        return a.startDate.localeCompare(b.startDate) * dir
      case 'amount':
        return (a.amount - b.amount) * dir
    }
  })
}

function computeAggregates(items: readonly Contract[]): ContractsAggregates {
  return {
    total: items.length,
    activeOrSigned: items.filter(c => c.status === 'active' || c.status === 'signed').length,
    pendingSignature: items.filter(c => c.status === 'draft' || c.status === 'sent').length,
    completed: items.filter(c => c.status === 'completed').length,
  }
}

export async function getContractsPage(
  query: PageQuery<ContractsQueryFilters, ContractsSortField>,
  signal?: AbortSignal
): Promise<PageResult<Contract, ContractsAggregates>> {
  return httpClient.request<PageResult<Contract, ContractsAggregates>>({
    method: 'GET',
    service: 'innov',
    path: '/innov/contracts',
    params: {
      empresaId: query.filters.empresaId,
      search: query.filters.search,
      status: query.filters.status,
      type: query.filters.type,
      page: query.page,
      pageSize: query.pageSize,
    },
    signal,
    mock: () => {
      const all = listContracts()
      const filtered = sortContracts(
        all.filter(c => matchesFilters(c, query.filters)),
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

export async function exportContracts(
  filters: ContractsQueryFilters
): Promise<ExportResult<Contract>> {
  return httpClient.request<ExportResult<Contract>>({
    method: 'GET',
    path: '/contracts/export',
    params: {
      empresaId: filters.empresaId,
      search: filters.search,
      status: filters.status,
      type: filters.type,
    },
    mock: () => {
      const filtered = sortContracts(listContracts().filter(c => matchesFilters(c, filters)))
      const truncated = filtered.length > MAX_EXPORT_ROWS
      return {
        items: structuredClone(filtered.slice(0, MAX_EXPORT_ROWS)),
        truncated,
      }
    },
  })
}

function nextContractNumber(): string {
  const prefix = getCommercialSettingsSnapshot().contractPrefix || 'CTR'
  const count = listContracts().length + 1
  return `${prefix}-${String(count).padStart(3, '0')}`
}

export async function createContract(
  empresaId: string,
  input: ContractFormInput
): Promise<Contract> {
  return httpClient.request<Contract>({
    method: 'POST',
    service: 'innov',
    path: '/innov/contracts',
    body: { empresaId, ...input },
    mock: () => {
      if (!input.title.trim()) {
        throw new ApiError(400, 'CLIENT_ERROR', 'El título del contrato es obligatorio.')
      }
      const now = new Date().toISOString()
      const amount = Number.isFinite(input.amount) ? Math.max(0, input.amount) : 0
      const created: Contract = {
        id: `ctr-${Date.now()}`,
        contractNumber: nextContractNumber(),
        title: input.title.trim(),
        clientId: input.clientId,
        clientName: input.clientName.trim() || 'Cliente sin asignar',
        projectId: input.projectId || undefined,
        projectName: input.projectName?.trim() || undefined,
        quoteId: input.quoteId || undefined,
        quoteNumber: input.quoteNumber?.trim() || undefined,
        type: input.type,
        templateName: input.templateName?.trim() || undefined,
        license: input.license.trim() || 'MIT',
        amount,
        currency: input.currency,
        billingCycle: input.billingCycle,
        startDate: input.startDate,
        endDate: input.endDate,
        status: input.status,
        termsSummary: input.termsSummary.trim(),
        commercialConditions: input.commercialConditions?.trim() || undefined,
        cancellationTerms: input.cancellationTerms?.trim() || undefined,
        version: 1,
        versions: [
          {
            version: 1,
            savedAt: now,
            amount,
            currency: input.currency,
            status: input.status,
            note: input.versionNote?.trim() || 'Versión inicial',
          },
        ],
        createdAt: now,
        updatedAt: now,
      }
      addContract(created)
      return structuredClone(created)
    },
  })
}

export async function updateContract(
  empresaId: string,
  contractId: string,
  input: ContractFormInput
): Promise<Contract> {
  return httpClient.request<Contract>({
    method: 'PUT',
    service: 'innov',
    path: `/innov/contracts/${contractId}`,
    body: { empresaId, ...input },
    mock: () => {
      const existing = findContract(contractId)
      if (!existing) {
        throw new ApiError(404, 'CLIENT_ERROR', 'Contrato no encontrado.')
      }
      const now = new Date().toISOString()
      const nextVersion = (existing.version ?? 1) + 1
      const amount = Number.isFinite(input.amount) ? Math.max(0, input.amount) : existing.amount
      const updated: Contract = {
        ...existing,
        title: input.title.trim() || existing.title,
        clientId: input.clientId,
        clientName: input.clientName.trim() || existing.clientName,
        projectId: input.projectId || undefined,
        projectName: input.projectName?.trim() || undefined,
        quoteId: input.quoteId || existing.quoteId,
        quoteNumber: input.quoteNumber?.trim() || existing.quoteNumber,
        type: input.type,
        templateName: input.templateName?.trim() || existing.templateName,
        license: input.license.trim() || existing.license,
        amount,
        currency: input.currency,
        billingCycle: input.billingCycle,
        startDate: input.startDate,
        endDate: input.endDate,
        status: input.status,
        termsSummary: input.termsSummary.trim(),
        commercialConditions: input.commercialConditions?.trim() || undefined,
        cancellationTerms: input.cancellationTerms?.trim() || undefined,
        version: nextVersion,
        versions: [
          {
            version: nextVersion,
            savedAt: now,
            amount,
            currency: input.currency,
            status: input.status,
            note: input.versionNote?.trim() || `Modificación v${nextVersion}`,
          },
          ...(existing.versions ?? []),
        ],
        updatedAt: now,
      }
      replaceContract(contractId, updated)
      return structuredClone(updated)
    },
  })
}

export async function updateContractStatus(
  empresaId: string,
  contractId: string,
  status: ContractStatus
): Promise<Contract> {
  return httpClient.request<Contract>({
    method: 'PATCH',
    service: 'innov',
    path: `/innov/contracts/${contractId}/status`,
    body: { empresaId, status },
    mock: () => {
      const existing = findContract(contractId)
      if (!existing) {
        throw new ApiError(404, 'CLIENT_ERROR', 'Contrato no encontrado.')
      }
      const updated: Contract = {
        ...existing,
        status,
        updatedAt: new Date().toISOString(),
      }
      replaceContract(contractId, updated)
      return structuredClone(updated)
    },
  })
}

export async function registerContractAcceptance(
  empresaId: string,
  contractId: string,
  acceptedBy: string,
  method: string,
  note?: string
): Promise<Contract> {
  return httpClient.request<Contract>({
    method: 'POST',
    service: 'innov',
    path: `/innov/contracts/${contractId}/acceptance`,
    body: { empresaId, acceptedBy, method, note },
    mock: () => {
      const existing = findContract(contractId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Contrato no encontrado.')
      if (!acceptedBy.trim()) {
        throw new ApiError(400, 'CLIENT_ERROR', 'Indicá el nombre de quien acepta el acuerdo.')
      }
      const now = new Date().toISOString()
      const updated: Contract = {
        ...existing,
        status: existing.status === 'draft' || existing.status === 'sent' ? 'signed' : existing.status,
        acceptanceRecord: {
          acceptedBy: acceptedBy.trim(),
          acceptedAt: now,
          method: method.trim() || 'Aceptación comercial registrada',
          note: note?.trim() || undefined,
        },
        updatedAt: now,
      }
      replaceContract(contractId, updated)
      return structuredClone(updated)
    },
  })
}

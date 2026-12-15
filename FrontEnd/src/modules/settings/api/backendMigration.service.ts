import { httpClient, isHttpService } from '@/shared/api/httpClient'
import { listClients } from '@/modules/clients/api/clients.store'
import { exportClientCrmMap } from '@/modules/clients/api/clientCrm.store'
import { listOpportunities } from '@/modules/opportunities/api/opportunities.store'
import { listQuotes } from '@/modules/quotes/api/quotes.store'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import { listProjects } from '@/modules/projects/api/projects.store'
import { listTasks } from '@/modules/tasks/api/tasks.store'
import { listDocuments } from '@/modules/documents/api/documents.store'
import {
  listAllCashTransactionsRawSnapshot,
  listCashAccountsSnapshot,
  listCashClosingsHistorySnapshot,
  listCurrencyConversionsSnapshot,
  listReceivablesSnapshot,
} from '@/modules/cash/api/cash.service'
import { getCompanyProfileSnapshot } from './companyProfile.service'
import {
  getCommercialSettingsSnapshot,
  getSystemPreferencesSnapshot,
} from './settingsPreferences.service'

export interface LocalMigrationInspection {
  counts: {
    clients: number
    opportunities: number
    quotes: number
    contracts: number
    projects: number
    tasks: number
    documents: number
    cashAccounts: number
    cashTransactions: number
    receivables: number
    cashClosings: number
  }
  warnings: string[]
  isBackendHttpEnabled: boolean
}

export interface LocalMigrationResult {
  migratedAt: string
  inserted: Record<string, number>
  skippedExisting: Record<string, number>
  warnings: string[]
}

export function buildFullLocalBackupPayload() {
  const companyProfile = getCompanyProfileSnapshot()
  return {
    version: 3 as const,
    exportedAt: new Date().toISOString(),
    company: companyProfile.tradeName || 'INNOV Company',
    companyProfile,
    commercialSettings: getCommercialSettingsSnapshot(),
    systemPreferences: getSystemPreferencesSnapshot(),
    clients: listClients(),
    clientCrm: exportClientCrmMap(),
    opportunities: listOpportunities(),
    quotes: listQuotes(),
    contracts: listContracts(),
    projects: listProjects(),
    tasks: listTasks(),
    documents: listDocuments(),
    cashAccounts: listCashAccountsSnapshot().map(acc => ({
      id: acc.id,
      name: acc.name,
      kind: acc.kind,
      currency: acc.currency,
      initialBalance: acc.initialBalance,
      isDefault: acc.isDefault,
    })),
    cashTransactions: listAllCashTransactionsRawSnapshot(),
    cashConversions: listCurrencyConversionsSnapshot(),
    receivables: listReceivablesSnapshot(),
    cashClosings: listCashClosingsHistorySnapshot(),
  }
}

export function inspectLocalDataForMigration(): LocalMigrationInspection {
  const payload = buildFullLocalBackupPayload()
  const warnings: string[] = []
  const clientIds = new Set<string>(payload.clients.map(c => String(c.id)))
  const quoteIds = new Set(payload.quotes.map(q => q.id))

  for (const opp of payload.opportunities) {
    if (opp.clientId && !clientIds.has(opp.clientId)) {
      warnings.push(`Oportunidad ${opp.code} referencia cliente ${opp.clientId} no encontrado en local.`)
    }
  }
  for (const ctr of payload.contracts) {
    if (ctr.quoteId && !quoteIds.has(ctr.quoteId)) {
      warnings.push(`Contrato ${ctr.contractNumber} referencia presupuesto ${ctr.quoteId} inexistente.`)
    }
  }

  return {
    counts: {
      clients: payload.clients.length,
      opportunities: payload.opportunities.length,
      quotes: payload.quotes.length,
      contracts: payload.contracts.length,
      projects: payload.projects.length,
      tasks: payload.tasks.length,
      documents: payload.documents.length,
      cashAccounts: payload.cashAccounts.length,
      cashTransactions: payload.cashTransactions.length,
      receivables: payload.receivables.length,
      cashClosings: payload.cashClosings.length,
    },
    warnings,
    isBackendHttpEnabled: isHttpService('innov'),
  }
}

/**
 * Ejecuta la migracion controlada hacia PostgreSQL cuando el backend HTTP
 * esta habilitado. Conserva identificadores y relaciones, evita duplicados
 * en servidor via ON CONFLICT DO NOTHING y NUNCA borra los datos locales.
 */
export async function executeControlledBackendMigration(
  empresaId: string
): Promise<LocalMigrationResult> {
  const inspection = inspectLocalDataForMigration()
  const payload = buildFullLocalBackupPayload()

  return httpClient.request<LocalMigrationResult>({
    method: 'POST',
    service: 'innov',
    path: '/innov/migrate-local',
    body: { empresaId, backup: payload },
    mock: () => {
      throw new Error(
        `Backend HTTP no habilitado aún (VITE_API_MODE=mock). Descargá el backup JSON v3 con ${inspection.counts.clients} cliente(s), ${inspection.counts.quotes} presupuesto(s) y ${inspection.counts.cashTransactions} movimiento(s) para importarlo cuando actives VITE_API_MODE=http.`
      )
    },
  })
}

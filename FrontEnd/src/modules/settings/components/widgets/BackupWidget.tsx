import { useRef, useState, type ChangeEvent, type FC } from 'react'
import { Database, Download, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { useSessionStore } from '@/shared/state/useSessionStore'
import { replaceAllClientCrmProfiles } from '@/modules/clients/api/clientCrm.store'
import { replaceAllOpportunities } from '@/modules/opportunities/api/opportunities.store'
import { replaceAllQuotes } from '@/modules/quotes/api/quotes.store'
import { replaceAllContracts } from '@/modules/contracts/api/contracts.store'
import { replaceAllProjects } from '@/modules/projects/api/projects.store'
import { replaceAllTasks } from '@/modules/tasks/api/tasks.store'
import { replaceAllDocuments } from '@/modules/documents/api/documents.store'
import {
  replaceAllCashAccounts,
  replaceAllCashClosings,
  replaceAllCashTransactions,
  replaceAllCurrencyConversions,
  replaceAllReceivables,
} from '@/modules/cash/api/cash.service'
import { replaceCompanyProfile } from '@/modules/settings/api/companyProfile.service'
import {
  replaceCommercialSettings,
  replaceSystemPreferences,
} from '@/modules/settings/api/settingsPreferences.service'
import { parseInnovBackupJson } from '@/modules/settings/api/backupSchema'
import {
  buildFullLocalBackupPayload,
  executeControlledBackendMigration,
  inspectLocalDataForMigration,
} from '@/modules/settings/api/backendMigration.service'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'
import type {
  CashAccount,
  CashClosing,
  CashTransaction,
  CurrencyConversionRecord,
  ReceivablePayable,
} from '@/shared/types/cash.types'
import type { CompanyProfile } from '@/shared/types/companyProfile.types'
import type { ClientCrmProfile } from '@/shared/types/clientCrm.types'
import type { Contract } from '@/shared/types/contract.types'
import type { DocumentRecord } from '@/shared/types/document.types'
import type { Opportunity } from '@/shared/types/opportunity.types'
import type { Project } from '@/shared/types/project.types'
import type { Quote } from '@/shared/types/quote.types'
import type {
  CommercialSettings,
  SystemPreferences,
} from '@/shared/types/settingsPreferences.types'
import type { TaskItem } from '@/shared/types/task.types'
import '@/modules/settings/SettingsPage.css'

interface BackupLogEntry {
  id: string
  at: string
  action: 'export' | 'restore' | 'migrate'
  summary: string
}

const BACKUP_HISTORY_KEY = 'backup_history'

export const BackupWidget: FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const empresaId = useSessionStore(s => s.session?.company.id) ?? ''
  const [history, setHistory] = useState<BackupLogEntry[]>(() =>
    readPersisted<BackupLogEntry[]>(BACKUP_HISTORY_KEY, [])
  )
  const [isMigrating, setIsMigrating] = useState(false)

  const inspection = inspectLocalDataForMigration()
  const payloadPreview = buildFullLocalBackupPayload()

  function appendLog(action: BackupLogEntry['action'], summary: string) {
    const next: BackupLogEntry[] = [
      { id: `bk-${Date.now()}`, at: new Date().toISOString(), action, summary },
      ...history,
    ].slice(0, 8)
    setHistory(next)
    writePersisted(BACKUP_HISTORY_KEY, next)
  }

  function downloadBackupObject(payload: ReturnType<typeof buildFullLocalBackupPayload>) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `innov-backup-v3-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  function handleExportBackup() {
    const payload = buildFullLocalBackupPayload()
    downloadBackupObject(payload)
    appendLog(
      'export',
      `Exportado (${payload.clients.length} clientes, ${payload.quotes.length} presup., ${payload.contracts.length} contratos, ${payload.cashTransactions.length} mov.)`
    )
    toast.success('Backup JSON completo (v3) descargado.')
  }

  async function handleImportBackup(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = parseInnovBackupJson(text)
      if (!parsed.ok) {
        toast.error(parsed.error)
        return
      }
      const data = parsed.data
      writePersisted('clients', data.clients)
      replaceAllProjects(data.projects as unknown as Project[])
      replaceAllContracts(data.contracts as unknown as Contract[])
      replaceAllCashTransactions(data.cashTransactions as unknown as CashTransaction[])
      if (data.cashClosings) {
        replaceAllCashClosings(data.cashClosings as unknown as CashClosing[])
      }
      if (data.companyProfile) {
        replaceCompanyProfile(data.companyProfile as unknown as CompanyProfile)
      }
      if (data.opportunities) replaceAllOpportunities(data.opportunities as unknown as Opportunity[])
      if (data.quotes) replaceAllQuotes(data.quotes as unknown as Quote[])
      if (data.tasks) replaceAllTasks(data.tasks as unknown as TaskItem[])
      if (data.documents) replaceAllDocuments(data.documents as unknown as DocumentRecord[])
      if (data.clientCrm) {
        replaceAllClientCrmProfiles(data.clientCrm as unknown as Record<string, ClientCrmProfile>)
      }
      if (data.cashAccounts) {
        replaceAllCashAccounts(data.cashAccounts as unknown as CashAccount[])
      }
      if (data.cashConversions) {
        replaceAllCurrencyConversions(data.cashConversions as unknown as CurrencyConversionRecord[])
      }
      if (data.receivables) {
        replaceAllReceivables(data.receivables as unknown as ReceivablePayable[])
      }
      if (data.commercialSettings) {
        replaceCommercialSettings(data.commercialSettings as unknown as CommercialSettings)
      }
      if (data.systemPreferences) {
        replaceSystemPreferences(data.systemPreferences as unknown as SystemPreferences)
      }

      appendLog('restore', `Restaurado v${data.version} (${data.clients.length} clientes)`)
      toast.success('Backup validado y restaurado. Recargando el sistema...')
      setTimeout(() => window.location.reload(), 600)
    } catch {
      toast.error('No se pudo leer el archivo JSON de backup.')
    } finally {
      e.target.value = ''
    }
  }

  async function handleMigrateToBackend() {
    setIsMigrating(true)
    try {
      // Resguardo preventivo obligatorio antes de migrar a PostgreSQL
      const preventive = buildFullLocalBackupPayload()
      downloadBackupObject(preventive)
      const result = await executeControlledBackendMigration(empresaId)
      appendLog('migrate', `Migrado a PostgreSQL (${Object.keys(result.inserted).length} tablas)`)
      toast.success('Datos migrados a PostgreSQL conservando respaldos locales.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo completar la migración.')
    } finally {
      setIsMigrating(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      {/* Estado actual */}
      <div
        className="settings-widget"
        style={{ borderColor: 'var(--color-accent)', background: 'var(--color-bg-subtle)' }}
      >
        <div className="settings-widget__title" style={{ color: 'var(--color-accent-light)' }}>
          Estado del Entorno INNOV
        </div>
        <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)' }}>
          Empresa activa: <strong>{payloadPreview.companyProfile.tradeName}</strong>
        </div>
        <ul
          style={{
            margin: 0,
            paddingLeft: '1.1rem',
            fontSize: 'var(--font-size-xs)',
            color: 'var(--color-text-primary)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.2rem',
          }}
        >
          <li>{inspection.counts.clients} cliente(s) · {inspection.counts.opportunities} oport.</li>
          <li>{inspection.counts.quotes} presupuesto(s) · {inspection.counts.contracts} contrato(s)</li>
          <li>{inspection.counts.projects} proyecto(s) · {inspection.counts.tasks} tarea(s)</li>
          <li>{inspection.counts.documents} documento(s) · {inspection.counts.cashAccounts} cuenta(s)</li>
          <li>{inspection.counts.cashTransactions} mov. caja · {inspection.counts.receivables} por cobrar/pagar</li>
        </ul>
      </div>

      {/* Backup JSON */}
      <div className="settings-widget">
        <div className="settings-widget__title">Resguardo y Portabilidad (v3)</div>
        <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
          Exporta e importa todos los módulos (v1/v2/v3) validados con esquema Zod antes de restaurar.
        </div>
        <button
          type="button"
          className="client-modal-btn client-modal-btn--primary"
          onClick={handleExportBackup}
        >
          <Download size={16} aria-hidden="true" />
          Descargar Backup Completo (.json)
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={e => void handleImportBackup(e)}
          style={{ display: 'none' }}
        />
        <button
          type="button"
          className="client-modal-btn client-modal-btn--outline"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={16} aria-hidden="true" />
          Restaurar desde Backup
        </button>

        <button
          type="button"
          className="client-modal-btn client-modal-btn--outline"
          onClick={() => void handleMigrateToBackend()}
          disabled={isMigrating}
          title="Descarga backup preventivo e importa registros locales hacia PostgreSQL cuando el backend esté conectado"
        >
          <Database size={16} aria-hidden="true" />
          {isMigrating ? 'Migrando...' : 'Migrar Local → PostgreSQL'}
        </button>

        {history.length > 0 && (
          <div style={{ marginTop: 'var(--space-2)', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--color-text-tertiary)', textTransform: 'uppercase' }}>
              Historial reciente
            </span>
            {history.slice(0, 4).map(item => (
              <div key={item.id} style={{ fontSize: '0.72rem', color: 'var(--color-text-secondary)' }}>
                {new Date(item.at).toLocaleDateString('es-AR')} · {item.summary}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

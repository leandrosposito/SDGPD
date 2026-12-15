import { z } from 'zod'

// ============================================================
// backupSchema — Validacion estricta de archivos JSON de backup.
// Sin alias '@/' para poder testearla directo con `node --test`.
// Compatible hacia atras con v1/v2 y extendido a v3 (todos los
// modulos INNOV: CRM, oportunidades, presupuestos, tareas, docs,
// cuentas, conversiones, por cobrar y configuraciones).
// ============================================================

const idNamedSchema = z
  .object({
    id: z.string().min(1),
  })
  .passthrough()

const clientRecordSchema = z
  .object({
    id: z.string().min(1),
    clientName: z.string().min(1),
  })
  .passthrough()

const projectRecordSchema = z
  .object({
    id: z.string().min(1),
    code: z.string().min(1),
    name: z.string().min(1),
  })
  .passthrough()

const contractRecordSchema = z
  .object({
    id: z.string().min(1),
    contractNumber: z.string().min(1),
    title: z.string().min(1),
  })
  .passthrough()

const cashTxRecordSchema = z
  .object({
    id: z.string().min(1),
    type: z.enum(['income', 'expense']),
    amount: z.number().finite().nonnegative(),
  })
  .passthrough()

const cashClosingRecordSchema = z
  .object({
    id: z.string().min(1),
    closedAt: z.string().min(1),
    systemBalance: z.number().finite(),
    countedAmount: z.number().finite(),
    difference: z.number().finite(),
  })
  .passthrough()

const companyProfileSchema = z
  .object({
    tradeName: z.string().min(1),
    legalName: z.string().min(1),
  })
  .passthrough()

export const innovBackupSchema = z.object({
  version: z.number().int().min(1),
  exportedAt: z.string().min(1),
  company: z.string().min(1),
  clients: z.array(clientRecordSchema),
  projects: z.array(projectRecordSchema),
  contracts: z.array(contractRecordSchema),
  cashTransactions: z.array(cashTxRecordSchema),
  cashClosings: z.array(cashClosingRecordSchema).optional(),
  companyProfile: companyProfileSchema.optional(),
  // v3 INNOV modules (opcionales para mantener compatibilidad con backups v1/v2)
  opportunities: z.array(idNamedSchema).optional(),
  quotes: z.array(idNamedSchema).optional(),
  tasks: z.array(idNamedSchema).optional(),
  documents: z.array(idNamedSchema).optional(),
  clientCrm: z.record(z.string(), z.unknown()).optional(),
  cashAccounts: z.array(idNamedSchema).optional(),
  cashConversions: z.array(idNamedSchema).optional(),
  receivables: z.array(idNamedSchema).optional(),
  commercialSettings: z.record(z.string(), z.unknown()).optional(),
  systemPreferences: z.record(z.string(), z.unknown()).optional(),
})

export type ValidatedInnovBackup = z.infer<typeof innovBackupSchema>

export function parseInnovBackupJson(rawText: string):
  | { ok: true; data: ValidatedInnovBackup }
  | { ok: false; error: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return { ok: false, error: 'El archivo no es un JSON válido.' }
  }
  const result = innovBackupSchema.safeParse(parsed)
  if (!result.success) {
    return {
      ok: false,
      error: 'El archivo no coincide con la estructura de backup de INNOV Company.',
    }
  }
  return { ok: true, data: result.data }
}

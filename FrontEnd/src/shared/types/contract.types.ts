// ============================================================
// SHARED TYPE DEFINITIONS — Contracts domain (INNOV)
// ============================================================

export type ContractStatus =
  | 'draft'
  | 'sent'
  | 'signed'
  | 'active'
  | 'completed'
  | 'expired'
  | 'cancelled'

export type ContractType =
  | 'development'
  | 'maintenance'
  | 'support'
  | 'consulting'
  | 'open_source_custom'

export type ContractBillingCycle = 'one_time' | 'monthly' | 'milestone'

export type ContractCurrency = 'ARS' | 'USD'

export interface ContractVersionSnapshot {
  version: number
  savedAt: string
  amount: number
  currency: ContractCurrency
  status: ContractStatus
  note: string
}

export interface ContractAcceptanceRecord {
  acceptedBy: string
  acceptedAt: string
  method: string
  note?: string
}

export interface Contract {
  id: string
  contractNumber: string
  title: string
  clientId: string
  clientName: string
  projectId?: string
  projectName?: string
  quoteId?: string
  quoteNumber?: string
  type: ContractType
  templateName?: string
  license: string
  amount: number
  currency: ContractCurrency
  billingCycle: ContractBillingCycle
  startDate: string
  endDate: string
  status: ContractStatus
  termsSummary: string
  commercialConditions?: string
  cancellationTerms?: string
  version?: number
  versions?: ContractVersionSnapshot[]
  acceptanceRecord?: ContractAcceptanceRecord
  createdAt: string
  updatedAt?: string
}

export interface ContractFormInput {
  title: string
  clientId: string
  clientName: string
  projectId?: string
  projectName?: string
  quoteId?: string
  quoteNumber?: string
  type: ContractType
  templateName?: string
  license: string
  amount: number
  currency: ContractCurrency
  billingCycle: ContractBillingCycle
  startDate: string
  endDate: string
  status: ContractStatus
  termsSummary: string
  commercialConditions?: string
  cancellationTerms?: string
  versionNote?: string
}

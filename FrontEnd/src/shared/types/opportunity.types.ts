// ============================================================
// SHARED TYPE DEFINITIONS — CRM Opportunities (INNOV)
// ============================================================

export type OpportunityStage =
  | 'nuevo_contacto'
  | 'contactado'
  | 'reunion_pendiente'
  | 'reunion_realizada'
  | 'presupuesto_solicitado'
  | 'presupuesto_enviado'
  | 'negociacion'
  | 'ganado'
  | 'perdido'

export type OpportunityCurrency = 'ARS' | 'USD'

export interface OpportunityHistoryEntry {
  id: string
  date: string
  fromStage?: OpportunityStage
  toStage: OpportunityStage
  note: string
  author: string
}

export interface Opportunity {
  id: string
  code: string
  clientId: string
  clientName: string
  title: string
  description: string
  requestedService: string
  estimatedAmount: number
  currency: OpportunityCurrency
  probability: number
  owner: string
  nextAction: string
  followUpDate: string
  notes: string
  stage: OpportunityStage
  convertedQuoteId?: string
  convertedQuoteNumber?: string
  history: OpportunityHistoryEntry[]
  createdAt: string
  updatedAt: string
}

export interface OpportunityFormInput {
  clientId: string
  clientName: string
  title: string
  description: string
  requestedService: string
  estimatedAmount: number
  currency: OpportunityCurrency
  probability: number
  owner: string
  nextAction: string
  followUpDate: string
  notes: string
  stage: OpportunityStage
}

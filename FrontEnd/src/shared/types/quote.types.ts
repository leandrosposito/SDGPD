// ============================================================
// SHARED TYPE DEFINITIONS — Commercial Quotes (INNOV)
// ============================================================

export type QuoteStatus =
  | 'draft'
  | 'sent'
  | 'viewed'
  | 'approved'
  | 'rejected'
  | 'expired'
  | 'cancelled'

export type QuoteCurrency = 'ARS' | 'USD'

export interface QuoteItem {
  id: string
  name: string
  description: string
  quantity: number
  unit: string
  unitPrice: number
  discountPercent: number
  subtotal: number
}

export interface QuoteVersionSnapshot {
  version: number
  savedAt: string
  total: number
  currency: QuoteCurrency
  status: QuoteStatus
  note: string
}

export interface Quote {
  id: string
  quoteNumber: string
  clientId: string
  clientName: string
  opportunityId?: string
  opportunityCode?: string
  issueDate: string
  validUntil: string
  currency: QuoteCurrency
  description: string
  commercialTerms: string
  paymentTerms: string
  notes: string
  taxRatePercent: number
  items: QuoteItem[]
  subtotal: number
  discountTotal: number
  taxAmount: number
  total: number
  status: QuoteStatus
  version: number
  versions: QuoteVersionSnapshot[]
  viewedAt?: string
  approvedAt?: string
  approvedBy?: string
  shareToken: string
  convertedContractId?: string
  convertedProjectId?: string
  createdAt: string
  updatedAt: string
}

export interface QuoteItemInput {
  id?: string
  name: string
  description: string
  quantity: number
  unit: string
  unitPrice: number
  discountPercent: number
}

export interface QuoteFormInput {
  clientId: string
  clientName: string
  opportunityId?: string
  opportunityCode?: string
  issueDate: string
  validUntil: string
  currency: QuoteCurrency
  description: string
  commercialTerms: string
  paymentTerms: string
  notes: string
  taxRatePercent: number
  status: QuoteStatus
  items: QuoteItemInput[]
}

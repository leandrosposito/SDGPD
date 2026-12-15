// ============================================================
// SHARED TYPE DEFINITIONS — Commercial & System Preferences
// ============================================================

export interface CommercialSettings {
  quotePrefix: string
  contractPrefix: string
  projectPrefix: string
  opportunityPrefix: string
  defaultPaymentTerms: string
  defaultQuoteValidityDays: number
  defaultTaxRatePercent: number
  maxDiscountPercent: number
  allowedCurrencies: Array<'ARS' | 'USD'>
  defaultContractTemplate: string
  whatsappNumber: string
  whatsappTemplate: string
  updatedAt: string
}

export interface SystemPreferences {
  language: 'es-AR' | 'en-US'
  timezone: string
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD'
  numberFormat: 'es-AR' | 'en-US'
  notifyFollowUps: boolean
  notifyExpiringQuotes: boolean
  notifyOverdueTasks: boolean
  printFormat: 'a4' | 'ticket'
  updatedAt: string
}

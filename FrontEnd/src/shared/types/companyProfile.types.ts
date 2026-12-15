// ============================================================
// SHARED TYPE DEFINITIONS — Company Profile (INNOV Company)
// ============================================================

export type IvaConditionCode = 'RI' | 'MT' | 'EX'
export type BaseCurrencyCode = 'ARS' | 'USD' | 'EUR'
export type AmountDisplayFormat = 'symbol' | 'code'

export interface CompanyProfile {
  tradeName: string
  legalName: string
  cuit: string
  ivaCondition: IvaConditionCode
  fiscalAddress: string
  email: string
  phone: string
  website: string
  baseCurrency: BaseCurrencyCode
  displayFormat: AmountDisplayFormat
  paymentDetails: string
  logoDataUrl?: string
  updatedAt: string
}

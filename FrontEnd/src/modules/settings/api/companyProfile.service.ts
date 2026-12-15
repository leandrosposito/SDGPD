import type { CompanyProfile } from '@/shared/types/companyProfile.types'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'

// ============================================================
// companyProfile.service — Fuente unica de verdad del perfil
// de empresa (almacena datos fiscales, contacto, logo y datos
// bancarios para alimentar contratos PDF y documentos).
// ============================================================

const STORAGE_KEY = 'company_profile'

export const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  tradeName: 'INNOV Company',
  legalName: 'INNOV Company',
  cuit: '',
  ivaCondition: 'MT',
  fiscalAddress: '',
  email: 'contacto@innov.com.ar',
  phone: '',
  website: '',
  baseCurrency: 'ARS',
  displayFormat: 'symbol',
  paymentDetails: '',
  logoDataUrl: undefined,
  updatedAt: new Date().toISOString(),
}

let companyProfileStore: CompanyProfile = readPersisted<CompanyProfile>(
  STORAGE_KEY,
  structuredClone(DEFAULT_COMPANY_PROFILE)
)

export function getCompanyProfileSnapshot(): CompanyProfile {
  return structuredClone(companyProfileStore)
}

export function saveCompanyProfile(
  input: Omit<CompanyProfile, 'updatedAt'>
): CompanyProfile {
  const next: CompanyProfile = {
    tradeName: input.tradeName.trim() || 'INNOV Company',
    legalName: input.legalName.trim() || input.tradeName.trim() || 'INNOV Company',
    cuit: input.cuit.trim(),
    ivaCondition: input.ivaCondition,
    fiscalAddress: input.fiscalAddress.trim(),
    email: input.email.trim(),
    phone: input.phone.trim(),
    website: input.website.trim(),
    baseCurrency: input.baseCurrency,
    displayFormat: input.displayFormat,
    paymentDetails: input.paymentDetails.trim(),
    logoDataUrl: input.logoDataUrl,
    updatedAt: new Date().toISOString(),
  }
  companyProfileStore = next
  writePersisted(STORAGE_KEY, next)
  return structuredClone(next)
}

export function replaceCompanyProfile(profile: CompanyProfile): void {
  companyProfileStore = structuredClone(profile)
  writePersisted(STORAGE_KEY, companyProfileStore)
}

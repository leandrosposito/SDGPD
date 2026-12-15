import type {
  CommercialSettings,
  SystemPreferences,
} from '@/shared/types/settingsPreferences.types'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'

const COMMERCIAL_KEY = 'commercial_settings'
const PREFERENCES_KEY = 'system_preferences'

export const DEFAULT_COMMERCIAL_SETTINGS: CommercialSettings = {
  quotePrefix: 'PRE',
  contractPrefix: 'CTR',
  projectPrefix: 'PRJ',
  opportunityPrefix: 'OPP',
  defaultPaymentTerms: '50% anticipo / 50% contra entrega',
  defaultQuoteValidityDays: 15,
  defaultTaxRatePercent: 0,
  maxDiscountPercent: 30,
  allowedCurrencies: ['ARS', 'USD'],
  defaultContractTemplate:
    'Desarrollo de software a medida bajo los términos de licenciamiento acordados, con entregas parciales validables por el cliente.',
  whatsappNumber: '',
  whatsappTemplate:
    'Hola {cliente}, te compartimos {documento} de INNOV Company. Quedamos a disposición para cualquier consulta.',
  updatedAt: new Date().toISOString(),
}

export const DEFAULT_SYSTEM_PREFERENCES: SystemPreferences = {
  language: 'es-AR',
  timezone: 'America/Argentina/Cordoba',
  dateFormat: 'DD/MM/YYYY',
  numberFormat: 'es-AR',
  notifyFollowUps: true,
  notifyExpiringQuotes: true,
  notifyOverdueTasks: true,
  printFormat: 'a4',
  updatedAt: new Date().toISOString(),
}

let commercialStore: CommercialSettings = readPersisted<CommercialSettings>(
  COMMERCIAL_KEY,
  structuredClone(DEFAULT_COMMERCIAL_SETTINGS)
)

let preferencesStore: SystemPreferences = readPersisted<SystemPreferences>(
  PREFERENCES_KEY,
  structuredClone(DEFAULT_SYSTEM_PREFERENCES)
)

export function getCommercialSettingsSnapshot(): CommercialSettings {
  return structuredClone(commercialStore)
}

export function saveCommercialSettings(
  input: Omit<CommercialSettings, 'updatedAt'>
): CommercialSettings {
  const next: CommercialSettings = {
    ...input,
    quotePrefix: input.quotePrefix.trim().toUpperCase() || 'PRE',
    contractPrefix: input.contractPrefix.trim().toUpperCase() || 'CTR',
    projectPrefix: input.projectPrefix.trim().toUpperCase() || 'PRJ',
    opportunityPrefix: input.opportunityPrefix.trim().toUpperCase() || 'OPP',
    allowedCurrencies: input.allowedCurrencies.length > 0 ? input.allowedCurrencies : ['ARS'],
    updatedAt: new Date().toISOString(),
  }
  commercialStore = next
  writePersisted(COMMERCIAL_KEY, next)
  return structuredClone(next)
}

export function replaceCommercialSettings(settings: CommercialSettings): void {
  commercialStore = structuredClone(settings)
  writePersisted(COMMERCIAL_KEY, commercialStore)
}

export function getSystemPreferencesSnapshot(): SystemPreferences {
  return structuredClone(preferencesStore)
}

export function saveSystemPreferences(
  input: Omit<SystemPreferences, 'updatedAt'>
): SystemPreferences {
  const next: SystemPreferences = {
    ...input,
    updatedAt: new Date().toISOString(),
  }
  preferencesStore = next
  writePersisted(PREFERENCES_KEY, next)
  return structuredClone(next)
}

export function replaceSystemPreferences(prefs: SystemPreferences): void {
  preferencesStore = structuredClone(prefs)
  writePersisted(PREFERENCES_KEY, preferencesStore)
}

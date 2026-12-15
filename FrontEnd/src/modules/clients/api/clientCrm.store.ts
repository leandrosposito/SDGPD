import type {
  ClientContact,
  ClientCrmProfile,
  ClientInteraction,
  InteractionType,
} from '@/shared/types/clientCrm.types'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'

const STORAGE_KEY = 'client_crm'

let crmStore: Record<string, ClientCrmProfile> = readPersisted<Record<string, ClientCrmProfile>>(
  STORAGE_KEY,
  {}
)

function defaultCrmProfile(clientId: string): ClientCrmProfile {
  return {
    clientId,
    whatsapp: '',
    website: '',
    city: '',
    province: '',
    nextFollowUpDate: '',
    nextFollowUpNote: '',
    contacts: [],
    interactions: [],
    updatedAt: new Date().toISOString(),
  }
}

export function listAllClientCrmProfiles(): ClientCrmProfile[] {
  return Object.values(crmStore)
}

export function getClientCrmProfile(clientId: string): ClientCrmProfile {
  return structuredClone(crmStore[clientId] ?? defaultCrmProfile(clientId))
}

export function saveClientCrmMeta(
  clientId: string,
  meta: Partial<
    Pick<
      ClientCrmProfile,
      'whatsapp' | 'website' | 'city' | 'province' | 'nextFollowUpDate' | 'nextFollowUpNote'
    >
  >
): ClientCrmProfile {
  const current = crmStore[clientId] ?? defaultCrmProfile(clientId)
  const next: ClientCrmProfile = {
    ...current,
    ...meta,
    updatedAt: new Date().toISOString(),
  }
  crmStore = { ...crmStore, [clientId]: next }
  writePersisted(STORAGE_KEY, crmStore)
  return structuredClone(next)
}

export function addClientContact(
  clientId: string,
  input: Omit<ClientContact, 'id'>
): ClientCrmProfile {
  const current = crmStore[clientId] ?? defaultCrmProfile(clientId)
  const contact: ClientContact = {
    ...input,
    id: `cnt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
  }
  const existingContacts = input.isPrimary
    ? current.contacts.map(c => ({ ...c, isPrimary: false }))
    : current.contacts
  const next: ClientCrmProfile = {
    ...current,
    contacts: [...existingContacts, contact],
    updatedAt: new Date().toISOString(),
  }
  crmStore = { ...crmStore, [clientId]: next }
  writePersisted(STORAGE_KEY, crmStore)
  return structuredClone(next)
}

export function removeClientContact(clientId: string, contactId: string): ClientCrmProfile {
  const current = crmStore[clientId] ?? defaultCrmProfile(clientId)
  const next: ClientCrmProfile = {
    ...current,
    contacts: current.contacts.filter(c => c.id !== contactId),
    updatedAt: new Date().toISOString(),
  }
  crmStore = { ...crmStore, [clientId]: next }
  writePersisted(STORAGE_KEY, crmStore)
  return structuredClone(next)
}

export function addClientInteraction(
  clientId: string,
  type: InteractionType,
  summary: string,
  author: string
): ClientCrmProfile {
  const current = crmStore[clientId] ?? defaultCrmProfile(clientId)
  const interaction: ClientInteraction = {
    id: `int-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    date: new Date().toISOString(),
    type,
    summary: summary.trim(),
    author: author.trim() || 'INNOV',
  }
  const next: ClientCrmProfile = {
    ...current,
    interactions: [interaction, ...current.interactions],
    updatedAt: new Date().toISOString(),
  }
  crmStore = { ...crmStore, [clientId]: next }
  writePersisted(STORAGE_KEY, crmStore)
  return structuredClone(next)
}

export function replaceAllClientCrmProfiles(profiles: Record<string, ClientCrmProfile>): void {
  crmStore = structuredClone(profiles)
  writePersisted(STORAGE_KEY, crmStore)
}

export function exportClientCrmMap(): Record<string, ClientCrmProfile> {
  return structuredClone(crmStore)
}

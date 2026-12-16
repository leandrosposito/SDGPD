import type {
  ClientContact,
  ClientCrmProfile,
  ClientInteraction,
  InteractionType,
} from '@/shared/types/clientCrm.types'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'
import { INNOV_DEMO_CRM, INNOV_DEMO_EXTRA_CRM } from '@/data/mock/innovDemo.data'
import { listClients } from './clients.store'

const STORAGE_KEY = 'client_crm'

const DEMO_ACTIVITY_SUMMARIES: Record<string, string> = {
  'cli-002': 'Relevamiento inicial de necesidades para mejorar la trazabilidad de lotes.',
  'cli-004': 'Se revisó el flujo de turnos y la comunicación con pacientes.',
  'cli-005': 'Se analizaron prioridades de distribución y planificación de rutas.',
  'cli-006': 'Se conversó sobre integración de información clínica y permisos por perfil.',
  'cli-007': 'Se relevaron procesos de caja y necesidades de expansión de sucursales.',
  'cli-008': 'Se recibieron requerimientos para consolidar partes diarios y seguimiento de obra.',
  'cli-009': 'Se relevó el circuito de acopio y la coordinación con distribuidores.',
  'cli-010': 'Se presentó el diagnóstico de monitoreo y alertas operativas.',
  'cli-011': 'Se evaluaron necesidades de inscripción, seguimiento académico y comunicación.',
  'cli-012': 'Se relevaron el circuito de producción y los puntos críticos de tintorería.',
  'cli-013': 'Se revisó el soporte actual y las prioridades de continuidad.',
  'cli-014': 'Se identificaron requisitos de trazabilidad y registro por lote.',
  'cli-015': 'Se analizaron etapas de obra y reportes de avance requeridos.',
  'cli-016': 'Se revisaron necesidades operativas para la próxima temporada turística.',
  'cli-017': 'Se ordenó la documentación para avanzar con la validación técnica.',
  'cli-018': 'Se revisaron datos de campaña y necesidades de planificación de cosecha.',
  'cli-019': 'Se presentaron indicadores ambientales y criterios de seguimiento.',
  'cli-020': 'Se realizó una reunión de descubrimiento con el comité ejecutivo.',
}

function seedDemoActivity(profiles: Record<string, ClientCrmProfile>): Record<string, ClientCrmProfile> {
  const owners = new Map(listClients().map(client => [String(client.id), client.sellerName]))
  const types: InteractionType[] = ['call', 'meeting', 'email', 'whatsapp']
  return Object.fromEntries(
    Object.entries(profiles).map(([clientId, profile], index) => {
      const summary = DEMO_ACTIVITY_SUMMARIES[clientId]
      if (profile.interactions.length > 0 || !summary) return [clientId, profile]
      return [
        clientId,
        {
          ...profile,
          interactions: [
            {
              id: `demo-touchpoint-${clientId}`,
              date: profile.updatedAt,
              type: types[index % types.length],
              summary,
              author: owners.get(clientId) ?? 'Equipo INNOV',
            },
          ],
        },
      ]
    })
  )
}

const demoCrmProfiles = { ...INNOV_DEMO_CRM, ...INNOV_DEMO_EXTRA_CRM }

let crmStore: Record<string, ClientCrmProfile> = readPersisted<Record<string, ClientCrmProfile>>(
  STORAGE_KEY,
  structuredClone(
    import.meta.env.MODE === 'demo' ? seedDemoActivity(demoCrmProfiles) : demoCrmProfiles
  )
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

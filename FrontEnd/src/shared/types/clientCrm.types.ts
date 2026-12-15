// ============================================================
// SHARED TYPE DEFINITIONS — Extended CRM data per Client (INNOV)
// ============================================================

export type InteractionType = 'call' | 'meeting' | 'email' | 'whatsapp' | 'note'

export interface ClientContact {
  id: string
  name: string
  role: string
  email: string
  phone: string
  whatsapp: string
  isPrimary: boolean
}

export interface ClientInteraction {
  id: string
  date: string
  type: InteractionType
  summary: string
  author: string
}

export interface ClientCrmProfile {
  clientId: string
  whatsapp: string
  website: string
  city: string
  province: string
  nextFollowUpDate: string
  nextFollowUpNote: string
  contacts: ClientContact[]
  interactions: ClientInteraction[]
  updatedAt: string
}

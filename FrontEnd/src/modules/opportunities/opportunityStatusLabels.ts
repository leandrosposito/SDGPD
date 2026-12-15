import type { BadgeVariant } from '@/shared/components/ui/Badge'
import type { OpportunityStage } from '@/shared/types/opportunity.types'

export const OPPORTUNITY_STAGE_META: Record<
  OpportunityStage,
  { label: string; variant: BadgeVariant; defaultProbability: number }
> = {
  nuevo_contacto: { label: 'Nuevo contacto', variant: 'neutral', defaultProbability: 10 },
  contactado: { label: 'Contactado', variant: 'info', defaultProbability: 20 },
  reunion_pendiente: { label: 'Reunión pendiente', variant: 'info', defaultProbability: 35 },
  reunion_realizada: { label: 'Reunión realizada', variant: 'accent', defaultProbability: 50 },
  presupuesto_solicitado: {
    label: 'Presupuesto solicitado',
    variant: 'warning',
    defaultProbability: 65,
  },
  presupuesto_enviado: { label: 'Presupuesto enviado', variant: 'warning', defaultProbability: 75 },
  negociacion: { label: 'Negociación', variant: 'accent', defaultProbability: 85 },
  ganado: { label: 'Ganado', variant: 'success', defaultProbability: 100 },
  perdido: { label: 'Perdido', variant: 'danger', defaultProbability: 0 },
}

export const OPPORTUNITY_STAGE_ORDER: readonly OpportunityStage[] = [
  'nuevo_contacto',
  'contactado',
  'reunion_pendiente',
  'reunion_realizada',
  'presupuesto_solicitado',
  'presupuesto_enviado',
  'negociacion',
  'ganado',
  'perdido',
]

export function isOpportunityStage(value: unknown): value is OpportunityStage {
  return OPPORTUNITY_STAGE_ORDER.some(s => s === value)
}

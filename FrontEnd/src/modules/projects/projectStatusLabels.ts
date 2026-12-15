import type { BadgeVariant } from '@/shared/components/ui/Badge'
import type { ProjectStatus } from '@/shared/types/project.types'

export const PROJECT_STATUS_META: Record<
  ProjectStatus,
  { label: string; variant: BadgeVariant }
> = {
  discovery: { label: 'Descubrimiento', variant: 'info' },
  planning: { label: 'Planificación', variant: 'info' },
  in_progress: { label: 'En Desarrollo', variant: 'accent' },
  qa_review: { label: 'En Revisión / QA', variant: 'warning' },
  waiting_client: { label: 'En espera del cliente', variant: 'warning' },
  delivered: { label: 'Entregado', variant: 'success' },
  paused: { label: 'Pausado', variant: 'neutral' },
  cancelled: { label: 'Cancelado', variant: 'danger' },
}

export const PROJECT_STATUS_ORDER: readonly ProjectStatus[] = [
  'discovery',
  'planning',
  'in_progress',
  'qa_review',
  'waiting_client',
  'delivered',
  'paused',
  'cancelled',
]

export function isProjectStatus(value: unknown): value is ProjectStatus {
  return PROJECT_STATUS_ORDER.some(s => s === value)
}

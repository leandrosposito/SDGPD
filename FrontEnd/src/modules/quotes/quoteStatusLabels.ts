import type { BadgeVariant } from '@/shared/components/ui/Badge'
import type { QuoteStatus } from '@/shared/types/quote.types'

export const QUOTE_STATUS_META: Record<QuoteStatus, { label: string; variant: BadgeVariant }> = {
  draft: { label: 'Borrador', variant: 'neutral' },
  sent: { label: 'Enviado', variant: 'info' },
  viewed: { label: 'Visto', variant: 'accent' },
  approved: { label: 'Aprobado', variant: 'success' },
  rejected: { label: 'Rechazado', variant: 'danger' },
  expired: { label: 'Vencido', variant: 'warning' },
  cancelled: { label: 'Cancelado', variant: 'danger' },
}

export const QUOTE_STATUS_ORDER: readonly QuoteStatus[] = [
  'draft',
  'sent',
  'viewed',
  'approved',
  'rejected',
  'expired',
  'cancelled',
]

export function isQuoteStatus(value: unknown): value is QuoteStatus {
  return QUOTE_STATUS_ORDER.some(s => s === value)
}

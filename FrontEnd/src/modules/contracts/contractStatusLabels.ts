import type { BadgeVariant } from '@/shared/components/ui/Badge'
import type {
  ContractBillingCycle,
  ContractStatus,
  ContractType,
} from '@/shared/types/contract.types'

export const CONTRACT_STATUS_META: Record<
  ContractStatus,
  { label: string; variant: BadgeVariant }
> = {
  draft: { label: 'Borrador', variant: 'neutral' },
  sent: { label: 'Enviado', variant: 'info' },
  signed: { label: 'Firmado', variant: 'accent' },
  active: { label: 'Vigente', variant: 'success' },
  completed: { label: 'Finalizado', variant: 'success' },
  expired: { label: 'Vencido', variant: 'warning' },
  cancelled: { label: 'Anulado', variant: 'danger' },
}

export const CONTRACT_STATUS_ORDER: readonly ContractStatus[] = [
  'draft',
  'sent',
  'signed',
  'active',
  'completed',
  'expired',
  'cancelled',
]

export const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  development: 'Desarrollo a Medida',
  open_source_custom: 'Implementación Open Source',
  maintenance: 'Mantenimiento Mensual',
  support: 'Soporte Técnico',
  consulting: 'Consultoría',
}

export const CONTRACT_TYPE_ORDER: readonly ContractType[] = [
  'development',
  'open_source_custom',
  'maintenance',
  'support',
  'consulting',
]

export const CONTRACT_BILLING_LABEL: Record<ContractBillingCycle, string> = {
  one_time: 'Pago único',
  monthly: 'Mensual',
  milestone: 'Por hitos / etapas',
}

export function isContractStatus(value: unknown): value is ContractStatus {
  return CONTRACT_STATUS_ORDER.some(s => s === value)
}

export function isContractType(value: unknown): value is ContractType {
  return CONTRACT_TYPE_ORDER.some(t => t === value)
}

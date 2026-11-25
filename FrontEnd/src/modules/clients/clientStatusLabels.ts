import type { ClientAccount } from '@/shared/types/client.types'

// ============================================================
// clientStatusLabels — Texto de display del estado de cuenta de un cliente.
//
// BE-3 (decision A16, ADR-BE-004): ningun valor de enum es texto de display.
// `ClientAccount.status` es un CODIGO ('al-dia' | 'con-deuda'); el texto que
// ve el usuario lo arma la UI con esta tabla. Antes el dominio guardaba
// directamente 'Al dia' / 'Con Deuda'.
// ============================================================

export type ClientAccountStatus = ClientAccount['status']

export const CLIENT_ACCOUNT_STATUS_LABEL: Record<ClientAccountStatus, string> = {
  'al-dia': 'Al dia',
  'con-deuda': 'Con Deuda',
}

// Orden en que se ofrecen las opciones del filtro de estado.
export const CLIENT_ACCOUNT_STATUS_ORDER: readonly ClientAccountStatus[] = ['al-dia', 'con-deuda']

// Type guard para un valor que viene de afuera (el filtro `status` de la URL):
// un link viejo con 'Al dia' o un valor inventado se trata como "sin filtro".
export function isClientAccountStatus(value: unknown): value is ClientAccountStatus {
  return CLIENT_ACCOUNT_STATUS_ORDER.some(status => status === value)
}

import type { ClientAccount } from '@/shared/types/client.types'
import { INNOV_DEMO_CLIENTS, INNOV_DEMO_EXTRA_CLIENTS } from './innovDemo.data'

// ============================================================
// MOCK DATA — Clients (Dia 1 INNOV Company: sin clientes iniciales)
// ============================================================

export const CLIENTS_MOCK_DATA: ClientAccount[] = [
  ...INNOV_DEMO_CLIENTS,
  ...INNOV_DEMO_EXTRA_CLIENTS,
]

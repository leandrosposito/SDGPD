import type { ClientAccount } from '@/shared/types/client.types'
import { CLIENTS_MOCK_DATA } from '@/data/mock/clients.data'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'

// ============================================================
// clients.store — Unica fuente de verdad de los clientes (mock).
// Persiste en localStorage para que los clientes cargados en el
// Dia 1 se conserven entre recargas del navegador.
// ============================================================

const STORAGE_KEY = 'clients'

let clientsStore: ClientAccount[] = readPersisted<ClientAccount[]>(
  STORAGE_KEY,
  structuredClone(CLIENTS_MOCK_DATA)
)

export function listClients(): ClientAccount[] {
  return clientsStore
}

export function findClient(id: string): ClientAccount | undefined {
  return clientsStore.find(c => c.id === id)
}

export function addClient(client: ClientAccount): void {
  clientsStore = [...clientsStore, client]
  writePersisted(STORAGE_KEY, clientsStore)
}

// Reemplaza el cliente con ese id por la version actualizada.
export function replaceClient(id: string, updated: ClientAccount): void {
  clientsStore = clientsStore.map(c => (c.id === id ? updated : c))
  writePersisted(STORAGE_KEY, clientsStore)
}

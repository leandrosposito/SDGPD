import type { Contract } from '@/shared/types/contract.types'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'

// ============================================================
// contracts.store — Fuente de verdad de contratos (Dia 1 INNOV).
// Arranca vacio ([]) y persiste en localStorage.
// ============================================================

const STORAGE_KEY = 'contracts'

let contractsStore: Contract[] = readPersisted<Contract[]>(STORAGE_KEY, [])

export function listContracts(): Contract[] {
  return contractsStore
}

export function findContract(id: string): Contract | undefined {
  return contractsStore.find(c => c.id === id)
}

export function addContract(contract: Contract): void {
  contractsStore = [contract, ...contractsStore]
  writePersisted(STORAGE_KEY, contractsStore)
}

export function replaceContract(id: string, updated: Contract): void {
  contractsStore = contractsStore.map(c => (c.id === id ? updated : c))
  writePersisted(STORAGE_KEY, contractsStore)
}

export function replaceAllContracts(items: Contract[]): void {
  contractsStore = structuredClone(items)
  writePersisted(STORAGE_KEY, contractsStore)
}

import type { Opportunity } from '@/shared/types/opportunity.types'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'

const STORAGE_KEY = 'opportunities'

let opportunitiesStore: Opportunity[] = readPersisted<Opportunity[]>(STORAGE_KEY, [])

export function listOpportunities(): Opportunity[] {
  return opportunitiesStore
}

export function findOpportunity(id: string): Opportunity | undefined {
  return opportunitiesStore.find(o => o.id === id)
}

export function addOpportunity(item: Opportunity): void {
  opportunitiesStore = [item, ...opportunitiesStore]
  writePersisted(STORAGE_KEY, opportunitiesStore)
}

export function replaceOpportunity(id: string, updated: Opportunity): void {
  opportunitiesStore = opportunitiesStore.map(o => (o.id === id ? updated : o))
  writePersisted(STORAGE_KEY, opportunitiesStore)
}

export function replaceAllOpportunities(items: Opportunity[]): void {
  opportunitiesStore = structuredClone(items)
  writePersisted(STORAGE_KEY, opportunitiesStore)
}

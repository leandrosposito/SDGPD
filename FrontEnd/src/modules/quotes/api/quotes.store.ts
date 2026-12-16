import type { Quote } from '@/shared/types/quote.types'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'
import { INNOV_DEMO_QUOTES } from '@/data/mock/innovDemo.data'

const STORAGE_KEY = 'quotes'

let quotesStore: Quote[] = readPersisted<Quote[]>(
  STORAGE_KEY,
  structuredClone(INNOV_DEMO_QUOTES)
)

export function listQuotes(): Quote[] {
  return quotesStore
}

export function findQuote(id: string): Quote | undefined {
  return quotesStore.find(q => q.id === id)
}

export function addQuote(item: Quote): void {
  quotesStore = [item, ...quotesStore]
  writePersisted(STORAGE_KEY, quotesStore)
}

export function replaceQuote(id: string, updated: Quote): void {
  quotesStore = quotesStore.map(q => (q.id === id ? updated : q))
  writePersisted(STORAGE_KEY, quotesStore)
}

export function replaceAllQuotes(items: Quote[]): void {
  quotesStore = structuredClone(items)
  writePersisted(STORAGE_KEY, quotesStore)
}

import type { DocumentRecord } from '@/shared/types/document.types'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'
import { INNOV_DEMO_DOCUMENTS } from '@/data/mock/innovDemo.data'

const STORAGE_KEY = 'documents'

let documentsStore: DocumentRecord[] = readPersisted<DocumentRecord[]>(
  STORAGE_KEY,
  structuredClone(INNOV_DEMO_DOCUMENTS)
)

export function listDocuments(): DocumentRecord[] {
  return documentsStore
}

export function findDocument(id: string): DocumentRecord | undefined {
  return documentsStore.find(d => d.id === id)
}

export function addDocument(doc: DocumentRecord): void {
  documentsStore = [doc, ...documentsStore]
  writePersisted(STORAGE_KEY, documentsStore)
}

export function replaceDocument(id: string, updated: DocumentRecord): void {
  documentsStore = documentsStore.map(d => (d.id === id ? updated : d))
  writePersisted(STORAGE_KEY, documentsStore)
}

export function removeDocument(id: string): void {
  documentsStore = documentsStore.filter(d => d.id !== id)
  writePersisted(STORAGE_KEY, documentsStore)
}

export function replaceAllDocuments(items: DocumentRecord[]): void {
  documentsStore = structuredClone(items)
  writePersisted(STORAGE_KEY, documentsStore)
}

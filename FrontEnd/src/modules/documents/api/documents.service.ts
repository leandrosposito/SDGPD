import type { PageQuery, PageResult } from '@/shared/types/pagination.types'
import type {
  DocumentCategory,
  DocumentFormInput,
  DocumentRecord,
} from '@/shared/types/document.types'
import { httpClient } from '@/shared/api/httpClient'
import { ApiError } from '@/shared/api/ApiError'
import {
  addDocument,
  findDocument,
  listDocuments,
  removeDocument,
  replaceDocument,
} from './documents.store'

export const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024 // 2 MB para almacenamiento seguro local

export interface DocumentsQueryFilters {
  empresaId: string
  search?: string
  category?: DocumentCategory
}

export async function getDocumentsPage(
  query: PageQuery<DocumentsQueryFilters, 'code' | 'title' | 'updatedAt'>,
  signal?: AbortSignal
): Promise<PageResult<DocumentRecord, { total: number }>> {
  return httpClient.request<PageResult<DocumentRecord, { total: number }>>({
    method: 'GET',
    service: 'innov',
    path: '/innov/documents',
    params: {
      empresaId: query.filters.empresaId,
      search: query.filters.search,
      category: query.filters.category,
      page: query.page,
      pageSize: query.pageSize,
    },
    signal,
    mock: () => {
      const all = listDocuments()
      const filtered = all.filter(d => {
        if (query.filters.category && d.category !== query.filters.category) return false
        if (query.filters.search) {
          const q = query.filters.search.trim().toLowerCase()
          const hay = [d.code, d.title, d.fileName, d.entityLabel ?? ''].join(' ').toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      const total = filtered.length
      const totalPages = Math.max(1, Math.ceil(total / query.pageSize))
      const safePage = Math.min(Math.max(1, query.page), totalPages)
      const start = (safePage - 1) * query.pageSize
      return {
        items: structuredClone(filtered.slice(start, start + query.pageSize)),
        total,
        page: safePage,
        pageSize: query.pageSize,
        aggregates: { total: all.length },
      }
    },
  })
}

export async function createDocument(
  empresaId: string,
  input: DocumentFormInput,
  actorName = 'INNOV'
): Promise<DocumentRecord> {
  return httpClient.request<DocumentRecord>({
    method: 'POST',
    service: 'innov',
    path: '/innov/documents',
    body: { empresaId, ...input },
    mock: () => {
      if (!input.title.trim()) {
        throw new ApiError(400, 'CLIENT_ERROR', 'El título del documento es obligatorio.')
      }
      if (input.sizeBytes > MAX_DOCUMENT_BYTES) {
        throw new ApiError(400, 'CLIENT_ERROR', 'El archivo supera el límite máximo de 2 MB.')
      }
      if (!input.dataUrl && !input.externalUrl?.trim()) {
        throw new ApiError(400, 'CLIENT_ERROR', 'Adjuntá un archivo o ingresá un enlace.')
      }
      const now = new Date().toISOString()
      const code = `DOC-${String(listDocuments().length + 1).padStart(3, '0')}`
      const created: DocumentRecord = {
        id: `doc-${Date.now()}`,
        code,
        title: input.title.trim(),
        category: input.category,
        entityType: input.entityType,
        entityId: input.entityId || undefined,
        entityLabel: input.entityLabel || undefined,
        fileName: input.fileName || input.title.trim(),
        mimeType: input.mimeType || 'text/uri-list',
        sizeBytes: input.sizeBytes,
        dataUrl: input.dataUrl,
        externalUrl: input.externalUrl?.trim() || undefined,
        currentVersion: 1,
        versions: [
          {
            version: 1,
            uploadedAt: now,
            uploadedBy: actorName,
            fileName: input.fileName || input.title.trim(),
            sizeBytes: input.sizeBytes,
            note: input.note?.trim() || 'Versión inicial',
            dataUrl: input.dataUrl,
            externalUrl: input.externalUrl?.trim() || undefined,
          },
        ],
        createdBy: actorName,
        createdAt: now,
        updatedAt: now,
      }
      addDocument(created)
      return structuredClone(created)
    },
  })
}

export async function addDocumentVersion(
  empresaId: string,
  docId: string,
  input: Pick<DocumentFormInput, 'fileName' | 'mimeType' | 'sizeBytes' | 'dataUrl' | 'externalUrl' | 'note'>,
  actorName = 'INNOV'
): Promise<DocumentRecord> {
  return httpClient.request<DocumentRecord>({
    method: 'POST',
    path: `/documents/${docId}/versions`,
    body: { empresaId, ...input },
    mock: () => {
      const existing = findDocument(docId)
      if (!existing) throw new ApiError(404, 'CLIENT_ERROR', 'Documento no encontrado.')
      if (input.sizeBytes > MAX_DOCUMENT_BYTES) {
        throw new ApiError(400, 'CLIENT_ERROR', 'El archivo supera el límite máximo de 2 MB.')
      }
      const now = new Date().toISOString()
      const nextVersion = existing.currentVersion + 1
      const updated: DocumentRecord = {
        ...existing,
        fileName: input.fileName || existing.fileName,
        mimeType: input.mimeType || existing.mimeType,
        sizeBytes: input.sizeBytes,
        dataUrl: input.dataUrl ?? existing.dataUrl,
        externalUrl: input.externalUrl?.trim() || existing.externalUrl,
        currentVersion: nextVersion,
        versions: [
          {
            version: nextVersion,
            uploadedAt: now,
            uploadedBy: actorName,
            fileName: input.fileName || existing.fileName,
            sizeBytes: input.sizeBytes,
            note: input.note?.trim() || `Actualización v${nextVersion}`,
            dataUrl: input.dataUrl,
            externalUrl: input.externalUrl?.trim() || undefined,
          },
          ...existing.versions,
        ],
        updatedAt: now,
      }
      replaceDocument(docId, updated)
      return structuredClone(updated)
    },
  })
}

export async function deleteDocument(empresaId: string, docId: string): Promise<void> {
  return httpClient.request<void>({
    method: 'DELETE',
    service: 'innov',
    path: `/innov/documents/${docId}`,
    params: { empresaId },
    mock: () => {
      removeDocument(docId)
    },
  })
}

// ============================================================
// SHARED TYPE DEFINITIONS — Document Library (INNOV)
// ============================================================

export type DocumentCategory =
  | 'quote'
  | 'contract'
  | 'spec'
  | 'report'
  | 'voucher'
  | 'deliverable'
  | 'other'

export type DocumentEntityType = 'company' | 'client' | 'project' | 'contract' | 'quote'

export interface DocumentVersion {
  version: number
  uploadedAt: string
  uploadedBy: string
  fileName: string
  sizeBytes: number
  note: string
  dataUrl?: string
  externalUrl?: string
}

export interface DocumentRecord {
  id: string
  code: string
  title: string
  category: DocumentCategory
  entityType: DocumentEntityType
  entityId?: string
  entityLabel?: string
  fileName: string
  mimeType: string
  sizeBytes: number
  dataUrl?: string
  externalUrl?: string
  currentVersion: number
  versions: DocumentVersion[]
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface DocumentFormInput {
  title: string
  category: DocumentCategory
  entityType: DocumentEntityType
  entityId?: string
  entityLabel?: string
  fileName: string
  mimeType: string
  sizeBytes: number
  dataUrl?: string
  externalUrl?: string
  note?: string
}

import type { DocumentCategory, DocumentEntityType } from '@/shared/types/document.types'

export const DOCUMENT_CATEGORY_LABEL: Record<DocumentCategory, string> = {
  quote: 'Presupuesto',
  contract: 'Contrato',
  spec: 'Especificación',
  report: 'Informe',
  voucher: 'Comprobante',
  deliverable: 'Entregable',
  other: 'Otro',
}

export const DOCUMENT_CATEGORY_ORDER: readonly DocumentCategory[] = [
  'quote',
  'contract',
  'spec',
  'deliverable',
  'voucher',
  'report',
  'other',
]

export const DOCUMENT_ENTITY_LABEL: Record<DocumentEntityType, string> = {
  company: 'Empresa / General',
  client: 'Cliente',
  project: 'Proyecto',
  contract: 'Contrato',
  quote: 'Presupuesto',
}

export function isDocumentCategory(value: unknown): value is DocumentCategory {
  return DOCUMENT_CATEGORY_ORDER.some(c => c === value)
}

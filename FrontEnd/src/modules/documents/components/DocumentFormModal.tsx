import { useState, type ChangeEvent, type FC } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/shared/components/ui/Modal'
import type {
  DocumentCategory,
  DocumentEntityType,
  DocumentFormInput,
} from '@/shared/types/document.types'
import { listClients } from '@/modules/clients/api/clients.store'
import { listProjects } from '@/modules/projects/api/projects.store'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import { listQuotes } from '@/modules/quotes/api/quotes.store'
import { MAX_DOCUMENT_BYTES } from '../api/documents.service'
import {
  DOCUMENT_CATEGORY_LABEL,
  DOCUMENT_CATEGORY_ORDER,
  DOCUMENT_ENTITY_LABEL,
} from '../documentLabels'
import '@/shared/components/ui/ModalForm.css'

interface DocumentFormModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (input: DocumentFormInput) => Promise<void>
}

export const DocumentFormModal: FC<DocumentFormModalProps> = ({ isOpen, onClose, onSave }) => {
  const clients = listClients()
  const projects = listProjects()
  const contracts = listContracts()
  const quotes = listQuotes()

  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<DocumentCategory>('spec')
  const [entityType, setEntityType] = useState<DocumentEntityType>('company')
  const [entityId, setEntityId] = useState('')
  const [entityLabel, setEntityLabel] = useState('')
  const [externalUrl, setExternalUrl] = useState('')
  const [fileName, setFileName] = useState('')
  const [mimeType, setMimeType] = useState('text/uri-list')
  const [sizeBytes, setSizeBytes] = useState(0)
  const [dataUrl, setDataUrl] = useState<string | undefined>(undefined)
  const [note, setNote] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (!isOpen) return null

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > MAX_DOCUMENT_BYTES) {
      toast.error('El archivo supera el límite máximo permitido de 2 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDataUrl(reader.result)
        setFileName(file.name)
        setMimeType(file.type || 'application/octet-stream')
        setSizeBytes(file.size)
        if (!title.trim()) setTitle(file.name)
      }
    }
    reader.readAsDataURL(file)
  }

  function entityOptions(): Array<{ id: string; label: string }> {
    switch (entityType) {
      case 'client':
        return clients.map(c => ({ id: c.id, label: c.clientName }))
      case 'project':
        return projects.map(p => ({ id: p.id, label: `${p.code} — ${p.name}` }))
      case 'contract':
        return contracts.map(c => ({ id: c.id, label: `${c.contractNumber} — ${c.title}` }))
      case 'quote':
        return quotes.map(q => ({ id: q.id, label: `${q.quoteNumber} — ${q.description || q.clientName}` }))
      default:
        return []
    }
  }

  async function handleSubmit() {
    if (!title.trim()) {
      toast.error('Ingresá un título para el documento.')
      return
    }
    if (!dataUrl && !externalUrl.trim()) {
      toast.error('Adjuntá un archivo (máx. 2 MB) o ingresá un enlace.')
      return
    }
    setIsSubmitting(true)
    try {
      await onSave({
        title: title.trim(),
        category,
        entityType,
        entityId: entityId || undefined,
        entityLabel: entityLabel || DOCUMENT_ENTITY_LABEL[entityType],
        fileName: fileName || title.trim(),
        mimeType,
        sizeBytes,
        dataUrl,
        externalUrl: externalUrl.trim() || undefined,
        note: note.trim() || undefined,
      })
      setTitle('')
      setExternalUrl('')
      setFileName('')
      setDataUrl(undefined)
      setSizeBytes(0)
      setNote('')
      toast.success('Documento guardado en la biblioteca.')
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar el documento.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const opts = entityOptions()

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Nuevo Documento"
      size="md"
      footer={
        <div className="client-modal-footer">
          <button
            type="button"
            className="client-modal-btn client-modal-btn--outline"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={() => void handleSubmit()}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Guardando...' : 'Guardar Documento'}
          </button>
        </div>
      }
    >
      <div className="client-form-col">
        <div className="client-form-grid">
          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Título del Documento *</label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: Especificación funcional v1 / Contrato firmado"
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Categoría</label>
            <select
              className="client-form-select"
              value={category}
              onChange={e => setCategory(e.target.value as DocumentCategory)}
            >
              {DOCUMENT_CATEGORY_ORDER.map(cat => (
                <option key={cat} value={cat}>
                  {DOCUMENT_CATEGORY_LABEL[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Asociado a</label>
            <select
              className="client-form-select"
              value={entityType}
              onChange={e => {
                setEntityType(e.target.value as DocumentEntityType)
                setEntityId('')
                setEntityLabel('')
              }}
            >
              {Object.entries(DOCUMENT_ENTITY_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {opts.length > 0 && (
            <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
              <label className="client-form-label">Registro Vinculado</label>
              <select
                className="client-form-select"
                value={entityId}
                onChange={e => {
                  setEntityId(e.target.value)
                  const found = opts.find(o => o.id === e.target.value)
                  setEntityLabel(found?.label ?? '')
                }}
              >
                <option value="">Seleccionar...</option>
                {opts.map(o => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Adjuntar archivo local (máx. 2 MB)</label>
            <input type="file" className="client-form-input" onChange={handleFileChange} />
            {fileName && (
              <span style={{ fontSize: '0.75rem', color: 'var(--color-text-tertiary)' }}>
                Archivo cargado: {fileName} ({Math.round(sizeBytes / 1024)} KB)
              </span>
            )}
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">O enlace externo (Drive / Git / Figma / Nextcloud)</label>
            <input
              type="url"
              className="client-form-input"
              placeholder="https://..."
              value={externalUrl}
              onChange={e => setExternalUrl(e.target.value)}
            />
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Nota de versión</label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: Versión inicial aprobada por cliente"
              value={note}
              onChange={e => setNote(e.target.value)}
            />
          </div>
        </div>
      </div>
    </Modal>
  )
}

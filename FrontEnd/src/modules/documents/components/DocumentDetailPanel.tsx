import { useState, type ChangeEvent, type FC, type FormEvent } from 'react'
import { Download, ExternalLink, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { SidePanel } from '@/shared/components/ui/SidePanel'
import { Badge } from '@/shared/components/ui/Badge'
import type { DocumentFormInput, DocumentRecord } from '@/shared/types/document.types'
import { MAX_DOCUMENT_BYTES } from '../api/documents.service'
import { DOCUMENT_CATEGORY_LABEL, DOCUMENT_ENTITY_LABEL } from '../documentLabels'

interface DocumentDetailPanelProps {
  doc: DocumentRecord | null
  isOpen: boolean
  onClose: () => void
  onAddVersion: (
    docId: string,
    input: Pick<
      DocumentFormInput,
      'fileName' | 'mimeType' | 'sizeBytes' | 'dataUrl' | 'externalUrl' | 'note'
    >
  ) => Promise<void>
  onDelete: (docId: string) => Promise<void>
}

export const DocumentDetailPanel: FC<DocumentDetailPanelProps> = ({
  doc,
  isOpen,
  onClose,
  onAddVersion,
  onDelete,
}) => {
  const [note, setNote] = useState('')
  const [externalUrl, setExternalUrl] = useState('')
  const [fileName, setFileName] = useState('')
  const [mimeType, setMimeType] = useState('')
  const [sizeBytes, setSizeBytes] = useState(0)
  const [dataUrl, setDataUrl] = useState<string | undefined>(undefined)

  if (!doc) return null

  function handleVersionFile(e: ChangeEvent<HTMLInputElement>) {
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
      }
    }
    reader.readAsDataURL(file)
  }

  async function handleVersionSubmit(e: FormEvent) {
    e.preventDefault()
    if (!doc) return
    if (!dataUrl && !externalUrl.trim()) {
      toast.error('Adjuntá un nuevo archivo o enlace para crear la nueva versión.')
      return
    }
    await onAddVersion(doc.id, {
      fileName: fileName || doc.fileName,
      mimeType: mimeType || doc.mimeType,
      sizeBytes,
      dataUrl,
      externalUrl: externalUrl.trim() || undefined,
      note,
    })
    setNote('')
    setExternalUrl('')
    setDataUrl(undefined)
    setSizeBytes(0)
  }

  return (
    <SidePanel
      isOpen={isOpen}
      onClose={onClose}
      title={doc.title}
      subtitle={`${doc.code} · v${doc.currentVersion} · ${DOCUMENT_CATEGORY_LABEL[doc.category]}`}
      headerActions={
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          {doc.dataUrl && (
            <a
              href={doc.dataUrl}
              download={doc.fileName}
              className="innov-row-btn"
              style={{ textDecoration: 'none' }}
            >
              <Download size={13} style={{ marginRight: '0.2rem', verticalAlign: 'middle' }} />
              Descargar
            </a>
          )}
          {doc.externalUrl && (
            <a
              href={doc.externalUrl}
              target="_blank"
              rel="noreferrer"
              className="innov-row-btn"
              style={{ textDecoration: 'none' }}
            >
              <ExternalLink size={13} style={{ marginRight: '0.2rem', verticalAlign: 'middle' }} />
              Abrir enlace
            </a>
          )}
          <button
            type="button"
            className="innov-row-btn"
            aria-label="Eliminar documento"
            onClick={() => void onDelete(doc.id)}
          >
            <Trash2 size={13} />
          </button>
        </div>
      }
    >
      <div className="innov-detail-section">
        <div className="innov-detail-grid">
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Categoría</span>
            <span className="innov-detail-card__value">
              <Badge label={DOCUMENT_CATEGORY_LABEL[doc.category]} variant="info" />
            </span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Asociado a</span>
            <span className="innov-detail-card__value">
              {doc.entityLabel || DOCUMENT_ENTITY_LABEL[doc.entityType]}
            </span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Archivo actual</span>
            <span className="innov-detail-card__value">{doc.fileName}</span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Tamaño / Autor</span>
            <span className="innov-detail-card__value">
              {doc.sizeBytes > 0 ? `${Math.round(doc.sizeBytes / 1024)} KB` : 'Enlace'} ·{' '}
              {doc.createdBy}
            </span>
          </div>
        </div>

        {/* Nueva versión */}
        <div className="innov-detail-card" style={{ gap: 'var(--space-2)' }}>
          <span className="innov-detail-card__label">
            <Upload size={12} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
            Subir nueva versión (v{doc.currentVersion + 1})
          </span>
          <form
            onSubmit={e => void handleVersionSubmit(e)}
            style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}
          >
            <input type="file" className="client-form-input" onChange={handleVersionFile} />
            <input
              type="url"
              className="client-form-input"
              placeholder="O nuevo enlace (https://...)"
              value={externalUrl}
              onChange={e => setExternalUrl(e.target.value)}
            />
            <input
              type="text"
              className="client-form-input"
              placeholder="Nota del cambio en esta versión..."
              value={note}
              onChange={e => setNote(e.target.value)}
            />
            <button
              type="submit"
              className="client-modal-btn client-modal-btn--primary"
              style={{ alignSelf: 'flex-end', height: '2rem', padding: '0 0.75rem' }}
            >
              Publicar v{doc.currentVersion + 1}
            </button>
          </form>
        </div>

        {/* Historial de versiones */}
        <div className="innov-detail-card" style={{ gap: 'var(--space-2)' }}>
          <span className="innov-detail-card__label">
            Historial de Versiones ({doc.versions.length})
          </span>
          {doc.versions.map(v => (
            <div
              key={v.version}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0.4rem 0.6rem',
                background: 'var(--color-bg-surface)',
                border: '0.0625rem solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                fontSize: 'var(--font-size-xs)',
                gap: 'var(--space-2)',
              }}
            >
              <div>
                <strong>v{v.version}</strong> · {v.fileName} · {v.uploadedBy}
                <div style={{ color: 'var(--color-text-tertiary)' }}>
                  {new Date(v.uploadedAt).toLocaleString('es-AR')} — {v.note}
                </div>
              </div>
              {v.dataUrl ? (
                <a href={v.dataUrl} download={v.fileName} className="innov-row-btn">
                  Descargar
                </a>
              ) : v.externalUrl ? (
                <a href={v.externalUrl} target="_blank" rel="noreferrer" className="innov-row-btn">
                  Abrir
                </a>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </SidePanel>
  )
}

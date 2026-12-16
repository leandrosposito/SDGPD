import type { FC } from 'react'
import { ArrowRightCircle, Copy, Link2, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { SidePanel } from '@/shared/components/ui/SidePanel'
import { Badge } from '@/shared/components/ui/Badge'
import type { Quote, QuoteStatus } from '@/shared/types/quote.types'
import { QUOTE_STATUS_META, QUOTE_STATUS_ORDER } from '../quoteStatusLabels'

interface QuoteDetailPanelProps {
  quote: Quote | null
  isOpen: boolean
  onClose: () => void
  onEdit: (quote: Quote) => void
  onPrint: (quote: Quote) => void
  onDuplicate: (quote: Quote) => void
  onChangeStatus: (quoteId: string, status: QuoteStatus) => void
  onConvert: (quote: Quote) => void
}

export const QuoteDetailPanel: FC<QuoteDetailPanelProps> = ({
  quote,
  isOpen,
  onClose,
  onEdit,
  onPrint,
  onDuplicate,
  onChangeStatus,
  onConvert,
}) => {
  if (!quote) return null
  const meta = QUOTE_STATUS_META[quote.status]
  const alreadyConverted = Boolean(quote.convertedContractId && quote.convertedProjectId)

  async function handleCopyShareText() {
    if (!quote) return
    const text = `Presupuesto ${quote.quoteNumber} (${quote.clientName}) — Total: ${quote.currency} ${quote.total.toLocaleString('es-AR')} — Vence: ${quote.validUntil || 'A definir'} — Ref: ${quote.shareToken}`
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Resumen y referencia copiados al portapapeles.')
    } catch {
      toast.info(text)
    }
  }

  return (
    <SidePanel
      isOpen={isOpen}
      onClose={onClose}
      title={quote.quoteNumber}
      subtitle={`${quote.clientName} · v${quote.version}`}
      headerActions={
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <button type="button" className="innov-row-btn" onClick={() => onPrint(quote)}>
            <Printer size={13} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
            PDF
          </button>
          <button type="button" className="innov-row-btn" onClick={() => onDuplicate(quote)}>
            <Copy size={13} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
            Duplicar
          </button>
          <button type="button" className="innov-row-btn" onClick={() => onEdit(quote)}>
            Editar
          </button>
        </div>
      }
    >
      <div className="innov-detail-section">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)' }}>
          <Badge label={meta.label} variant={meta.variant} />
          <select
            className="innov-filters-bar__select"
            aria-label="Cambiar estado del presupuesto"
            value={quote.status}
            onChange={e => onChangeStatus(quote.id, e.target.value as QuoteStatus)}
          >
            {QUOTE_STATUS_ORDER.map(s => (
              <option key={s} value={s}>
                {QUOTE_STATUS_META[s].label}
              </option>
            ))}
          </select>
        </div>

        <div className="innov-detail-grid">
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Total</span>
            <span className="innov-detail-card__value">
              {quote.currency} {quote.total.toLocaleString('es-AR')}
            </span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Vigencia</span>
            <span className="innov-detail-card__value">
              {quote.issueDate} → {quote.validUntil || '-'}
            </span>
          </div>
          <div className="innov-detail-card" style={{ gridColumn: '1 / -1' }}>
            <span className="innov-detail-card__label">Descripción</span>
            <span className="innov-detail-card__value">{quote.description || '—'}</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--outline"
            onClick={() => void handleCopyShareText()}
          >
            <Link2 size={15} aria-hidden="true" />
            Copiar resumen de envío
          </button>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            disabled={alreadyConverted || quote.status !== 'approved'}
            title={
              quote.status !== 'approved' && !alreadyConverted
                ? 'Aprobá el presupuesto antes de convertirlo.'
                : undefined
            }
            onClick={() => onConvert(quote)}
          >
            <ArrowRightCircle size={15} aria-hidden="true" />
            {alreadyConverted
              ? 'Ya convertido a Contrato y Proyecto'
              : 'Convertir a Contrato y Proyecto'}
          </button>
        </div>

        <div className="innov-detail-card">
          <span className="innov-detail-card__label">Conceptos ({quote.items.length})</span>
          {quote.items.map(i => (
            <div
              key={i.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 'var(--font-size-xs)',
                padding: '0.2rem 0',
              }}
            >
              <span>
                {i.name} ({i.quantity} {i.unit})
              </span>
              <strong>
                {quote.currency} {i.subtotal.toLocaleString('es-AR')}
              </strong>
            </div>
          ))}
        </div>

        <div className="innov-detail-card">
          <span className="innov-detail-card__label">Historial de Versiones</span>
          <ul
            style={{
              margin: '0.25rem 0 0',
              paddingLeft: '1rem',
              fontSize: 'var(--font-size-xs)',
              color: 'var(--color-text-secondary)',
            }}
          >
            {quote.versions.map(v => (
              <li key={v.version}>
                <strong>v{v.version}</strong> · {new Date(v.savedAt).toLocaleDateString('es-AR')} ·{' '}
                {v.currency} {v.total.toLocaleString('es-AR')} — {v.note}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </SidePanel>
  )
}

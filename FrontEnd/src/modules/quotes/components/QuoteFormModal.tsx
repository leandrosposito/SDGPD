import { useState, type FC } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/shared/components/ui/Modal'
import type {
  Quote,
  QuoteCurrency,
  QuoteFormInput,
  QuoteItemInput,
  QuoteStatus,
} from '@/shared/types/quote.types'
import type { Opportunity } from '@/shared/types/opportunity.types'
import { listClients } from '@/modules/clients/api/clients.store'
import { getCommercialSettingsSnapshot } from '@/modules/settings/api/settingsPreferences.service'
import { computeQuoteTotals } from '../api/quoteCalculations'
import { QUOTE_STATUS_META, QUOTE_STATUS_ORDER } from '../quoteStatusLabels'
import '@/shared/components/ui/ModalForm.css'

interface QuoteFormModalProps {
  isOpen: boolean
  onClose: () => void
  quote?: Quote | null
  initialOpportunity?: Opportunity | null
  onSave: (input: QuoteFormInput, quoteId?: string, versionNote?: string) => Promise<void>
}

const EMPTY_ITEM = (): QuoteItemInput => ({
  name: '',
  description: '',
  quantity: 1,
  unit: 'hora',
  unitPrice: 0,
  discountPercent: 0,
})

const QuoteFormModalInner: FC<Omit<QuoteFormModalProps, 'isOpen'>> = ({
  onClose,
  quote,
  initialOpportunity,
  onSave,
}) => {
  const clients = listClients()
  const commercial = getCommercialSettingsSnapshot()
  const firstClient = clients[0]

  const defaultValidDate = () => {
    const d = new Date()
    d.setDate(d.getDate() + (commercial.defaultQuoteValidityDays || 15))
    return d.toISOString().slice(0, 10)
  }

  const [clientId, setClientId] = useState(
    quote?.clientId ?? initialOpportunity?.clientId ?? firstClient?.id ?? ''
  )
  const [clientName, setClientName] = useState(
    quote?.clientName ?? initialOpportunity?.clientName ?? firstClient?.clientName ?? ''
  )
  const [issueDate, setIssueDate] = useState(
    quote?.issueDate ?? new Date().toISOString().slice(0, 10)
  )
  const [validUntil, setValidUntil] = useState(quote?.validUntil ?? defaultValidDate())
  const [currency, setCurrency] = useState<QuoteCurrency>(
    quote?.currency ?? initialOpportunity?.currency ?? 'USD'
  )
  const [status, setStatus] = useState<QuoteStatus>(quote?.status ?? 'draft')
  const [description, setDescription] = useState(
    quote?.description ?? initialOpportunity?.title ?? ''
  )
  const [paymentTerms, setPaymentTerms] = useState(
    quote?.paymentTerms ?? commercial.defaultPaymentTerms
  )
  const [commercialTerms, setCommercialTerms] = useState(
    quote?.commercialTerms ?? commercial.defaultContractTemplate
  )
  const [notes, setNotes] = useState(quote?.notes ?? initialOpportunity?.description ?? '')
  const [taxRatePercent, setTaxRatePercent] = useState<number>(
    quote?.taxRatePercent ?? commercial.defaultTaxRatePercent
  )
  const [versionNote, setVersionNote] = useState('')
  const [items, setItems] = useState<QuoteItemInput[]>(
    quote?.items.map(i => ({
      id: i.id,
      name: i.name,
      description: i.description,
      quantity: i.quantity,
      unit: i.unit,
      unitPrice: i.unitPrice,
      discountPercent: i.discountPercent,
    })) ??
      (initialOpportunity
        ? [
            {
              name: initialOpportunity.requestedService || initialOpportunity.title,
              description: initialOpportunity.description,
              quantity: 1,
              unit: 'proyecto',
              unitPrice: initialOpportunity.estimatedAmount,
              discountPercent: 0,
            },
          ]
        : [EMPTY_ITEM()])
  )
  const [isSubmitting, setIsSubmitting] = useState(false)

  const computed = computeQuoteTotals(items, taxRatePercent)

  function handleClientSelect(id: string) {
    setClientId(id)
    const found = clients.find(c => c.id === id)
    if (found) setClientName(found.clientName)
  }

  function updateItem(idx: number, patch: Partial<QuoteItemInput>) {
    setItems(prev => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)))
  }

  function removeItem(idx: number) {
    if (items.length <= 1) return
    setItems(prev => prev.filter((_, i) => i !== idx))
  }

  async function handleSubmit() {
    if (!clientName.trim()) {
      toast.error('Indicá el cliente para el presupuesto.')
      return
    }
    const validItems = items.filter(i => i.name.trim() !== '')
    if (validItems.length === 0) {
      toast.error('Agregá al menos un concepto con nombre.')
      return
    }
    setIsSubmitting(true)
    try {
      await onSave(
        {
          clientId,
          clientName,
          opportunityId: quote?.opportunityId ?? initialOpportunity?.id,
          opportunityCode: quote?.opportunityCode ?? initialOpportunity?.code,
          issueDate,
          validUntil,
          currency,
          description,
          commercialTerms,
          paymentTerms,
          notes,
          taxRatePercent,
          status,
          items: validItems,
        },
        quote?.id,
        versionNote || undefined
      )
      toast.success(quote ? 'Presupuesto actualizado (nueva versión).' : 'Presupuesto creado.')
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar el presupuesto.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const footer = (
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
        {isSubmitting ? 'Guardando...' : 'Guardar Presupuesto'}
      </button>
    </div>
  )

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={quote ? `Editar ${quote.quoteNumber}` : 'Nuevo Presupuesto Comercial'}
      footer={footer}
      size="xl"
    >
      <div className="client-form-col">
        <div className="client-form-grid">
          {clients.length > 0 ? (
            <div className="client-form-group">
              <label className="client-form-label">
                Cliente <span className="text-danger">*</span>
              </label>
              <select
                className="client-form-select"
                value={clientId}
                onChange={e => handleClientSelect(e.target.value)}
              >
                <option value="">Seleccionar o escribir nombre...</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.clientName}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="client-form-group">
              <label className="client-form-label">
                Cliente <span className="text-danger">*</span>
              </label>
              <input
                type="text"
                className="client-form-input"
                value={clientName}
                onChange={e => setClientName(e.target.value)}
              />
            </div>
          )}

          <div className="client-form-group">
            <label className="client-form-label">Estado</label>
            <select
              className="client-form-select"
              value={status}
              onChange={e => setStatus(e.target.value as QuoteStatus)}
            >
              {QUOTE_STATUS_ORDER.map(s => (
                <option key={s} value={s}>
                  {QUOTE_STATUS_META[s].label}
                </option>
              ))}
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Fecha</label>
            <input
              type="date"
              className="client-form-input"
              value={issueDate}
              onChange={e => setIssueDate(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Vencimiento</label>
            <input
              type="date"
              className="client-form-input"
              value={validUntil}
              onChange={e => setValidUntil(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Moneda</label>
            <select
              className="client-form-select"
              value={currency}
              onChange={e => setCurrency(e.target.value as QuoteCurrency)}
            >
              <option value="USD">USD</option>
              <option value="ARS">ARS</option>
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Impuestos (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              className="client-form-input"
              value={taxRatePercent}
              onChange={e => setTaxRatePercent(Number(e.target.value))}
            />
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Descripción General / Título</label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: Desarrollo de Sistema Web Open Source + Despliegue"
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>
        </div>

        {/* Conceptos */}
        <div
          style={{
            background: 'var(--color-bg-base)',
            border: '0.0625rem solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-4)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-3)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 'var(--font-size-sm)' }}>Conceptos Presupuestados</strong>
            <button
              type="button"
              className="client-modal-btn client-modal-btn--outline"
              style={{ height: '2rem', padding: '0 0.75rem', fontSize: '0.75rem' }}
              onClick={() => setItems(prev => [...prev, EMPTY_ITEM()])}
            >
              <Plus size={14} aria-hidden="true" />
              Agregar concepto
            </button>
          </div>

          {items.map((item, idx) => (
            <div
              key={idx}
              style={{
                display: 'grid',
                gridTemplateColumns: '2fr 1fr 1fr 1.2fr 0.9fr auto',
                gap: 'var(--space-2)',
                alignItems: 'end',
              }}
            >
              <div className="client-form-group">
                <label className="client-form-label">Concepto</label>
                <input
                  type="text"
                  className="client-form-input"
                  placeholder="Ej: Módulo Autenticación"
                  value={item.name}
                  onChange={e => updateItem(idx, { name: e.target.value })}
                />
              </div>
              <div className="client-form-group">
                <label className="client-form-label">Cant.</label>
                <input
                  type="number"
                  min={0}
                  className="client-form-input"
                  value={item.quantity}
                  onChange={e => updateItem(idx, { quantity: Number(e.target.value) })}
                />
              </div>
              <div className="client-form-group">
                <label className="client-form-label">Unidad</label>
                <input
                  type="text"
                  className="client-form-input"
                  value={item.unit}
                  onChange={e => updateItem(idx, { unit: e.target.value })}
                />
              </div>
              <div className="client-form-group">
                <label className="client-form-label">Precio Unit.</label>
                <input
                  type="number"
                  min={0}
                  className="client-form-input"
                  value={item.unitPrice}
                  onChange={e => updateItem(idx, { unitPrice: Number(e.target.value) })}
                />
              </div>
              <div className="client-form-group">
                <label className="client-form-label">Dto %</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  className="client-form-input"
                  value={item.discountPercent}
                  onChange={e => updateItem(idx, { discountPercent: Number(e.target.value) })}
                />
              </div>
              <button
                type="button"
                aria-label="Quitar concepto"
                onClick={() => removeItem(idx)}
                style={{
                  height: '2.75rem',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--color-danger)',
                  cursor: 'pointer',
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          ))}

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 'var(--space-6)',
              paddingTop: 'var(--space-2)',
              borderTop: '0.0625rem solid var(--color-border)',
              fontSize: 'var(--font-size-sm)',
            }}
          >
            <span>Subtotal: {currency} {computed.subtotal.toLocaleString('es-AR')}</span>
            <span>Descuentos: -{currency} {computed.discountTotal.toLocaleString('es-AR')}</span>
            <span>Impuestos: {currency} {computed.taxAmount.toLocaleString('es-AR')}</span>
            <strong style={{ color: 'var(--color-accent-light)' }}>
              Total: {currency} {computed.total.toLocaleString('es-AR')}
            </strong>
          </div>
        </div>

        <div className="client-form-grid">
          <div className="client-form-group">
            <label className="client-form-label">Condiciones de Pago</label>
            <input
              type="text"
              className="client-form-input"
              value={paymentTerms}
              onChange={e => setPaymentTerms(e.target.value)}
            />
          </div>
          {quote && (
            <div className="client-form-group">
              <label className="client-form-label">Nota de Versión</label>
              <input
                type="text"
                className="client-form-input"
                placeholder="Ej: Ajuste de horas o descuento"
                value={versionNote}
                onChange={e => setVersionNote(e.target.value)}
              />
            </div>
          )}
          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Condiciones Comerciales / Alcance</label>
            <textarea
              className="client-form-input client-form-input--textarea"
              value={commercialTerms}
              onChange={e => setCommercialTerms(e.target.value)}
            />
          </div>
          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Observaciones</label>
            <textarea
              className="client-form-input client-form-input--textarea"
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />
          </div>
        </div>
      </div>
    </Modal>
  )
}

export const QuoteFormModal: FC<QuoteFormModalProps> = ({
  isOpen,
  onClose,
  quote,
  initialOpportunity,
  onSave,
}) => {
  if (!isOpen) return null
  return (
    <QuoteFormModalInner
      key={quote?.id ?? initialOpportunity?.id ?? 'new'}
      onClose={onClose}
      quote={quote}
      initialOpportunity={initialOpportunity}
      onSave={onSave}
    />
  )
}

import type { FC } from 'react'
import { Printer } from 'lucide-react'
import { Modal } from '@/shared/components/ui/Modal'
import type { Quote } from '@/shared/types/quote.types'
import { listClients } from '@/modules/clients/api/clients.store'
import { getCompanyProfileSnapshot } from '@/modules/settings/api/companyProfile.service'
import { QUOTE_STATUS_META } from '../quoteStatusLabels'
import '@/modules/contracts/components/ContractDocumentModal.css'

interface QuoteDocumentModalProps {
  quote: Quote | null
  isOpen: boolean
  onClose: () => void
}

export const QuoteDocumentModal: FC<QuoteDocumentModalProps> = ({ quote, isOpen, onClose }) => {
  if (!quote) return null

  const company = getCompanyProfileSnapshot()
  const client = listClients().find(
    c => c.id === quote.clientId || c.clientName === quote.clientName
  )

  const footer = (
    <div className="client-modal-footer">
      <button type="button" className="client-modal-btn client-modal-btn--outline" onClick={onClose}>
        Cerrar
      </button>
      <button
        type="button"
        className="client-modal-btn client-modal-btn--primary"
        onClick={() => window.print()}
      >
        <Printer size={16} aria-hidden="true" />
        Imprimir / Guardar PDF
      </button>
    </div>
  )

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Vista Previa — ${quote.quoteNumber}`}
      footer={footer}
      size="lg"
    >
      <article className="contract-doc-paper contract-doc-printable">
        <header className="contract-doc-header">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {company.logoDataUrl ? (
              <img
                src={company.logoDataUrl}
                alt={company.tradeName}
                style={{
                  maxHeight: '3.25rem',
                  maxWidth: '12rem',
                  objectFit: 'contain',
                  background: '#000',
                  padding: '0.35rem 0.6rem',
                  borderRadius: '0.375rem',
                }}
              />
            ) : (
              <div className="contract-doc-brand">
                <span className="contract-doc-brand__name">
                  {company.tradeName.toUpperCase()}
                </span>
                <span className="contract-doc-brand__sub">PRESUPUESTO COMERCIAL</span>
              </div>
            )}
            <div style={{ fontSize: '0.75rem', color: '#3f3f46', lineHeight: 1.4 }}>
              <strong>{company.legalName}</strong>
              {company.cuit && ` · CUIT ${company.cuit}`}
              {company.fiscalAddress && ` · ${company.fiscalAddress}`}
              {(company.email || company.phone) && (
                <>
                  <br />
                  {[company.email, company.phone, company.website].filter(Boolean).join(' · ')}
                </>
              )}
            </div>
          </div>

          <div className="contract-doc-meta">
            <strong>{quote.quoteNumber}</strong>
            <span>Versión v{quote.version} · {QUOTE_STATUS_META[quote.status].label}</span>
            <br />
            <span>Emisión: {quote.issueDate}</span>
            <br />
            <span>Válido hasta: {quote.validUntil || 'A definir'}</span>
          </div>
        </header>

        <h3 className="contract-doc-title">{quote.description || 'Propuesta de Servicios'}</h3>

        <section className="contract-doc-grid">
          <div>
            <div className="contract-doc-field__label">Cliente</div>
            <div className="contract-doc-field__value">{quote.clientName}</div>
          </div>
          <div>
            <div className="contract-doc-field__label">CUIT / Identificación</div>
            <div className="contract-doc-field__value">{client?.cuit || 'A confirmar'}</div>
          </div>
          <div>
            <div className="contract-doc-field__label">Condición de Pago</div>
            <div className="contract-doc-field__value">{quote.paymentTerms || 'A convenir'}</div>
          </div>
          <div>
            <div className="contract-doc-field__label">Moneda</div>
            <div className="contract-doc-field__value">{quote.currency}</div>
          </div>
        </section>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr style={{ borderBottom: '0.125rem solid #111111', textAlign: 'left' }}>
              <th style={{ padding: '0.5rem 0.25rem' }}>Concepto</th>
              <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Cant.</th>
              <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Unitario</th>
              <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Dto</th>
              <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {quote.items.map(item => (
              <tr key={item.id} style={{ borderBottom: '0.0625rem solid #e4e4e7' }}>
                <td style={{ padding: '0.5rem 0.25rem' }}>
                  <strong>{item.name}</strong>
                  {item.description && (
                    <div style={{ fontSize: '0.75rem', color: '#52525b' }}>{item.description}</div>
                  )}
                </td>
                <td style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>
                  {item.quantity} {item.unit}
                </td>
                <td style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>
                  {quote.currency} {item.unitPrice.toLocaleString('es-AR')}
                </td>
                <td style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>
                  {item.discountPercent}%
                </td>
                <td style={{ padding: '0.5rem 0.25rem', textAlign: 'right', fontWeight: 600 }}>
                  {quote.currency} {item.subtotal.toLocaleString('es-AR')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.25rem', fontSize: '0.9rem' }}>
          <span>Subtotal: {quote.currency} {quote.subtotal.toLocaleString('es-AR')}</span>
          {quote.discountTotal > 0 && (
            <span>Descuentos: -{quote.currency} {quote.discountTotal.toLocaleString('es-AR')}</span>
          )}
          {quote.taxAmount > 0 && (
            <span>
              Impuestos ({quote.taxRatePercent}%): {quote.currency}{' '}
              {quote.taxAmount.toLocaleString('es-AR')}
            </span>
          )}
          <strong style={{ fontSize: '1.1rem' }}>
            TOTAL: {quote.currency} {quote.total.toLocaleString('es-AR')}
          </strong>
        </div>

        {quote.commercialTerms && (
          <section className="contract-doc-section">
            <h4>Condiciones Comerciales</h4>
            <p>{quote.commercialTerms}</p>
          </section>
        )}

        {company.paymentDetails && (
          <section className="contract-doc-section">
            <h4>Medios de Pago</h4>
            <p>{company.paymentDetails}</p>
          </section>
        )}
      </article>
    </Modal>
  )
}

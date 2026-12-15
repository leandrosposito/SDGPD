import type { FC } from 'react'
import { Printer } from 'lucide-react'
import { Modal } from '@/shared/components/ui/Modal'
import type { Contract } from '@/shared/types/contract.types'
import { listClients } from '@/modules/clients/api/clients.store'
import { getCompanyProfileSnapshot } from '@/modules/settings/api/companyProfile.service'
import {
  CONTRACT_BILLING_LABEL,
  CONTRACT_STATUS_META,
  CONTRACT_TYPE_LABEL,
} from '../contractStatusLabels'
import './ContractDocumentModal.css'

interface ContractDocumentModalProps {
  contract: Contract | null
  isOpen: boolean
  onClose: () => void
}

const IVA_LABEL: Record<string, string> = {
  MT: 'Monotributista',
  RI: 'Responsable Inscripto',
  EX: 'Exento',
}

export const ContractDocumentModal: FC<ContractDocumentModalProps> = ({
  contract,
  isOpen,
  onClose,
}) => {
  if (!contract) return null

  const company = getCompanyProfileSnapshot()
  const client = listClients().find(
    c => c.id === contract.clientId || c.clientName === contract.clientName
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
      title={`Vista Previa — ${contract.contractNumber}`}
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
                <span className="contract-doc-brand__sub">SOFTWARE LIBRE A MEDIDA</span>
              </div>
            )}
            <div style={{ fontSize: '0.75rem', color: '#3f3f46', lineHeight: 1.4 }}>
              <strong>{company.legalName}</strong>
              {company.cuit && ` · CUIT ${company.cuit}`}
              {` · ${IVA_LABEL[company.ivaCondition] ?? company.ivaCondition}`}
              {company.fiscalAddress && (
                <>
                  <br />
                  {company.fiscalAddress}
                </>
              )}
              {(company.email || company.phone || company.website) && (
                <>
                  <br />
                  {[company.email, company.phone, company.website].filter(Boolean).join(' · ')}
                </>
              )}
            </div>
          </div>

          <div className="contract-doc-meta">
            <strong>
              {contract.contractNumber} (v{contract.version ?? 1})
            </strong>
            <span>Estado: {CONTRACT_STATUS_META[contract.status].label}</span>
            <br />
            <span>Fecha emisión: {new Date(contract.createdAt).toLocaleDateString('es-AR')}</span>
            {contract.quoteNumber && (
              <>
                <br />
                <span>Ref. Presupuesto: {contract.quoteNumber}</span>
              </>
            )}
          </div>
        </header>

        <h3 className="contract-doc-title">{contract.title}</h3>

        <section className="contract-doc-grid" aria-label="Partes y condiciones">
          <div>
            <div className="contract-doc-field__label">Cliente</div>
            <div className="contract-doc-field__value">{contract.clientName}</div>
          </div>
          <div>
            <div className="contract-doc-field__label">CUIT / Identificación</div>
            <div className="contract-doc-field__value">{client?.cuit || 'A completar'}</div>
          </div>
          <div>
            <div className="contract-doc-field__label">Tipo de Servicio</div>
            <div className="contract-doc-field__value">{CONTRACT_TYPE_LABEL[contract.type]}</div>
          </div>
          <div>
            <div className="contract-doc-field__label">Proyecto Asociado</div>
            <div className="contract-doc-field__value">
              {contract.projectName || 'Según alcance adjunto'}
            </div>
          </div>
          <div>
            <div className="contract-doc-field__label">Monto y Modalidad</div>
            <div className="contract-doc-field__value">
              {contract.currency} {contract.amount.toLocaleString('es-AR')} (
              {CONTRACT_BILLING_LABEL[contract.billingCycle]})
            </div>
          </div>
          <div>
            <div className="contract-doc-field__label">Licenciamiento</div>
            <div className="contract-doc-field__value">{contract.license}</div>
          </div>
          <div>
            <div className="contract-doc-field__label">Inicio</div>
            <div className="contract-doc-field__value">{contract.startDate || 'A definir'}</div>
          </div>
          <div>
            <div className="contract-doc-field__label">Finalización / Renovación</div>
            <div className="contract-doc-field__value">{contract.endDate || 'A definir'}</div>
          </div>
        </section>

        <section className="contract-doc-section">
          <h4>Alcance, Entregables y Cláusulas</h4>
          <p>
            {contract.termsSummary ||
              'Desarrollo de software a medida bajo los términos de licenciamiento acordados, con entregas parciales validables por el cliente.'}
          </p>
        </section>

        {contract.commercialConditions && (
          <section className="contract-doc-section">
            <h4>Condiciones Comerciales y Pago</h4>
            <p>{contract.commercialConditions}</p>
          </section>
        )}

        {contract.cancellationTerms && (
          <section className="contract-doc-section">
            <h4>Condiciones de Cancelación</h4>
            <p>{contract.cancellationTerms}</p>
          </section>
        )}

        {contract.acceptanceRecord && (
          <section className="contract-doc-section">
            <h4>Constancia de Aceptación Comercial</h4>
            <p>
              Aceptado por {contract.acceptanceRecord.acceptedBy} el{' '}
              {new Date(contract.acceptanceRecord.acceptedAt).toLocaleString('es-AR')} mediante{' '}
              {contract.acceptanceRecord.method}. Registro comercial interno (no constituye firma
              digital certificada).
            </p>
          </section>
        )}

        {company.paymentDetails && (
          <section className="contract-doc-section">
            <h4>Datos Bancarios y Medios de Pago</h4>
            <p>{company.paymentDetails}</p>
          </section>
        )}

        <footer className="contract-doc-signatures">
          <div className="contract-doc-sign-box">
            <strong>{company.legalName}</strong>
            <div>Prestador</div>
          </div>
          <div className="contract-doc-sign-box">
            <strong>{contract.clientName}</strong>
            <div>Cliente</div>
          </div>
        </footer>
      </article>
    </Modal>
  )
}

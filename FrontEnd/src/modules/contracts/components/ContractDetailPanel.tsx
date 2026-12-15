import { useState, type FC, type FormEvent } from 'react'
import { CheckCircle2, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { SidePanel } from '@/shared/components/ui/SidePanel'
import { Badge } from '@/shared/components/ui/Badge'
import type { Contract, ContractStatus } from '@/shared/types/contract.types'
import { listAllCashTransactionsSnapshot } from '@/modules/cash/api/cash.service'
import { formatCashAmount, resolveTxCurrency } from '@/modules/cash/api/cashCalculations'
import {
  CONTRACT_BILLING_LABEL,
  CONTRACT_STATUS_META,
  CONTRACT_STATUS_ORDER,
  CONTRACT_TYPE_LABEL,
} from '../contractStatusLabels'
import '@/shared/components/ui/ModalForm.css'

interface ContractDetailPanelProps {
  contract: Contract | null
  isOpen: boolean
  onClose: () => void
  onEdit: (contract: Contract) => void
  onPrint: (contract: Contract) => void
  onChangeStatus: (contractId: string, status: ContractStatus) => void
  onRegisterAcceptance: (
    contractId: string,
    acceptedBy: string,
    method: string,
    note?: string
  ) => Promise<void>
}

export const ContractDetailPanel: FC<ContractDetailPanelProps> = ({
  contract,
  isOpen,
  onClose,
  onEdit,
  onPrint,
  onChangeStatus,
  onRegisterAcceptance,
}) => {
  const [showAcceptForm, setShowAcceptForm] = useState(false)
  const [acceptedBy, setAcceptedBy] = useState('')
  const [acceptMethod, setAcceptMethod] = useState('Aceptación comercial registrada (PDF / Email)')
  const [acceptNote, setAcceptNote] = useState('')
  const [isSavingAcceptance, setIsSavingAcceptance] = useState(false)

  if (!contract) return null
  const meta = CONTRACT_STATUS_META[contract.status]

  const linkedPayments = listAllCashTransactionsSnapshot().filter(
    t =>
      t.status !== 'voided' &&
      t.type === 'income' &&
      (t.contractId === contract.id ||
        (t.linkedVoucher && t.linkedVoucher === contract.contractNumber))
  )
  const collectedByCurrency = linkedPayments.reduce<Record<'ARS' | 'USD', number>>(
    (acc, t) => {
      acc[resolveTxCurrency(t)] += t.amount
      return acc
    },
    { ARS: 0, USD: 0 }
  )
  const collectedParts = (['ARS', 'USD'] as const)
    .filter(cur => collectedByCurrency[cur] > 0)
    .map(cur => formatCashAmount(collectedByCurrency[cur], cur))
  const collectedDisplay = collectedParts.length > 0 ? collectedParts.join(' + ') : '$0'

  async function handleAcceptSubmit(e: FormEvent) {
    e.preventDefault()
    if (!contract || !acceptedBy.trim()) {
      toast.error('Indicá el nombre de quien aceptó el contrato.')
      return
    }
    setIsSavingAcceptance(true)
    try {
      await onRegisterAcceptance(
        contract.id,
        acceptedBy,
        acceptMethod,
        acceptNote.trim() || undefined
      )
      setShowAcceptForm(false)
      setAcceptedBy('')
      setAcceptNote('')
    } finally {
      setIsSavingAcceptance(false)
    }
  }

  return (
    <SidePanel
      isOpen={isOpen}
      onClose={onClose}
      title={contract.title}
      subtitle={`${contract.contractNumber} · ${contract.clientName} · v${contract.version ?? 1}`}
      headerActions={
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <button
            type="button"
            className="innov-row-btn"
            onClick={() => onPrint(contract)}
            title="Ver documento imprimible / PDF"
          >
            <Printer size={13} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
            PDF
          </button>
          <button type="button" className="innov-row-btn" onClick={() => onEdit(contract)}>
            Editar
          </button>
        </div>
      }
    >
      <div className="innov-detail-section">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--space-3)',
          }}
        >
          <Badge label={meta.label} variant={meta.variant} />
          <select
            className="innov-filters-bar__select"
            aria-label="Cambiar estado del contrato"
            value={contract.status}
            onChange={e => onChangeStatus(contract.id, e.target.value as ContractStatus)}
          >
            {CONTRACT_STATUS_ORDER.map(s => (
              <option key={s} value={s}>
                {CONTRACT_STATUS_META[s].label}
              </option>
            ))}
          </select>
        </div>

        <div className="innov-detail-grid">
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Cliente</span>
            <span className="innov-detail-card__value">{contract.clientName}</span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Proyecto</span>
            <span className="innov-detail-card__value">
              {contract.projectName || 'Sin proyecto vinculado'}
            </span>
          </div>
          {contract.quoteNumber && (
            <div className="innov-detail-card">
              <span className="innov-detail-card__label">Presupuesto Origen</span>
              <span className="innov-detail-card__value">{contract.quoteNumber}</span>
            </div>
          )}
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Tipo / Plantilla</span>
            <span className="innov-detail-card__value">
              {CONTRACT_TYPE_LABEL[contract.type]}
              {contract.templateName ? ` (${contract.templateName})` : ''}
            </span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Licencia</span>
            <span className="innov-detail-card__value">{contract.license}</span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Monto Acordado</span>
            <span className="innov-detail-card__value">
              {contract.currency} {contract.amount.toLocaleString('es-AR')} (
              {CONTRACT_BILLING_LABEL[contract.billingCycle]})
            </span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Cobrado en Caja</span>
            <span
              className="innov-detail-card__value"
              style={{ color: linkedPayments.length > 0 ? 'var(--color-success)' : undefined }}
            >
              {collectedDisplay} ({linkedPayments.length} mov.)
            </span>
          </div>
          <div className="innov-detail-card" style={{ gridColumn: '1 / -1' }}>
            <span className="innov-detail-card__label">Vigencia</span>
            <span className="innov-detail-card__value">
              {contract.startDate || '-'} → {contract.endDate || 'Indefinido'}
            </span>
          </div>
        </div>

        <div className="innov-detail-card">
          <span className="innov-detail-card__label">Cláusulas y Entregables</span>
          <span className="innov-detail-card__value">
            {contract.termsSummary || 'Sin resumen cargado todavía.'}
          </span>
        </div>

        {contract.commercialConditions && (
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Condiciones Comerciales</span>
            <span className="innov-detail-card__value">{contract.commercialConditions}</span>
          </div>
        )}

        {contract.cancellationTerms && (
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Condiciones de Cancelación</span>
            <span className="innov-detail-card__value">{contract.cancellationTerms}</span>
          </div>
        )}

        {/* Registro de aceptación comercial */}
        <div className="innov-detail-card" style={{ gap: 'var(--space-2)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="innov-detail-card__label">Aceptación / Firma Comercial</span>
            {!contract.acceptanceRecord && (
              <button
                type="button"
                className="innov-row-btn"
                onClick={() => setShowAcceptForm(prev => !prev)}
              >
                <CheckCircle2 size={13} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
                {showAcceptForm ? 'Cancelar' : 'Registrar aceptación'}
              </button>
            )}
          </div>

          {contract.acceptanceRecord ? (
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
              <div>
                <strong>Aceptado por:</strong> {contract.acceptanceRecord.acceptedBy}
              </div>
              <div>
                <strong>Fecha:</strong>{' '}
                {new Date(contract.acceptanceRecord.acceptedAt).toLocaleString('es-AR')}
              </div>
              <div>
                <strong>Medio:</strong> {contract.acceptanceRecord.method}
              </div>
              {contract.acceptanceRecord.note && (
                <div>
                  <strong>Detalle:</strong> {contract.acceptanceRecord.note}
                </div>
              )}
              <div style={{ marginTop: '0.25rem', color: 'var(--color-text-tertiary)' }}>
                Nota: registro de aceptación comercial interna (no constituye firma digital certificada).
              </div>
            </div>
          ) : showAcceptForm ? (
            <form
              onSubmit={e => void handleAcceptSubmit(e)}
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}
            >
              <input
                type="text"
                className="client-form-input"
                placeholder="Nombre completo y cargo de quien acepta *"
                value={acceptedBy}
                onChange={e => setAcceptedBy(e.target.value)}
              />
              <select
                className="client-form-select"
                value={acceptMethod}
                onChange={e => setAcceptMethod(e.target.value)}
              >
                <option value="Aceptación comercial registrada (PDF / Email)">
                  Aceptación por Email / PDF
                </option>
                <option value="Firma ológrafa escaneada">Firma ológrafa escaneada</option>
                <option value="Confirmación presencial / WhatsApp">
                  Confirmación presencial / WhatsApp
                </option>
              </select>
              <input
                type="text"
                className="client-form-input"
                placeholder="Observación / Referencia de respaldo (opcional)"
                value={acceptNote}
                onChange={e => setAcceptNote(e.target.value)}
              />
              <span style={{ fontSize: '0.7rem', color: 'var(--color-text-tertiary)' }}>
                Este registro documenta la aceptación comercial y no equivale a firma digital criptográfica certificada.
              </span>
              <button
                type="submit"
                className="client-modal-btn client-modal-btn--primary"
                style={{ alignSelf: 'flex-end', height: '2rem', padding: '0 0.75rem' }}
                disabled={isSavingAcceptance}
              >
                {isSavingAcceptance ? 'Registrando...' : 'Confirmar aceptación'}
              </button>
            </form>
          ) : (
            <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              Aún sin registro de aceptación formal del cliente.
            </span>
          )}
        </div>

        {/* Historial de versiones */}
        {contract.versions && contract.versions.length > 0 && (
          <div className="innov-detail-card" style={{ gap: 'var(--space-2)' }}>
            <span className="innov-detail-card__label">
              Historial de Versiones ({contract.versions.length})
            </span>
            {contract.versions.map(v => (
              <div
                key={`${v.version}-${v.savedAt}`}
                style={{
                  fontSize: 'var(--font-size-xs)',
                  padding: '0.35rem 0.5rem',
                  background: 'var(--color-bg-surface)',
                  borderRadius: 'var(--radius-sm)',
                  border: '0.0625rem solid var(--color-border)',
                }}
              >
                <strong>v{v.version}</strong> · {new Date(v.savedAt).toLocaleString('es-AR')} ·{' '}
                {v.currency} {v.amount.toLocaleString('es-AR')} ·{' '}
                {CONTRACT_STATUS_META[v.status].label}
                {v.note ? ` — ${v.note}` : ''}
              </div>
            ))}
          </div>
        )}
      </div>
    </SidePanel>
  )
}

import type { FC } from 'react'
import { FileText } from 'lucide-react'
import { SidePanel } from '@/shared/components/ui/SidePanel'
import { Badge } from '@/shared/components/ui/Badge'
import type { Opportunity, OpportunityStage } from '@/shared/types/opportunity.types'
import { OPPORTUNITY_STAGE_META, OPPORTUNITY_STAGE_ORDER } from '../opportunityStatusLabels'

interface OpportunityDetailPanelProps {
  opportunity: Opportunity | null
  isOpen: boolean
  onClose: () => void
  onEdit: (opportunity: Opportunity) => void
  onChangeStage: (opportunityId: string, nextStage: OpportunityStage) => void
  onConvertToQuote: (opportunity: Opportunity) => void
}

export const OpportunityDetailPanel: FC<OpportunityDetailPanelProps> = ({
  opportunity,
  isOpen,
  onClose,
  onEdit,
  onChangeStage,
  onConvertToQuote,
}) => {
  if (!opportunity) return null
  const meta = OPPORTUNITY_STAGE_META[opportunity.stage]

  return (
    <SidePanel
      isOpen={isOpen}
      onClose={onClose}
      title={opportunity.title}
      subtitle={`${opportunity.code} · ${opportunity.clientName}`}
      headerActions={
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <button
            type="button"
            className="innov-row-btn"
            onClick={() => onConvertToQuote(opportunity)}
          >
            <FileText size={13} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
            Presupuestar
          </button>
          <button type="button" className="innov-row-btn" onClick={() => onEdit(opportunity)}>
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
            aria-label="Cambiar etapa"
            value={opportunity.stage}
            onChange={e => onChangeStage(opportunity.id, e.target.value as OpportunityStage)}
          >
            {OPPORTUNITY_STAGE_ORDER.map(s => (
              <option key={s} value={s}>
                {OPPORTUNITY_STAGE_META[s].label}
              </option>
            ))}
          </select>
        </div>

        <div className="innov-detail-grid">
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Importe Estimado</span>
            <span className="innov-detail-card__value">
              {opportunity.currency} {opportunity.estimatedAmount.toLocaleString('es-AR')}
            </span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Probabilidad</span>
            <span className="innov-detail-card__value">{opportunity.probability}%</span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Servicio</span>
            <span className="innov-detail-card__value">
              {opportunity.requestedService || 'A definir'}
            </span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Seguimiento</span>
            <span className="innov-detail-card__value">
              {opportunity.followUpDate || 'Sin fecha'} · {opportunity.owner}
            </span>
          </div>
        </div>

        {opportunity.convertedQuoteNumber && (
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Presupuesto Generado</span>
            <span className="innov-detail-card__value" style={{ color: 'var(--color-success)' }}>
              {opportunity.convertedQuoteNumber}
            </span>
          </div>
        )}

        <div className="innov-detail-card">
          <span className="innov-detail-card__label">Próxima Acción</span>
          <span className="innov-detail-card__value">
            {opportunity.nextAction || 'Sin acción definida'}
          </span>
        </div>

        <div className="innov-detail-card">
          <span className="innov-detail-card__label">Descripción y Notas</span>
          <span className="innov-detail-card__value">
            {opportunity.description || opportunity.notes || 'Sin notas cargadas.'}
          </span>
        </div>

        <div className="innov-detail-card">
          <span className="innov-detail-card__label">Historial de Cambios</span>
          <ul
            style={{
              margin: '0.25rem 0 0',
              paddingLeft: '1rem',
              fontSize: 'var(--font-size-xs)',
              color: 'var(--color-text-secondary)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.25rem',
            }}
          >
            {opportunity.history.map(h => (
              <li key={h.id}>
                <strong>{new Date(h.date).toLocaleDateString('es-AR')}</strong> ({h.author}):{' '}
                {h.note}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </SidePanel>
  )
}

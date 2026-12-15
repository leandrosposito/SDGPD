import { useState, type FC } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/shared/components/ui/Modal'
import type {
  Opportunity,
  OpportunityCurrency,
  OpportunityFormInput,
  OpportunityStage,
} from '@/shared/types/opportunity.types'
import { listClients } from '@/modules/clients/api/clients.store'
import { OPPORTUNITY_STAGE_META, OPPORTUNITY_STAGE_ORDER } from '../opportunityStatusLabels'
import '@/shared/components/ui/ModalForm.css'

interface OpportunityFormModalProps {
  isOpen: boolean
  onClose: () => void
  opportunity?: Opportunity | null
  onSave: (input: OpportunityFormInput, opportunityId?: string) => Promise<void>
}

const OpportunityFormModalInner: FC<Omit<OpportunityFormModalProps, 'isOpen'>> = ({
  onClose,
  opportunity,
  onSave,
}) => {
  const clients = listClients()
  const firstClient = clients[0]

  const [clientId, setClientId] = useState(opportunity?.clientId ?? firstClient?.id ?? '')
  const [clientName, setClientName] = useState(
    opportunity?.clientName ?? firstClient?.clientName ?? ''
  )
  const [title, setTitle] = useState(opportunity?.title ?? '')
  const [requestedService, setRequestedService] = useState(opportunity?.requestedService ?? '')
  const [description, setDescription] = useState(opportunity?.description ?? '')
  const [currency, setCurrency] = useState<OpportunityCurrency>(opportunity?.currency ?? 'USD')
  const [estimatedAmount, setEstimatedAmount] = useState<number>(opportunity?.estimatedAmount ?? 0)
  const [stage, setStage] = useState<OpportunityStage>(opportunity?.stage ?? 'nuevo_contacto')
  const [probability, setProbability] = useState<number>(opportunity?.probability ?? 10)
  const [owner, setOwner] = useState(opportunity?.owner ?? 'Usuario de Demostracion')
  const [nextAction, setNextAction] = useState(opportunity?.nextAction ?? '')
  const [followUpDate, setFollowUpDate] = useState(
    opportunity?.followUpDate ?? new Date().toISOString().slice(0, 10)
  )
  const [notes, setNotes] = useState(opportunity?.notes ?? '')
  const [isSubmitting, setIsSubmitting] = useState(false)

  function handleClientChange(id: string) {
    setClientId(id)
    const found = clients.find(c => c.id === id)
    if (found) setClientName(found.clientName)
  }

  function handleStageChange(next: OpportunityStage) {
    setStage(next)
    setProbability(OPPORTUNITY_STAGE_META[next].defaultProbability)
  }

  async function handleSubmit() {
    if (!title.trim()) {
      toast.error('Ingresá un nombre para la oportunidad.')
      return
    }
    setIsSubmitting(true)
    try {
      await onSave(
        {
          clientId,
          clientName,
          title,
          description,
          requestedService,
          estimatedAmount,
          currency,
          probability,
          owner,
          nextAction,
          followUpDate,
          notes,
          stage,
        },
        opportunity?.id
      )
      toast.success(opportunity ? 'Oportunidad actualizada.' : 'Oportunidad creada.')
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar la oportunidad.')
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
        {isSubmitting ? 'Guardando...' : 'Guardar Oportunidad'}
      </button>
    </div>
  )

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={opportunity ? `Editar ${opportunity.code}` : 'Nueva Oportunidad Comercial'}
      footer={footer}
      size="lg"
    >
      <div className="client-form-col">
        <div className="client-form-grid">
          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">
              Nombre de la Oportunidad <span className="text-danger">*</span>
            </label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: Portal de Turnos Open Source"
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
          </div>

          {clients.length > 0 ? (
            <div className="client-form-group">
              <label className="client-form-label">Cliente</label>
              <select
                className="client-form-select"
                value={clientId}
                onChange={e => handleClientChange(e.target.value)}
              >
                <option value="">Prospecto sin ficha</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.clientName}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="client-form-group">
              <label className="client-form-label">Cliente / Prospecto</label>
              <input
                type="text"
                className="client-form-input"
                placeholder="Nombre del prospecto"
                value={clientName}
                onChange={e => setClientName(e.target.value)}
              />
            </div>
          )}

          <div className="client-form-group">
            <label className="client-form-label">Servicio Solicitado</label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: App Web, API, ERP Libre"
              value={requestedService}
              onChange={e => setRequestedService(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Etapa</label>
            <select
              className="client-form-select"
              value={stage}
              onChange={e => handleStageChange(e.target.value as OpportunityStage)}
            >
              {OPPORTUNITY_STAGE_ORDER.map(s => (
                <option key={s} value={s}>
                  {OPPORTUNITY_STAGE_META[s].label}
                </option>
              ))}
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Probabilidad ({probability}%)</label>
            <input
              type="number"
              min={0}
              max={100}
              className="client-form-input"
              value={probability}
              onChange={e => setProbability(Number(e.target.value))}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Moneda</label>
            <select
              className="client-form-select"
              value={currency}
              onChange={e => setCurrency(e.target.value as OpportunityCurrency)}
            >
              <option value="USD">USD</option>
              <option value="ARS">ARS</option>
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Importe Estimado ({currency})</label>
            <input
              type="number"
              min={0}
              className="client-form-input"
              value={estimatedAmount}
              onChange={e => setEstimatedAmount(Number(e.target.value))}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Próxima Acción</label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: Enviar alcance y llamada de cierre"
              value={nextAction}
              onChange={e => setNextAction(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Fecha de Seguimiento</label>
            <input
              type="date"
              className="client-form-input"
              value={followUpDate}
              onChange={e => setFollowUpDate(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Responsable</label>
            <input
              type="text"
              className="client-form-input"
              value={owner}
              onChange={e => setOwner(e.target.value)}
            />
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Descripción del Requerimiento</label>
            <textarea
              className="client-form-input client-form-input--textarea"
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Notas Internas</label>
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

export const OpportunityFormModal: FC<OpportunityFormModalProps> = ({
  isOpen,
  onClose,
  opportunity,
  onSave,
}) => {
  if (!isOpen) return null
  return (
    <OpportunityFormModalInner
      key={opportunity?.id ?? 'new'}
      onClose={onClose}
      opportunity={opportunity}
      onSave={onSave}
    />
  )
}

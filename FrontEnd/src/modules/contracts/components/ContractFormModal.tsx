import { useState, type FC } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/shared/components/ui/Modal'
import type {
  Contract,
  ContractBillingCycle,
  ContractCurrency,
  ContractFormInput,
  ContractStatus,
  ContractType,
} from '@/shared/types/contract.types'
import { listClients } from '@/modules/clients/api/clients.store'
import { listProjects } from '@/modules/projects/api/projects.store'
import { listQuotes } from '@/modules/quotes/api/quotes.store'
import {
  CONTRACT_BILLING_LABEL,
  CONTRACT_STATUS_META,
  CONTRACT_STATUS_ORDER,
  CONTRACT_TYPE_LABEL,
  CONTRACT_TYPE_ORDER,
} from '../contractStatusLabels'
import '@/shared/components/ui/ModalForm.css'

interface ContractFormModalProps {
  isOpen: boolean
  onClose: () => void
  contract?: Contract | null
  onSave: (input: ContractFormInput, contractId?: string) => Promise<void>
}

interface ContractTemplate {
  id: string
  name: string
  type: ContractType
  license: string
  billingCycle: ContractBillingCycle
  termsSummary: string
  commercialConditions: string
  cancellationTerms: string
}

const CONTRACT_TEMPLATES: ContractTemplate[] = [
  {
    id: 'oss-dev',
    name: 'Desarrollo de Software Libre a Medida',
    type: 'development',
    license: 'MIT',
    billingCycle: 'milestone',
    termsSummary:
      'Desarrollo de software según especificaciones técnicas acordadas, entregas iterativas validadas en entorno de pruebas y entrega de código fuente bajo licencia open source.',
    commercialConditions:
      '50% al inicio del proyecto, 30% contra entrega de versión beta/QA y 20% contra entrega final en producción.',
    cancellationTerms:
      'Cualquiera de las partes podrá rescindir con preaviso de 15 días corridos. Se liquidarán únicamente las etapas y horas efectivamente ejecutadas hasta la fecha.',
  },
  {
    id: 'monthly-support',
    name: 'Mantenimiento y Evolución Mensual',
    type: 'maintenance',
    license: 'Apache-2.0',
    billingCycle: 'monthly',
    termsSummary:
      'Servicio mensual de monitoreo preventivo, parches de seguridad, actualizaciones de dependencias y bolsa de horas de mejora evolutiva.',
    commercialConditions:
      'Facturación mensual por adelantado del 1 al 5 de cada mes. Horas no utilizadas no acumulables salvo acuerdo escrito.',
    cancellationTerms:
      'Renovación mensual automática. Cancelación sin penalidad avisando con 30 días de anticipación al próximo ciclo.',
  },
  {
    id: 'consulting',
    name: 'Consultoría y Arquitectura Tecnológica',
    type: 'consulting',
    license: 'Dual / Comercial',
    billingCycle: 'one_time',
    termsSummary:
      'Relevamiento técnico, auditoría de arquitectura/código, recomendaciones de seguridad y plan de implementación documentado.',
    commercialConditions:
      '100% contra entrega de informe ejecutivo y presentación técnica al equipo del cliente.',
    cancellationTerms:
      'En caso de suspensión anticipada se abonará el porcentaje de avance documentado.',
  },
]

const ContractFormModalInner: FC<Omit<ContractFormModalProps, 'isOpen'>> = ({
  onClose,
  contract,
  onSave,
}) => {
  const clients = listClients()
  const projects = listProjects()
  const quotes = listQuotes()
  const firstClient = clients[0]

  const [templateName, setTemplateName] = useState(contract?.templateName ?? '')
  const [title, setTitle] = useState(contract?.title ?? '')
  const [clientId, setClientId] = useState(contract?.clientId ?? firstClient?.id ?? '')
  const [clientName, setClientName] = useState(
    contract?.clientName ?? firstClient?.clientName ?? ''
  )
  const [projectId, setProjectId] = useState(contract?.projectId ?? '')
  const [projectName, setProjectName] = useState(contract?.projectName ?? '')
  const [quoteId, setQuoteId] = useState(contract?.quoteId ?? '')
  const [quoteNumber, setQuoteNumber] = useState(contract?.quoteNumber ?? '')
  const [type, setType] = useState<ContractType>(contract?.type ?? 'development')
  const [license, setLicense] = useState(contract?.license ?? 'MIT')
  const [currency, setCurrency] = useState<ContractCurrency>(contract?.currency ?? 'USD')
  const [amount, setAmount] = useState<number>(contract?.amount ?? 0)
  const [billingCycle, setBillingCycle] = useState<ContractBillingCycle>(
    contract?.billingCycle ?? 'milestone'
  )
  const [startDate, setStartDate] = useState(
    contract?.startDate ?? new Date().toISOString().slice(0, 10)
  )
  const [endDate, setEndDate] = useState(contract?.endDate ?? '')
  const [status, setStatus] = useState<ContractStatus>(contract?.status ?? 'draft')
  const [termsSummary, setTermsSummary] = useState(contract?.termsSummary ?? '')
  const [commercialConditions, setCommercialConditions] = useState(
    contract?.commercialConditions ?? ''
  )
  const [cancellationTerms, setCancellationTerms] = useState(
    contract?.cancellationTerms ?? ''
  )
  const [versionNote, setVersionNote] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  function handleClientSelect(selectedId: string) {
    setClientId(selectedId)
    const found = clients.find(c => c.id === selectedId)
    if (found) setClientName(found.clientName)
  }

  function handleProjectSelect(selectedId: string) {
    setProjectId(selectedId)
    const found = projects.find(p => p.id === selectedId)
    setProjectName(found?.name ?? '')
  }

  function handleQuoteSelect(selectedId: string) {
    setQuoteId(selectedId)
    const found = quotes.find(q => q.id === selectedId)
    setQuoteNumber(found?.quoteNumber ?? '')
    if (found && !contract) {
      if (!title.trim()) setTitle(found.description || `Contrato ${found.quoteNumber}`)
      if (!clientId && found.clientId) {
        setClientId(found.clientId)
        setClientName(found.clientName)
      }
      if (amount === 0) {
        setCurrency(found.currency)
        setAmount(found.total)
      }
      if (!commercialConditions.trim() && found.commercialTerms) {
        setCommercialConditions(found.commercialTerms)
      }
    }
  }

  function applyTemplate(tplId: string) {
    const tpl = CONTRACT_TEMPLATES.find(t => t.id === tplId)
    if (!tpl) {
      setTemplateName('')
      return
    }
    setTemplateName(tpl.name)
    setType(tpl.type)
    setLicense(tpl.license)
    setBillingCycle(tpl.billingCycle)
    setTermsSummary(tpl.termsSummary)
    setCommercialConditions(tpl.commercialConditions)
    setCancellationTerms(tpl.cancellationTerms)
    if (!title.trim()) {
      setTitle(tpl.name)
    }
    toast.success(`Plantilla "${tpl.name}" aplicada.`)
  }

  async function handleSubmit() {
    if (!title.trim()) {
      toast.error('Ingresá un título para el contrato.')
      return
    }
    setIsSubmitting(true)
    try {
      await onSave(
        {
          title,
          clientId,
          clientName,
          projectId: projectId || undefined,
          projectName: projectName || undefined,
          quoteId: quoteId || undefined,
          quoteNumber: quoteNumber || undefined,
          type,
          templateName: templateName || undefined,
          license,
          amount,
          currency,
          billingCycle,
          startDate,
          endDate,
          status,
          termsSummary,
          commercialConditions,
          cancellationTerms,
          versionNote: versionNote.trim() || undefined,
        },
        contract?.id
      )
      toast.success(contract ? 'Contrato actualizado.' : 'Contrato creado.')
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar el contrato.')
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
        {isSubmitting ? 'Guardando...' : 'Guardar Contrato'}
      </button>
    </div>
  )

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={contract ? `Editar ${contract.contractNumber}` : 'Nuevo Contrato'}
      footer={footer}
      size="lg"
    >
      <div className="client-form-col">
        <div className="client-form-grid">
          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Plantilla base (opcional)</label>
            <select
              className="client-form-select"
              value={CONTRACT_TEMPLATES.find(t => t.name === templateName)?.id ?? ''}
              onChange={e => applyTemplate(e.target.value)}
            >
              <option value="">Personalizado / Sin plantilla</option>
              {CONTRACT_TEMPLATES.map(tpl => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </select>
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">
              Título del Contrato <span className="text-danger">*</span>
            </label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: Acuerdo de Desarrollo y Licenciamiento Open Source"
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
                onChange={e => handleClientSelect(e.target.value)}
              >
                <option value="">Sin cliente vinculado</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.clientName}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="client-form-group">
              <label className="client-form-label">Cliente</label>
              <input
                type="text"
                className="client-form-input"
                placeholder="Ej: Nombre del cliente"
                value={clientName}
                onChange={e => setClientName(e.target.value)}
              />
            </div>
          )}

          <div className="client-form-group">
            <label className="client-form-label">Proyecto Vinculado (opcional)</label>
            {projects.length > 0 ? (
              <select
                className="client-form-select"
                value={projectId}
                onChange={e => handleProjectSelect(e.target.value)}
              >
                <option value="">Sin proyecto asociado</option>
                {projects.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                className="client-form-input"
                placeholder="Nombre del proyecto (opcional)"
                value={projectName}
                onChange={e => setProjectName(e.target.value)}
              />
            )}
          </div>

          {quotes.length > 0 && (
            <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
              <label className="client-form-label">Presupuesto de origen (opcional)</label>
              <select
                className="client-form-select"
                value={quoteId}
                onChange={e => handleQuoteSelect(e.target.value)}
              >
                <option value="">Sin presupuesto asociado</option>
                {quotes.map(q => (
                  <option key={q.id} value={q.id}>
                    {q.quoteNumber} — {q.description || q.clientName} ({q.currency} {q.total.toLocaleString('es-AR')})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="client-form-group">
            <label className="client-form-label">Tipo de Acuerdo</label>
            <select
              className="client-form-select"
              value={type}
              onChange={e => setType(e.target.value as ContractType)}
            >
              {CONTRACT_TYPE_ORDER.map(t => (
                <option key={t} value={t}>
                  {CONTRACT_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Estado</label>
            <select
              className="client-form-select"
              value={status}
              onChange={e => setStatus(e.target.value as ContractStatus)}
            >
              {CONTRACT_STATUS_ORDER.map(s => (
                <option key={s} value={s}>
                  {CONTRACT_STATUS_META[s].label}
                </option>
              ))}
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Licencia del Software</label>
            <select
              className="client-form-select"
              value={license}
              onChange={e => setLicense(e.target.value)}
            >
              <option value="MIT">MIT (Software Libre)</option>
              <option value="GPL-3.0">GPL-3.0</option>
              <option value="AGPL-3.0">AGPL-3.0</option>
              <option value="Apache-2.0">Apache-2.0</option>
              <option value="Dual / Comercial">Dual / Comercial</option>
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Modalidad de Cobro</label>
            <select
              className="client-form-select"
              value={billingCycle}
              onChange={e => setBillingCycle(e.target.value as ContractBillingCycle)}
            >
              {(['milestone', 'one_time', 'monthly'] as const).map(cycle => (
                <option key={cycle} value={cycle}>
                  {CONTRACT_BILLING_LABEL[cycle]}
                </option>
              ))}
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Moneda</label>
            <select
              className="client-form-select"
              value={currency}
              onChange={e => setCurrency(e.target.value as ContractCurrency)}
            >
              <option value="USD">USD</option>
              <option value="ARS">ARS</option>
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Monto ({currency})</label>
            <input
              type="number"
              min={0}
              className="client-form-input"
              value={amount}
              onChange={e => setAmount(Number(e.target.value))}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Fecha de Inicio</label>
            <input
              type="date"
              className="client-form-input"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Fecha de Finalización / Renovación</label>
            <input
              type="date"
              className="client-form-input"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
            />
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Cláusulas Clave / Entregables</label>
            <textarea
              className="client-form-input client-form-input--textarea"
              placeholder="Detallá entregables, hitos de pago, soporte incluido y condiciones de licencia..."
              value={termsSummary}
              onChange={e => setTermsSummary(e.target.value)}
            />
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Condiciones Comerciales y Pago</label>
            <textarea
              className="client-form-input client-form-input--textarea"
              placeholder="Forma de pago, anticipos, facturación..."
              value={commercialConditions}
              onChange={e => setCommercialConditions(e.target.value)}
            />
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Condiciones de Cancelación / Rescisión</label>
            <textarea
              className="client-form-input client-form-input--textarea"
              placeholder="Plazos de preaviso y liquidación de horas/hitos ejecutados..."
              value={cancellationTerms}
              onChange={e => setCancellationTerms(e.target.value)}
            />
          </div>

          {contract && (
            <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
              <label className="client-form-label">Motivo de modificación (para historial)</label>
              <input
                type="text"
                className="client-form-input"
                placeholder="Ej: Ajuste de monto y plazo por alcance adicional"
                value={versionNote}
                onChange={e => setVersionNote(e.target.value)}
              />
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

export const ContractFormModal: FC<ContractFormModalProps> = ({
  isOpen,
  onClose,
  contract,
  onSave,
}) => {
  if (!isOpen) return null
  return (
    <ContractFormModalInner
      key={contract?.id ?? 'new'}
      onClose={onClose}
      contract={contract}
      onSave={onSave}
    />
  )
}

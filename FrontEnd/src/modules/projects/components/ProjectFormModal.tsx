import { useState, type FC } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/shared/components/ui/Modal'
import type {
  Project,
  ProjectCurrency,
  ProjectFormInput,
  ProjectStatus,
} from '@/shared/types/project.types'
import { listClients } from '@/modules/clients/api/clients.store'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import { listQuotes } from '@/modules/quotes/api/quotes.store'
import { PROJECT_STATUS_META, PROJECT_STATUS_ORDER } from '../projectStatusLabels'
import '@/shared/components/ui/ModalForm.css'

interface ProjectFormModalProps {
  isOpen: boolean
  onClose: () => void
  project?: Project | null
  onSave: (input: ProjectFormInput, projectId?: string) => Promise<void>
}

const ProjectFormModalInner: FC<Omit<ProjectFormModalProps, 'isOpen'>> = ({
  onClose,
  project,
  onSave,
}) => {
  const clients = listClients()
  const contracts = listContracts()
  const quotes = listQuotes()
  const firstClient = clients[0]

  const [name, setName] = useState(project?.name ?? '')
  const [clientId, setClientId] = useState(project?.clientId ?? firstClient?.id ?? '')
  const [clientName, setClientName] = useState(
    project?.clientName ?? firstClient?.clientName ?? ''
  )
  const [contractId, setContractId] = useState(project?.contractId ?? '')
  const [contractNumber, setContractNumber] = useState(project?.contractNumber ?? '')
  const [quoteId, setQuoteId] = useState(project?.quoteId ?? '')
  const [quoteNumber, setQuoteNumber] = useState(project?.quoteNumber ?? '')
  const [owner, setOwner] = useState(project?.owner ?? 'INNOV')
  const [stack, setStack] = useState(project?.stack ?? '')
  const [license, setLicense] = useState(project?.license ?? 'MIT')
  const [repoUrl, setRepoUrl] = useState(project?.repoUrl ?? '')
  const [docsUrl, setDocsUrl] = useState(project?.docsUrl ?? '')
  const [demoUrl, setDemoUrl] = useState(project?.demoUrl ?? '')
  const [status, setStatus] = useState<ProjectStatus>(project?.status ?? 'discovery')
  const [currency, setCurrency] = useState<ProjectCurrency>(project?.currency ?? 'USD')
  const [budget, setBudget] = useState<number>(project?.budget ?? 0)
  const [estimatedHours, setEstimatedHours] = useState<number>(project?.estimatedHours ?? 0)
  const [startDate, setStartDate] = useState(
    project?.startDate ?? new Date().toISOString().slice(0, 10)
  )
  const [targetDate, setTargetDate] = useState(project?.targetDate ?? '')
  const [progress, setProgress] = useState<number>(project?.progress ?? 0)
  const [scope, setScope] = useState(project?.scope ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [isSubmitting, setIsSubmitting] = useState(false)

  function handleClientSelect(selectedId: string) {
    setClientId(selectedId)
    const found = clients.find(c => c.id === selectedId)
    if (found) setClientName(found.clientName)
  }

  function handleContractSelect(selectedId: string) {
    setContractId(selectedId)
    const found = contracts.find(c => c.id === selectedId)
    setContractNumber(found?.contractNumber ?? '')
  }

  function handleQuoteSelect(selectedId: string) {
    setQuoteId(selectedId)
    const found = quotes.find(q => q.id === selectedId)
    setQuoteNumber(found?.quoteNumber ?? '')
  }

  async function handleSubmit() {
    if (!name.trim()) {
      toast.error('Ingresá un nombre para el proyecto.')
      return
    }
    setIsSubmitting(true)
    try {
      await onSave(
        {
          name,
          clientId,
          clientName,
          contractId: contractId || undefined,
          contractNumber: contractNumber || undefined,
          quoteId: quoteId || undefined,
          quoteNumber: quoteNumber || undefined,
          description,
          scope,
          stack,
          repoUrl,
          docsUrl,
          demoUrl,
          license,
          owner,
          status,
          budget,
          currency,
          estimatedHours,
          startDate,
          targetDate,
          progress,
        },
        project?.id
      )
      toast.success(project ? 'Proyecto actualizado.' : 'Proyecto creado.')
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar el proyecto.')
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
        {isSubmitting ? 'Guardando...' : 'Guardar Proyecto'}
      </button>
    </div>
  )

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={project ? `Editar ${project.code}` : 'Nuevo Proyecto de Software'}
      footer={footer}
      size="lg"
    >
      <div className="client-form-col">
        <div className="client-form-grid">
          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">
              Nombre del Proyecto <span className="text-danger">*</span>
            </label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: Plataforma de Gestión Open Source v1"
              value={name}
              onChange={e => setName(e.target.value)}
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
              <label className="client-form-label">Cliente (nombre provisorio o empresa)</label>
              <input
                type="text"
                className="client-form-input"
                placeholder="Ej: Cliente Inicial o Proyecto Interno"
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
              onChange={e => setStatus(e.target.value as ProjectStatus)}
            >
              {PROJECT_STATUS_ORDER.map(s => (
                <option key={s} value={s}>
                  {PROJECT_STATUS_META[s].label}
                </option>
              ))}
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Responsable</label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: Leandro / Equipo INNOV"
              value={owner}
              onChange={e => setOwner(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Stack / Tecnologías</label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: React, Node.js, PostgreSQL"
              value={stack}
              onChange={e => setStack(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Licencia</label>
            <select
              className="client-form-select"
              value={license}
              onChange={e => setLicense(e.target.value)}
            >
              <option value="MIT">MIT (Open Source)</option>
              <option value="GPL-3.0">GPL-3.0 (Copyleft)</option>
              <option value="AGPL-3.0">AGPL-3.0 (SaaS Libre)</option>
              <option value="Apache-2.0">Apache-2.0</option>
              <option value="A medida">A medida / Privada</option>
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Horas Estimadas</label>
            <input
              type="number"
              min={0}
              className="client-form-input"
              value={estimatedHours}
              onChange={e => setEstimatedHours(Number(e.target.value))}
            />
          </div>

          {contracts.length > 0 && (
            <div className="client-form-group">
              <label className="client-form-label">Contrato vinculado (opcional)</label>
              <select
                className="client-form-select"
                value={contractId}
                onChange={e => handleContractSelect(e.target.value)}
              >
                <option value="">Sin contrato vinculado</option>
                {contracts.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.contractNumber} — {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {quotes.length > 0 && (
            <div className="client-form-group">
              <label className="client-form-label">Presupuesto origen (opcional)</label>
              <select
                className="client-form-select"
                value={quoteId}
                onChange={e => handleQuoteSelect(e.target.value)}
              >
                <option value="">Sin presupuesto asociado</option>
                {quotes.map(q => (
                  <option key={q.id} value={q.id}>
                    {q.quoteNumber} — {q.description || q.clientName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Repositorio Git (GitHub / GitLab / Gitea)</label>
            <input
              type="url"
              className="client-form-input"
              placeholder="https://github.com/innov-company/..."
              value={repoUrl}
              onChange={e => setRepoUrl(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Documentación / Figma / Spec (opcional)</label>
            <input
              type="url"
              className="client-form-input"
              placeholder="https://..."
              value={docsUrl}
              onChange={e => setDocsUrl(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Demo / Entorno Web (opcional)</label>
            <input
              type="url"
              className="client-form-input"
              placeholder="https://..."
              value={demoUrl}
              onChange={e => setDemoUrl(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Moneda</label>
            <select
              className="client-form-select"
              value={currency}
              onChange={e => setCurrency(e.target.value as ProjectCurrency)}
            >
              <option value="USD">USD</option>
              <option value="ARS">ARS</option>
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Presupuesto ({currency})</label>
            <input
              type="number"
              min={0}
              className="client-form-input"
              value={budget}
              onChange={e => setBudget(Number(e.target.value))}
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
            <label className="client-form-label">Entrega Estimada</label>
            <input
              type="date"
              className="client-form-input"
              value={targetDate}
              onChange={e => setTargetDate(e.target.value)}
            />
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Avance ({progress}%)</label>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={progress}
              onChange={e => setProgress(Number(e.target.value))}
              style={{ accentColor: 'var(--color-accent)' }}
            />
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Alcance Formal</label>
            <textarea
              className="client-form-input client-form-input--textarea"
              placeholder="Módulos incluidos, exclusiones y criterios de aceptación..."
              value={scope}
              onChange={e => setScope(e.target.value)}
            />
          </div>

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Descripción Técnica y Notas</label>
            <textarea
              className="client-form-input client-form-input--textarea"
              placeholder="Notas operativas, accesos o arquitectura..."
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>
        </div>
      </div>
    </Modal>
  )
}

export const ProjectFormModal: FC<ProjectFormModalProps> = ({
  isOpen,
  onClose,
  project,
  onSave,
}) => {
  if (!isOpen) return null
  return (
    <ProjectFormModalInner
      key={project?.id ?? 'new'}
      onClose={onClose}
      project={project}
      onSave={onSave}
    />
  )
}

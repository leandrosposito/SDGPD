import { useState, type FC, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Circle, Clock, DollarSign, MessageSquare, Plus, Trash2 } from 'lucide-react'
import { SidePanel } from '@/shared/components/ui/SidePanel'
import { Badge } from '@/shared/components/ui/Badge'
import { useSessionStore } from '@/shared/state/useSessionStore'
import type { Project, ProjectCurrency, ProjectStatus } from '@/shared/types/project.types'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import { listTasks } from '@/modules/tasks/api/tasks.store'
import { TASK_STATUS_META } from '@/modules/tasks/taskLabels'
import { listAllCashTransactionsSnapshot } from '@/modules/cash/api/cash.service'
import { formatCashAmount, resolveTxCurrency } from '@/modules/cash/api/cashCalculations'
import { PROJECT_STATUS_META, PROJECT_STATUS_ORDER } from '../projectStatusLabels'

interface ProjectDetailPanelProps {
  project: Project | null
  isOpen: boolean
  onClose: () => void
  onEdit: (project: Project) => void
  onChangeStatus: (projectId: string, status: ProjectStatus) => void
  onAddMilestone: (projectId: string, title: string, dueDate?: string) => Promise<void>
  onToggleMilestone: (projectId: string, milestoneId: string) => Promise<void>
  onDeleteMilestone: (projectId: string, milestoneId: string) => Promise<void>
  onAddTimeEntry: (
    projectId: string,
    hours: number,
    person: string,
    description: string,
    date: string
  ) => Promise<void>
  onAddCostEntry: (
    projectId: string,
    concept: string,
    amount: number,
    currency: ProjectCurrency,
    date: string
  ) => Promise<void>
  onAddComment: (projectId: string, text: string, author: string) => Promise<void>
}

function formatBudget(amount: number, currency: Project['currency']): string {
  return `${currency} ${amount.toLocaleString('es-AR')}`
}

export const ProjectDetailPanel: FC<ProjectDetailPanelProps> = ({
  project,
  isOpen,
  onClose,
  onEdit,
  onChangeStatus,
  onAddMilestone,
  onToggleMilestone,
  onDeleteMilestone,
  onAddTimeEntry,
  onAddCostEntry,
  onAddComment,
}) => {
  const actorName = useSessionStore(s => s.session?.fullName ?? 'INNOV')

  const [milestoneTitle, setMilestoneTitle] = useState('')
  const [milestoneDue, setMilestoneDue] = useState('')
  const [isAdding, setIsAdding] = useState(false)

  const [hoursInput, setHoursInput] = useState('')
  const [hoursPerson, setHoursPerson] = useState('')
  const [hoursDesc, setHoursDesc] = useState('')

  const [costConcept, setCostConcept] = useState('')
  const [costAmount, setCostAmount] = useState('')
  const [costCurrency, setCostCurrency] = useState<ProjectCurrency>('USD')

  const [commentText, setCommentText] = useState('')

  if (!project) return null
  const meta = PROJECT_STATUS_META[project.status]
  const milestones = project.milestones ?? []
  const timeEntries = project.timeEntries ?? []
  const costs = project.costs ?? []
  const comments = project.comments ?? []
  const activityLog = project.activityLog ?? []

  const totalLoggedHours = timeEntries.reduce((acc, te) => acc + te.hours, 0)
  const costsByCurrency = costs.reduce<Record<'ARS' | 'USD', number>>(
    (acc, c) => {
      acc[c.currency] += c.amount
      return acc
    },
    { ARS: 0, USD: 0 }
  )
  const sameCurrencyCosts = costsByCurrency[project.currency]
  const estimatedMargin = project.budget - sameCurrencyCosts
  const otherCurrency = project.currency === 'USD' ? 'ARS' : 'USD'

  const linkedContracts = listContracts().filter(
    c => c.projectId === project.id || c.id === project.contractId
  )
  const linkedTasks = listTasks().filter(t => t.projectId === project.id)
  const linkedPayments = listAllCashTransactionsSnapshot().filter(
    t => t.status !== 'voided' && t.projectId === project.id && t.type === 'income'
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

  async function handleAddMilestone(e: FormEvent) {
    e.preventDefault()
    if (!project || !milestoneTitle.trim()) return
    setIsAdding(true)
    try {
      await onAddMilestone(project.id, milestoneTitle, milestoneDue || undefined)
      setMilestoneTitle('')
      setMilestoneDue('')
    } finally {
      setIsAdding(false)
    }
  }

  async function handleAddTime(e: FormEvent) {
    e.preventDefault()
    if (!project) return
    const hrs = Number(hoursInput)
    if (!(hrs > 0)) return
    await onAddTimeEntry(
      project.id,
      hrs,
      hoursPerson.trim() || actorName,
      hoursDesc.trim() || 'Desarrollo',
      new Date().toISOString().slice(0, 10)
    )
    setHoursInput('')
    setHoursDesc('')
  }

  async function handleAddCost(e: FormEvent) {
    e.preventDefault()
    if (!project) return
    const amt = Number(costAmount)
    if (!(amt > 0)) return
    await onAddCostEntry(
      project.id,
      costConcept.trim() || 'Costo operativo',
      amt,
      costCurrency,
      new Date().toISOString().slice(0, 10)
    )
    setCostConcept('')
    setCostAmount('')
  }

  async function handleAddComment(e: FormEvent) {
    e.preventDefault()
    if (!project || !commentText.trim()) return
    await onAddComment(project.id, commentText, actorName)
    setCommentText('')
  }

  return (
    <SidePanel
      isOpen={isOpen}
      onClose={onClose}
      title={project.name}
      subtitle={`${project.code} · ${project.clientName}${project.owner ? ` · Resp: ${project.owner}` : ''}`}
      headerActions={
        <button type="button" className="innov-row-btn" onClick={() => onEdit(project)}>
          Editar
        </button>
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
            aria-label="Cambiar estado del proyecto"
            value={project.status}
            onChange={e => onChangeStatus(project.id, e.target.value as ProjectStatus)}
          >
            {PROJECT_STATUS_ORDER.map(s => (
              <option key={s} value={s}>
                {PROJECT_STATUS_META[s].label}
              </option>
            ))}
          </select>
        </div>

        <div className="innov-detail-grid">
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Cliente</span>
            <span className="innov-detail-card__value">{project.clientName}</span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Presupuesto / Cobrado</span>
            <span className="innov-detail-card__value">
              {formatBudget(project.budget, project.currency)} · Cobrado {collectedDisplay}
            </span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Horas (Reales / Est.)</span>
            <span className="innov-detail-card__value">
              {totalLoggedHours}h / {project.estimatedHours ?? 0}h
            </span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Rentabilidad ({project.currency})</span>
            <span
              className="innov-detail-card__value"
              style={{
                color: estimatedMargin >= 0 ? 'var(--color-success)' : 'var(--color-danger)',
              }}
            >
              {formatBudget(estimatedMargin, project.currency)}
              {costsByCurrency[otherCurrency] > 0
                ? ` (+ ${formatBudget(costsByCurrency[otherCurrency], otherCurrency)} en costos)`
                : ''}
            </span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Stack / Licencia</span>
            <span className="innov-detail-card__value">
              {project.stack || 'Sin especificar'} · {project.license}
            </span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Inicio / Entrega Est.</span>
            <span className="innov-detail-card__value">
              {project.startDate || '-'} → {project.targetDate || '-'}
            </span>
          </div>
        </div>

        <div className="innov-detail-card">
          <span className="innov-detail-card__label">Avance general</span>
          <div className="innov-progress" style={{ marginTop: '0.25rem' }}>
            <div className="innov-progress__track">
              <div className="innov-progress__fill" style={{ width: `${project.progress}%` }} />
            </div>
            <span className="innov-progress__label">{project.progress}%</span>
          </div>
        </div>

        {/* Hitos / Entregables */}
        <div className="innov-detail-card" style={{ gap: 'var(--space-3)' }}>
          <span className="innov-detail-card__label">
            Hitos / Entregables ({milestones.filter(m => m.completed).length}/{milestones.length})
          </span>

          <form
            onSubmit={e => void handleAddMilestone(e)}
            style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}
          >
            <input
              type="text"
              className="client-form-input"
              style={{ flex: 1, minWidth: '10rem', height: '2.25rem', fontSize: '0.8125rem' }}
              placeholder="Ej: MVP Login + API usuarios"
              value={milestoneTitle}
              onChange={e => setMilestoneTitle(e.target.value)}
            />
            <input
              type="date"
              className="client-form-input"
              style={{ width: '9rem', height: '2.25rem', fontSize: '0.75rem' }}
              value={milestoneDue}
              onChange={e => setMilestoneDue(e.target.value)}
            />
            <button
              type="submit"
              className="client-modal-btn client-modal-btn--primary"
              style={{ height: '2.25rem', padding: '0 0.75rem' }}
              disabled={isAdding || !milestoneTitle.trim()}
            >
              <Plus size={14} aria-hidden="true" />
              Sumar
            </button>
          </form>

          {milestones.length === 0 ? (
            <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              Agregá entregables para seguir el avance real sin Trello ni planillas.
            </span>
          ) : (
            <ul
              style={{
                listStyle: 'none',
                padding: 0,
                margin: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              {milestones.map(m => (
                <li
                  key={m.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 'var(--space-2)',
                    padding: '0.4rem 0.5rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--color-bg-surface)',
                    border: '0.0625rem solid var(--color-border)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => void onToggleMilestone(project.id, m.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      background: 'none',
                      border: 'none',
                      color: m.completed
                        ? 'var(--color-text-tertiary)'
                        : 'var(--color-text-primary)',
                      textDecoration: m.completed ? 'line-through' : 'none',
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontSize: 'var(--font-size-sm)',
                      flex: 1,
                    }}
                  >
                    {m.completed ? (
                      <CheckCircle2 size={16} color="var(--color-success)" aria-hidden="true" />
                    ) : (
                      <Circle size={16} color="var(--color-text-tertiary)" aria-hidden="true" />
                    )}
                    <span>{m.title}</span>
                    {m.dueDate && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          color: 'var(--color-text-tertiary)',
                          marginLeft: 'auto',
                        }}
                      >
                        {m.dueDate}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Eliminar hito"
                    onClick={() => void onDeleteMilestone(project.id, m.id)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--color-text-tertiary)',
                      cursor: 'pointer',
                      padding: '0.2rem',
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Tareas vinculadas */}
        <div className="innov-detail-card" style={{ gap: 'var(--space-2)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="innov-detail-card__label">Tareas del Proyecto ({linkedTasks.length})</span>
            <Link to="/tareas" style={{ fontSize: '0.75rem', color: 'var(--color-accent-light)' }}>
              Gestionar en Tareas →
            </Link>
          </div>
          {linkedTasks.length === 0 ? (
            <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              Sin tareas transversales asociadas a este proyecto.
            </span>
          ) : (
            linkedTasks.map(t => (
              <div
                key={t.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 'var(--font-size-xs)',
                }}
              >
                <span>
                  {t.code} · {t.title}
                </span>
                <Badge
                  label={TASK_STATUS_META[t.status].label}
                  variant={TASK_STATUS_META[t.status].variant}
                />
              </div>
            ))
          )}
        </div>

        {/* Registro de Horas */}
        <div className="innov-detail-card" style={{ gap: 'var(--space-2)' }}>
          <span className="innov-detail-card__label">
            <Clock size={12} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
            Horas Trabajadas ({totalLoggedHours}h registradas)
          </span>
          <form
            onSubmit={e => void handleAddTime(e)}
            style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}
          >
            <input
              type="number"
              min={0.5}
              step={0.5}
              className="client-form-input"
              style={{ width: '5rem', height: '2rem' }}
              placeholder="Hs"
              value={hoursInput}
              onChange={e => setHoursInput(e.target.value)}
            />
            <input
              type="text"
              className="client-form-input"
              style={{ width: '8rem', height: '2rem' }}
              placeholder={actorName}
              value={hoursPerson}
              onChange={e => setHoursPerson(e.target.value)}
            />
            <input
              type="text"
              className="client-form-input"
              style={{ flex: 1, minWidth: '8rem', height: '2rem' }}
              placeholder="Actividad realizada..."
              value={hoursDesc}
              onChange={e => setHoursDesc(e.target.value)}
            />
            <button
              type="submit"
              className="client-modal-btn client-modal-btn--primary"
              style={{ height: '2rem', padding: '0 0.75rem' }}
            >
              Cargar hs
            </button>
          </form>
          {timeEntries.slice(0, 6).map(te => (
            <div key={te.id} style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
              <strong>{te.hours}h</strong> · {te.person} · {te.date} — {te.description}
            </div>
          ))}
        </div>

        {/* Costos Asociados */}
        <div className="innov-detail-card" style={{ gap: 'var(--space-2)' }}>
          <span className="innov-detail-card__label">
            <DollarSign size={12} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
            Costos Asociados ({costs.length})
          </span>
          <form
            onSubmit={e => void handleAddCost(e)}
            style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}
          >
            <input
              type="text"
              className="client-form-input"
              style={{ flex: 1, minWidth: '8rem', height: '2rem' }}
              placeholder="Concepto (ej: VPS, dominio, horas dev)"
              value={costConcept}
              onChange={e => setCostConcept(e.target.value)}
            />
            <select
              className="client-form-select"
              style={{ width: '5rem', height: '2rem' }}
              value={costCurrency}
              onChange={e => setCostCurrency(e.target.value as ProjectCurrency)}
            >
              <option value="USD">USD</option>
              <option value="ARS">ARS</option>
            </select>
            <input
              type="number"
              min={0}
              className="client-form-input"
              style={{ width: '6.5rem', height: '2rem' }}
              placeholder="Monto"
              value={costAmount}
              onChange={e => setCostAmount(e.target.value)}
            />
            <button
              type="submit"
              className="client-modal-btn client-modal-btn--primary"
              style={{ height: '2rem', padding: '0 0.75rem' }}
            >
              Sumar costo
            </button>
          </form>
          {costs.slice(0, 6).map(c => (
            <div key={c.id} style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
              <strong>{formatBudget(c.amount, c.currency)}</strong> · {c.concept} · {c.date}
            </div>
          ))}
        </div>

        {(project.repoUrl || project.docsUrl || project.demoUrl) && (
          <div className="innov-detail-card" style={{ gap: '0.5rem' }}>
            <span className="innov-detail-card__label">Enlaces del Proyecto</span>
            {project.repoUrl && (
              <a
                href={project.repoUrl}
                target="_blank"
                rel="noreferrer"
                className="innov-detail-card__value innov-detail-link"
              >
                Repositorio: {project.repoUrl}
              </a>
            )}
            {project.docsUrl && (
              <a
                href={project.docsUrl}
                target="_blank"
                rel="noreferrer"
                className="innov-detail-card__value innov-detail-link"
              >
                Documentación / Figma: {project.docsUrl}
              </a>
            )}
            {project.demoUrl && (
              <a
                href={project.demoUrl}
                target="_blank"
                rel="noreferrer"
                className="innov-detail-card__value innov-detail-link"
              >
                Demo / Web: {project.demoUrl}
              </a>
            )}
          </div>
        )}

        {linkedContracts.length > 0 && (
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Contratos vinculados</span>
            {linkedContracts.map(c => (
              <span key={c.id} className="innov-detail-card__value">
                {c.contractNumber} — {c.title} ({c.currency} {c.amount.toLocaleString('es-AR')})
              </span>
            ))}
          </div>
        )}

        {(project.scope || project.description) && (
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Alcance y Notas</span>
            {project.scope && (
              <span className="innov-detail-card__value" style={{ marginBottom: '0.35rem' }}>
                {project.scope}
              </span>
            )}
            {project.description && (
              <span className="innov-detail-card__value">{project.description}</span>
            )}
          </div>
        )}

        {/* Comentarios */}
        <div className="innov-detail-card" style={{ gap: 'var(--space-2)' }}>
          <span className="innov-detail-card__label">
            <MessageSquare size={12} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
            Comentarios ({comments.length})
          </span>
          <form onSubmit={e => void handleAddComment(e)} style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <input
              type="text"
              className="client-form-input"
              style={{ flex: 1, height: '2rem' }}
              placeholder="Agregar comentario interno..."
              value={commentText}
              onChange={e => setCommentText(e.target.value)}
            />
            <button
              type="submit"
              className="client-modal-btn client-modal-btn--primary"
              style={{ height: '2rem', padding: '0 0.75rem' }}
            >
              Enviar
            </button>
          </form>
          {comments.slice(0, 6).map(cm => (
            <div key={cm.id} style={{ fontSize: 'var(--font-size-xs)' }}>
              <strong>{cm.author}</strong> · {new Date(cm.createdAt).toLocaleString('es-AR')}: {cm.text}
            </div>
          ))}
        </div>

        {activityLog.length > 0 && (
          <div className="innov-detail-card" style={{ gap: 'var(--space-1)' }}>
            <span className="innov-detail-card__label">Historial de Actividad</span>
            {activityLog.slice(0, 6).map(act => (
              <div key={act.id} style={{ fontSize: '0.72rem', color: 'var(--color-text-tertiary)' }}>
                {new Date(act.at).toLocaleString('es-AR')} · {act.actor}: {act.action}
              </div>
            ))}
          </div>
        )}
      </div>
    </SidePanel>
  )
}

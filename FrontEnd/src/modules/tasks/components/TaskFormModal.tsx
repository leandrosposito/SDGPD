import { useState, type FC } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/shared/components/ui/Modal'
import { useSessionStore } from '@/shared/state/useSessionStore'
import type {
  TaskCategory,
  TaskFormInput,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '@/shared/types/task.types'
import { listClients } from '@/modules/clients/api/clients.store'
import { listOpportunities } from '@/modules/opportunities/api/opportunities.store'
import { listProjects } from '@/modules/projects/api/projects.store'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import {
  TASK_CATEGORY_LABEL,
  TASK_CATEGORY_ORDER,
  TASK_PRIORITY_META,
  TASK_PRIORITY_ORDER,
  TASK_STATUS_META,
  TASK_STATUS_ORDER,
} from '../taskLabels'
import '@/shared/components/ui/ModalForm.css'

interface TaskFormModalProps {
  isOpen: boolean
  onClose: () => void
  task?: TaskItem | null
  onSave: (input: TaskFormInput, taskId?: string) => Promise<void>
}

const TaskFormModalInner: FC<Omit<TaskFormModalProps, 'isOpen'>> = ({
  onClose,
  task,
  onSave,
}) => {
  const actorName = useSessionStore(s => s.session?.fullName ?? 'Usuario de Demostracion')
  const clients = listClients()
  const opportunities = listOpportunities()
  const projects = listProjects()
  const contracts = listContracts()

  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [category, setCategory] = useState<TaskCategory>(task?.category ?? 'commercial')
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'medium')
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo')
  const [dueDate, setDueDate] = useState(task?.dueDate ?? new Date().toISOString().slice(0, 10))
  const [assignee, setAssignee] = useState(task?.assignee ?? actorName)
  const [isMyDay, setIsMyDay] = useState(task?.isMyDay ?? true)
  const [clientId, setClientId] = useState(task?.clientId ?? '')
  const [clientName, setClientName] = useState(task?.clientName ?? '')
  const [opportunityId, setOpportunityId] = useState(task?.opportunityId ?? '')
  const [projectId, setProjectId] = useState(task?.projectId ?? '')
  const [contractId, setContractId] = useState(task?.contractId ?? '')
  const [isSubmitting, setIsSubmitting] = useState(false)

  function handleClientSelect(id: string) {
    setClientId(id)
    const found = clients.find(c => c.id === id)
    setClientName(found?.clientName ?? '')
  }

  async function handleSubmit() {
    if (!title.trim()) {
      toast.error('Ingresá un título para la tarea.')
      return
    }
    setIsSubmitting(true)
    try {
      await onSave(
        {
          title,
          description,
          category,
          priority,
          status,
          dueDate,
          assignee,
          isMyDay,
          clientId: clientId || undefined,
          clientName: clientName || undefined,
          opportunityId: opportunityId || undefined,
          projectId: projectId || undefined,
          contractId: contractId || undefined,
        },
        task?.id
      )
      toast.success(task ? 'Tarea actualizada.' : 'Tarea creada.')
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar la tarea.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={task ? `Editar ${task.code}` : 'Nueva Tarea / Actividad'}
      size="lg"
      footer={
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
            {isSubmitting ? 'Guardando...' : 'Guardar Tarea'}
          </button>
        </div>
      }
    >
      <div className="client-form-col">
        <div className="client-form-grid">
          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">
              Título <span className="text-danger">*</span>
            </label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: Enviar presupuesto revisado / Deploy staging"
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Categoría</label>
            <select
              className="client-form-select"
              value={category}
              onChange={e => setCategory(e.target.value as TaskCategory)}
            >
              {TASK_CATEGORY_ORDER.map(cat => (
                <option key={cat} value={cat}>
                  {TASK_CATEGORY_LABEL[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Prioridad</label>
            <select
              className="client-form-select"
              value={priority}
              onChange={e => setPriority(e.target.value as TaskPriority)}
            >
              {TASK_PRIORITY_ORDER.map(p => (
                <option key={p} value={p}>
                  {TASK_PRIORITY_META[p].label}
                </option>
              ))}
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Estado</label>
            <select
              className="client-form-select"
              value={status}
              onChange={e => setStatus(e.target.value as TaskStatus)}
            >
              {TASK_STATUS_ORDER.map(s => (
                <option key={s} value={s}>
                  {TASK_STATUS_META[s].label}
                </option>
              ))}
            </select>
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Fecha Límite / Recordatorio</label>
            <input
              type="date"
              className="client-form-input"
              value={dueDate}
              onChange={e => setDueDate(e.target.value)}
            />
          </div>

          <div className="client-form-group">
            <label className="client-form-label">Responsable</label>
            <input
              type="text"
              className="client-form-input"
              value={assignee}
              onChange={e => setAssignee(e.target.value)}
            />
          </div>

          <div className="client-form-group" style={{ justifyContent: 'flex-end' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem' }}>
              <input
                type="checkbox"
                checked={isMyDay}
                onChange={e => setIsMyDay(e.target.checked)}
              />
              Incluir en "Mi Día"
            </label>
          </div>

          {clients.length > 0 && (
            <div className="client-form-group">
              <label className="client-form-label">Cliente vinculado (opcional)</label>
              <select
                className="client-form-select"
                value={clientId}
                onChange={e => handleClientSelect(e.target.value)}
              >
                <option value="">-- Ninguno --</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.clientName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {projects.length > 0 && (
            <div className="client-form-group">
              <label className="client-form-label">Proyecto vinculado (opcional)</label>
              <select
                className="client-form-select"
                value={projectId}
                onChange={e => setProjectId(e.target.value)}
              >
                <option value="">-- Ninguno --</option>
                {projects.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {opportunities.length > 0 && (
            <div className="client-form-group">
              <label className="client-form-label">Oportunidad (opcional)</label>
              <select
                className="client-form-select"
                value={opportunityId}
                onChange={e => setOpportunityId(e.target.value)}
              >
                <option value="">-- Ninguna --</option>
                {opportunities.map(o => (
                  <option key={o.id} value={o.id}>
                    {o.code} — {o.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {contracts.length > 0 && (
            <div className="client-form-group">
              <label className="client-form-label">Contrato (opcional)</label>
              <select
                className="client-form-select"
                value={contractId}
                onChange={e => setContractId(e.target.value)}
              >
                <option value="">-- Ninguno --</option>
                {contracts.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.contractNumber} — {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Detalle / Instrucciones</label>
            <textarea
              className="client-form-input client-form-input--textarea"
              placeholder="Notas o checklist adicional..."
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>
        </div>
      </div>
    </Modal>
  )
}

export const TaskFormModal: FC<TaskFormModalProps> = ({ isOpen, onClose, task, onSave }) => {
  if (!isOpen) return null
  return <TaskFormModalInner key={task?.id ?? 'new'} onClose={onClose} task={task} onSave={onSave} />
}

import { useState, type FC, type FormEvent } from 'react'
import { CheckCircle2, Circle, MessageSquare, Plus, Sun, Trash2 } from 'lucide-react'
import { SidePanel } from '@/shared/components/ui/SidePanel'
import { Badge } from '@/shared/components/ui/Badge'
import { useSessionStore } from '@/shared/state/useSessionStore'
import type { TaskItem, TaskStatus } from '@/shared/types/task.types'
import { TASK_CATEGORY_LABEL, TASK_PRIORITY_META, TASK_STATUS_META, TASK_STATUS_ORDER } from '../taskLabels'

interface TaskDetailPanelProps {
  task: TaskItem | null
  isOpen: boolean
  onClose: () => void
  onEdit: (task: TaskItem) => void
  onChangeStatus: (taskId: string, status: TaskStatus) => void
  onToggleMyDay: (taskId: string, nextVal: boolean) => void
  onAddSubtask: (taskId: string, title: string) => Promise<void>
  onToggleSubtask: (taskId: string, subtaskId: string) => Promise<void>
  onAddComment: (taskId: string, text: string, author: string) => Promise<void>
  onDelete: (taskId: string) => Promise<void>
}

export const TaskDetailPanel: FC<TaskDetailPanelProps> = ({
  task,
  isOpen,
  onClose,
  onEdit,
  onChangeStatus,
  onToggleMyDay,
  onAddSubtask,
  onToggleSubtask,
  onAddComment,
  onDelete,
}) => {
  const actorName = useSessionStore(s => s.session?.fullName ?? 'INNOV')
  const [subtaskTitle, setSubtaskTitle] = useState('')
  const [commentText, setCommentText] = useState('')

  if (!task) return null
  const statusMeta = TASK_STATUS_META[task.status]
  const prioMeta = TASK_PRIORITY_META[task.priority]

  async function handleSubtaskSubmit(e: FormEvent) {
    e.preventDefault()
    if (!task || !subtaskTitle.trim()) return
    await onAddSubtask(task.id, subtaskTitle)
    setSubtaskTitle('')
  }

  async function handleCommentSubmit(e: FormEvent) {
    e.preventDefault()
    if (!task || !commentText.trim()) return
    await onAddComment(task.id, commentText, actorName)
    setCommentText('')
  }

  return (
    <SidePanel
      isOpen={isOpen}
      onClose={onClose}
      title={task.title}
      subtitle={`${task.code} · ${TASK_CATEGORY_LABEL[task.category]} · ${task.assignee}`}
      headerActions={
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <button
            type="button"
            className="innov-row-btn"
            onClick={() => onToggleMyDay(task.id, !task.isMyDay)}
            title="Alternar Mi Día"
          >
            <Sun size={13} style={{ marginRight: '0.2rem', verticalAlign: 'middle' }} />
            {task.isMyDay ? 'En Mi Día' : 'Sumar a Mi Día'}
          </button>
          <button type="button" className="innov-row-btn" onClick={() => onEdit(task)}>
            Editar
          </button>
          <button
            type="button"
            className="innov-row-btn"
            aria-label="Eliminar tarea"
            onClick={() => void onDelete(task.id)}
          >
            <Trash2 size={13} />
          </button>
        </div>
      }
    >
      <div className="innov-detail-section">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)' }}>
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <Badge label={statusMeta.label} variant={statusMeta.variant} />
            <Badge label={prioMeta.label} variant={prioMeta.variant} />
          </div>
          <select
            className="innov-filters-bar__select"
            value={task.status}
            onChange={e => onChangeStatus(task.id, e.target.value as TaskStatus)}
          >
            {TASK_STATUS_ORDER.map(s => (
              <option key={s} value={s}>
                {TASK_STATUS_META[s].label}
              </option>
            ))}
          </select>
        </div>

        <div className="innov-detail-grid">
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Fecha Límite</span>
            <span className="innov-detail-card__value">{task.dueDate || 'Sin fecha'}</span>
          </div>
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Cliente / Vínculo</span>
            <span className="innov-detail-card__value">{task.clientName || 'Tarea general'}</span>
          </div>
        </div>

        {task.description && (
          <div className="innov-detail-card">
            <span className="innov-detail-card__label">Descripción</span>
            <span className="innov-detail-card__value">{task.description}</span>
          </div>
        )}

        <div className="innov-detail-card" style={{ gap: 'var(--space-2)' }}>
          <span className="innov-detail-card__label">
            Subtareas ({task.subtasks.filter(s => s.done).length}/{task.subtasks.length})
          </span>
          <form onSubmit={e => void handleSubtaskSubmit(e)} style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <input
              type="text"
              className="client-form-input"
              style={{ flex: 1, height: '2rem' }}
              placeholder="Agregar paso o subtarea..."
              value={subtaskTitle}
              onChange={e => setSubtaskTitle(e.target.value)}
            />
            <button
              type="submit"
              className="client-modal-btn client-modal-btn--primary"
              style={{ height: '2rem', padding: '0 0.75rem' }}
            >
              <Plus size={14} /> Sumar
            </button>
          </form>
          {task.subtasks.map(sub => (
            <button
              key={sub.id}
              type="button"
              onClick={() => void onToggleSubtask(task.id, sub.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                background: 'var(--color-bg-surface)',
                border: '0.0625rem solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                padding: '0.4rem 0.6rem',
                cursor: 'pointer',
                color: sub.done ? 'var(--color-text-tertiary)' : 'var(--color-text-primary)',
                textDecoration: sub.done ? 'line-through' : 'none',
                textAlign: 'left',
                fontSize: 'var(--font-size-xs)',
              }}
            >
              {sub.done ? (
                <CheckCircle2 size={15} color="var(--color-success)" />
              ) : (
                <Circle size={15} color="var(--color-text-tertiary)" />
              )}
              <span>{sub.title}</span>
            </button>
          ))}
        </div>

        <div className="innov-detail-card" style={{ gap: 'var(--space-2)' }}>
          <span className="innov-detail-card__label">
            <MessageSquare size={12} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
            Comentarios ({task.comments.length})
          </span>
          <form onSubmit={e => void handleCommentSubmit(e)} style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <input
              type="text"
              className="client-form-input"
              style={{ flex: 1, height: '2rem' }}
              placeholder="Escribir actualización..."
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
          {task.comments.map(c => (
            <div key={c.id} style={{ fontSize: 'var(--font-size-xs)' }}>
              <strong>{c.author}</strong> · {new Date(c.createdAt).toLocaleString('es-AR')}: {c.text}
            </div>
          ))}
        </div>
      </div>
    </SidePanel>
  )
}

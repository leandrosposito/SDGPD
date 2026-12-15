import type { BadgeVariant } from '@/shared/components/ui/Badge'
import type { TaskCategory, TaskPriority, TaskStatus } from '@/shared/types/task.types'

export const TASK_STATUS_META: Record<TaskStatus, { label: string; variant: BadgeVariant }> = {
  todo: { label: 'Pendiente', variant: 'neutral' },
  in_progress: { label: 'En curso', variant: 'accent' },
  blocked: { label: 'Bloqueada', variant: 'danger' },
  done: { label: 'Completada', variant: 'success' },
}

export const TASK_STATUS_ORDER: readonly TaskStatus[] = ['todo', 'in_progress', 'blocked', 'done']

export const TASK_PRIORITY_META: Record<TaskPriority, { label: string; variant: BadgeVariant }> = {
  low: { label: 'Baja', variant: 'neutral' },
  medium: { label: 'Media', variant: 'info' },
  high: { label: 'Alta', variant: 'warning' },
  urgent: { label: 'Urgente', variant: 'danger' },
}

export const TASK_PRIORITY_ORDER: readonly TaskPriority[] = ['low', 'medium', 'high', 'urgent']

export const TASK_CATEGORY_LABEL: Record<TaskCategory, string> = {
  internal: 'Interna',
  commercial: 'Comercial',
  project: 'Proyecto',
  follow_up: 'Seguimiento',
}

export const TASK_CATEGORY_ORDER: readonly TaskCategory[] = [
  'commercial',
  'follow_up',
  'project',
  'internal',
]

export function isTaskStatus(value: unknown): value is TaskStatus {
  return TASK_STATUS_ORDER.some(s => s === value)
}

export function isTaskCategory(value: unknown): value is TaskCategory {
  return TASK_CATEGORY_ORDER.some(c => c === value)
}

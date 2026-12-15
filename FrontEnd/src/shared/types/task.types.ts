// ============================================================
// SHARED TYPE DEFINITIONS — Tasks & Activities (INNOV)
// ============================================================

export type TaskCategory = 'internal' | 'commercial' | 'project' | 'follow_up'
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'
export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done'

export interface TaskSubtask {
  id: string
  title: string
  done: boolean
}

export interface TaskComment {
  id: string
  author: string
  createdAt: string
  text: string
}

export interface TaskItem {
  id: string
  code: string
  title: string
  description: string
  category: TaskCategory
  priority: TaskPriority
  status: TaskStatus
  dueDate: string
  assignee: string
  isMyDay: boolean
  clientId?: string
  clientName?: string
  opportunityId?: string
  projectId?: string
  contractId?: string
  subtasks: TaskSubtask[]
  comments: TaskComment[]
  createdAt: string
  updatedAt: string
}

export interface TaskFormInput {
  title: string
  description: string
  category: TaskCategory
  priority: TaskPriority
  status: TaskStatus
  dueDate: string
  assignee: string
  isMyDay: boolean
  clientId?: string
  clientName?: string
  opportunityId?: string
  projectId?: string
  contractId?: string
}

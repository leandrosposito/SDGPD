// ============================================================
// SHARED TYPE DEFINITIONS — Software Projects domain (INNOV)
// ============================================================

export type ProjectStatus =
  | 'discovery'
  | 'planning'
  | 'in_progress'
  | 'qa_review'
  | 'waiting_client'
  | 'delivered'
  | 'paused'
  | 'cancelled'

export type ProjectCurrency = 'ARS' | 'USD'

export interface ProjectMilestone {
  id: string
  title: string
  dueDate?: string
  completed: boolean
}

export interface ProjectTimeEntry {
  id: string
  date: string
  person: string
  hours: number
  description: string
}

export interface ProjectCostEntry {
  id: string
  date: string
  concept: string
  amount: number
  currency: ProjectCurrency
}

export interface ProjectComment {
  id: string
  author: string
  createdAt: string
  text: string
}

export interface ProjectActivityEntry {
  id: string
  at: string
  actor: string
  action: string
}

export interface Project {
  id: string
  code: string
  name: string
  clientId: string
  clientName: string
  contractId?: string
  contractNumber?: string
  quoteId?: string
  quoteNumber?: string
  description: string
  scope?: string
  stack: string
  repoUrl: string
  docsUrl?: string
  demoUrl?: string
  license: string
  owner?: string
  status: ProjectStatus
  budget: number
  currency: ProjectCurrency
  estimatedHours?: number
  startDate: string
  targetDate: string
  progress: number
  milestones?: ProjectMilestone[]
  timeEntries?: ProjectTimeEntry[]
  costs?: ProjectCostEntry[]
  comments?: ProjectComment[]
  activityLog?: ProjectActivityEntry[]
  createdAt: string
}

export interface ProjectFormInput {
  name: string
  clientId: string
  clientName: string
  contractId?: string
  contractNumber?: string
  quoteId?: string
  quoteNumber?: string
  description: string
  scope?: string
  stack: string
  repoUrl: string
  docsUrl?: string
  demoUrl?: string
  license: string
  owner?: string
  status: ProjectStatus
  budget: number
  currency: ProjectCurrency
  estimatedHours?: number
  startDate: string
  targetDate: string
  progress: number
}

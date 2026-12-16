import type { TaskItem } from '@/shared/types/task.types'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'
import { INNOV_DEMO_TASKS } from '@/data/mock/innovDemo.data'

const STORAGE_KEY = 'tasks'

let tasksStore: TaskItem[] = readPersisted<TaskItem[]>(
  STORAGE_KEY,
  structuredClone(INNOV_DEMO_TASKS)
)

export function listTasks(): TaskItem[] {
  return tasksStore
}

export function findTask(id: string): TaskItem | undefined {
  return tasksStore.find(t => t.id === id)
}

export function addTask(item: TaskItem): void {
  tasksStore = [item, ...tasksStore]
  writePersisted(STORAGE_KEY, tasksStore)
}

export function replaceTask(id: string, updated: TaskItem): void {
  tasksStore = tasksStore.map(t => (t.id === id ? updated : t))
  writePersisted(STORAGE_KEY, tasksStore)
}

export function removeTask(id: string): void {
  tasksStore = tasksStore.filter(t => t.id !== id)
  writePersisted(STORAGE_KEY, tasksStore)
}

export function replaceAllTasks(items: TaskItem[]): void {
  tasksStore = structuredClone(items)
  writePersisted(STORAGE_KEY, tasksStore)
}

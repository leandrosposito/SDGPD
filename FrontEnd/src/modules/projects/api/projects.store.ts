import type { Project } from '@/shared/types/project.types'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'
import { INNOV_DEMO_PROJECTS } from '@/data/mock/innovDemo.data'

// ============================================================
// projects.store — Fuente de verdad de proyectos (Dia 1 INNOV).
// Arranca vacio ([]) y persiste en localStorage.
// ============================================================

const STORAGE_KEY = 'projects'

let projectsStore: Project[] = readPersisted<Project[]>(
  STORAGE_KEY,
  structuredClone(INNOV_DEMO_PROJECTS)
)

export function listProjects(): Project[] {
  return projectsStore
}

export function findProject(id: string): Project | undefined {
  return projectsStore.find(p => p.id === id)
}

export function addProject(project: Project): void {
  projectsStore = [project, ...projectsStore]
  writePersisted(STORAGE_KEY, projectsStore)
}

export function replaceProject(id: string, updated: Project): void {
  projectsStore = projectsStore.map(p => (p.id === id ? updated : p))
  writePersisted(STORAGE_KEY, projectsStore)
}

export function replaceAllProjects(items: Project[]): void {
  projectsStore = structuredClone(items)
  writePersisted(STORAGE_KEY, projectsStore)
}

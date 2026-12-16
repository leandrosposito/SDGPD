// ============================================================
// localPersistence — Persistencia liviana en localStorage para el
// modo frontend standalone (Dia 1 sin backend conectado).
// Seguro en entornos sin DOM/window (ej. scripts Node).
// ============================================================

const STORAGE_PREFIX = 'innov_sdgpd_v1_'

export function readPersisted<T>(key: string, fallback: T): T {
  if (import.meta.env.MODE === 'demo') {
    return fallback
  }
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return fallback
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function writePersisted<T>(key: string, value: T): void {
  if (import.meta.env.MODE === 'demo') {
    return
  }
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value))
  } catch {
    // Ignorar errores de cuota o modo privado
  }
}

// ============================================================
// logError — Punto único de registro de errores del frontend.
// Hoy hace console.error con formato estructurado; si se agrega
// telemetría real (Sentry, un endpoint propio, etc.), cambia solo
// esta implementación, no cada call-site que hoy llama a logError.
// ============================================================

export function logError(error: unknown, context?: Record<string, unknown>): void {
  const message = error instanceof Error ? error.message : String(error)
  const stack = error instanceof Error ? error.stack : undefined

  console.error('[SDPI]', {
    message,
    stack,
    context,
    timestamp: new Date().toISOString(),
  })
}

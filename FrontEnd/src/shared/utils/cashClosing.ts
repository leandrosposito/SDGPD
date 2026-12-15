// ============================================================
// cashClosing — RF-TES-004 (Arqueo y Cierre de Caja): la cuenta del cierre. Sin dependencias, para
// ejercitarla con un smoke script (scripts/smoke/cash-closing.smoke.mjs).
//
// El operador cuenta el efectivo SIN ver el saldo del sistema (conteo ciego); despues se compara. Si
// hay diferencia, el cierre genera automaticamente un ajuste: un INGRESO por el sobrante o un EGRESO
// por el faltante, de esa diferencia exacta (criterio de aceptacion de RF-TES-004).
// Los importes de Caja siguen siendo `number` en pesos (PENDIENTES #21): se compara en centavos
// enteros para que 0.1 + 0.2 no invente una diferencia de 0.00000000000000004.
// ============================================================

export type CashClosingKind = 'balanced' | 'surplus' | 'shortage'

export interface CashClosingDifference {
  // contado - sistema, en pesos, redondeado al centavo. Positivo = sobrante, negativo = faltante.
  difference: number
  kind: CashClosingKind
}

function toCents(value: number): number {
  return Math.round(value * 100)
}

export function computeCashClosingDifference(
  systemBalance: number,
  countedAmount: number
): CashClosingDifference {
  const cents = toCents(countedAmount) - toCents(systemBalance)
  const kind: CashClosingKind = cents === 0 ? 'balanced' : cents > 0 ? 'surplus' : 'shortage'
  return { difference: cents / 100, kind }
}

// El monto contado tiene que ser un importe valido: finito, no negativo y con a lo sumo 2 decimales.
export function isValidCountedAmount(value: number): boolean {
  return (
    Number.isFinite(value) && value >= 0 && Math.abs(value * 100 - Math.round(value * 100)) < 1e-6
  )
}

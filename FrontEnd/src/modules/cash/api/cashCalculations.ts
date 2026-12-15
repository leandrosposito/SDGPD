// ============================================================
// cashCalculations — Logica pura de saldos por moneda (ARS/USD)
// y anulacion auditable. Sin dependencias de DOM ni alias '@/' para
// poder testearla directo con `node --test`.
// ============================================================

export interface CashCalcItem {
  id: string
  type: 'income' | 'expense'
  currency?: 'ARS' | 'USD'
  amount: number
  status?: 'active' | 'voided'
}

export interface CurrencySummary {
  currency: 'ARS' | 'USD'
  initialBalance: number
  totalIncome: number
  totalExpense: number
  currentBalance: number
}

export function resolveTxCurrency(tx: Pick<CashCalcItem, 'currency'>): 'ARS' | 'USD' {
  return tx.currency === 'USD' ? 'USD' : 'ARS'
}

export function isTxActive(tx: Pick<CashCalcItem, 'status'>): boolean {
  return tx.status !== 'voided'
}

export function computeCurrencySummary(
  items: readonly CashCalcItem[],
  currency: 'ARS' | 'USD',
  initialBalance = 0
): CurrencySummary {
  let totalIncome = 0
  let totalExpense = 0

  for (const item of items) {
    if (!isTxActive(item)) continue
    if (resolveTxCurrency(item) !== currency) continue
    if (item.type === 'income') {
      totalIncome += item.amount
    } else {
      totalExpense += item.amount
    }
  }

  return {
    currency,
    initialBalance,
    totalIncome,
    totalExpense,
    currentBalance: initialBalance + totalIncome - totalExpense,
  }
}

export function computeAllCurrencySummaries(
  items: readonly CashCalcItem[],
  initialArs = 0,
  initialUsd = 0
): Record<'ARS' | 'USD', CurrencySummary> {
  return {
    ARS: computeCurrencySummary(items, 'ARS', initialArs),
    USD: computeCurrencySummary(items, 'USD', initialUsd),
  }
}

export function formatCashAmount(amount: number, currency: 'ARS' | 'USD' = 'ARS'): string {
  if (currency === 'USD') {
    return `USD ${amount.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
  }
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount)
}

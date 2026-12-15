import type { CashRegister } from '@/shared/types/cash.types'

// ============================================================
// MOCK DATA — Cash (Dia 1 INNOV Company: caja en cero, sin movimientos)
// ============================================================

export const CASH_MOCK_DATA: CashRegister = {
  date: new Date().toISOString().slice(0, 10),
  initialBalance: 0,
  totalIncome: 0,
  totalExpense: 0,
  currentBalance: 0,
  expenseAnalysis: {
    trendLabel: 'vs mes anterior',
    trendPercentage: 0,
    isNegativeTrend: false,
    topCategories: [],
  },
  transactions: [],
}

export const PENDING_VOUCHERS_MOCK: Record<
  string,
  { id: string; label: string; amount: number }[]
> = {}

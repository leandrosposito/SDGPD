// ============================================================
// SHARED TYPE DEFINITIONS — Cash & Finance domain (INNOV)
// ============================================================

export type CashCurrency = 'ARS' | 'USD'
export type CashTransactionStatus = 'active' | 'voided'
export type TransactionType = 'income' | 'expense'
export type TransactionCategory =
  | 'sale'
  | 'collection'
  | 'supplier'
  | 'expense'
  | 'advance'
  | 'cobro'
  | 'anticipo_ingreso'
  | 'aporte'
  | 'otros_ingresos'
  | 'gasto'
  | 'pago_proveedor'
  | 'retiro'
  | 'anticipo_egreso'
  | 'otros_egresos'

export type CashAccountKind = 'cash' | 'bank' | 'digital_wallet'

export interface CashAccount {
  id: string
  name: string
  kind: CashAccountKind
  currency: CashCurrency
  initialBalance: number
  isDefault?: boolean
}

export interface CurrencyConversionRecord {
  id: string
  date: string
  originalAmount: number
  originalCurrency: CashCurrency
  exchangeRate: number
  convertedAmount: number
  targetCurrency: CashCurrency
  sourceAccountId: string
  targetAccountId: string
  outTxId: string
  inTxId: string
  createdBy: string
  createdAt: string
  notes?: string
}

export type ReceivableKind = 'receivable' | 'payable'
export type ReceivableStatus = 'pending' | 'partial' | 'paid'

export interface ReceivablePayable {
  id: string
  kind: ReceivableKind
  entityName: string
  clientId?: string
  contractId?: string
  contractNumber?: string
  quoteId?: string
  projectId?: string
  concept: string
  currency: CashCurrency
  totalAmount: number
  paidAmount: number
  dueDate: string
  status: ReceivableStatus
  createdAt: string
}

export interface CashTransaction {
  id: string
  date?: string // YYYY-MM-DD
  time: string
  type: TransactionType
  category: TransactionCategory
  currency?: CashCurrency
  accountId?: string
  entity?: string
  linkedVoucher?: string
  description: string
  amount: number
  status?: CashTransactionStatus
  voidReason?: string
  voidedAt?: string
  voidedBy?: string
  createdBy?: string
  clientId?: string
  projectId?: string
  contractId?: string
  quoteId?: string
  receivableId?: string
  transferGroupId?: string
  conversionId?: string
}

export interface ExpenseCategoryItem {
  category: string
  amount: number
  percentage: number
}

export interface ExpenseAnalysis {
  trendLabel: string
  trendPercentage: number
  isNegativeTrend: boolean
  topCategories: ExpenseCategoryItem[]
}

export interface CashCurrencySummary {
  currency: CashCurrency
  initialBalance: number
  totalIncome: number
  totalExpense: number
  currentBalance: number
}

export interface CashRegister {
  date: string
  initialBalance: number
  totalIncome: number
  totalExpense: number
  currentBalance: number
  expenseAnalysis: ExpenseAnalysis
  transactions: CashTransaction[]
}

export interface CashClosing {
  id: string
  currency?: CashCurrency
  accountId?: string
  closedAt: string
  closedBy?: string
  systemBalance: number
  countedAmount: number
  difference: number
  notes: string
  adjustmentId?: string
}

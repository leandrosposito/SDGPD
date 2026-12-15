import type {
  CashAccount,
  CashAccountKind,
  CashClosing,
  CashCurrency,
  CashCurrencySummary,
  CashTransaction,
  CurrencyConversionRecord,
  ExpenseAnalysis,
  ReceivableKind,
  ReceivablePayable,
} from '@/shared/types/cash.types'
import { computeCashClosingDifference, isValidCountedAmount } from '@/shared/utils/cashClosing'
import type { PageQuery, PageResult, ExportResult } from '@/shared/types/pagination.types'
import { MAX_EXPORT_ROWS } from '@/shared/types/pagination.types'
import { CASH_MOCK_DATA } from '@/data/mock/cash.data'
import { httpClient } from '@/shared/api/httpClient'
import { ApiError } from '@/shared/api/ApiError'
import { readPersisted, writePersisted } from '@/shared/utils/localPersistence'
import type { CashTransactionDTO, CashPageDTO, CashAggregatesDTO } from './dto'
import {
  cashTransactionFromDTO,
  cashTransactionToDTO,
  cashTransactionFormInputToDTO,
  type CashTransactionFormInput,
} from './mapper'
import { computeAllCurrencySummaries, isTxActive, resolveTxCurrency } from './cashCalculations'

export type { CashTransactionFormInput }

export interface CashMovementsQueryFilters {
  empresaId: string
  currency?: CashCurrency
}

export type CashSortField = 'time'

export interface CashAggregates {
  initialBalance: number
  totalIncome: number
  totalExpense: number
  currentBalance: number
  byCurrency: Record<CashCurrency, CashCurrencySummary>
  expenseAnalysis: ExpenseAnalysis
}

const CASH_STORAGE_KEY = 'cash_transactions'
const CASH_CLOSINGS_KEY = 'cash_closings'
const CASH_ACCOUNTS_KEY = 'cash_accounts'
const CASH_CONVERSIONS_KEY = 'cash_conversions'
const CASH_RECEIVABLES_KEY = 'cash_receivables'

const DEFAULT_CASH_ACCOUNTS: CashAccount[] = [
  {
    id: 'acc-ars-cash',
    name: 'Caja Efectivo ARS',
    kind: 'cash',
    currency: 'ARS',
    initialBalance: 0,
    isDefault: true,
  },
  {
    id: 'acc-ars-bank',
    name: 'Banco / Billetera ARS',
    kind: 'bank',
    currency: 'ARS',
    initialBalance: 0,
  },
  {
    id: 'acc-usd-main',
    name: 'Cuenta / Caja USD',
    kind: 'cash',
    currency: 'USD',
    initialBalance: 0,
    isDefault: true,
  },
]

let cashTransactionsDTOStore: CashTransactionDTO[] = readPersisted<CashTransactionDTO[]>(
  CASH_STORAGE_KEY,
  CASH_MOCK_DATA.transactions.map(cashTransactionToDTO)
)

let cashClosingsStore: CashClosing[] = readPersisted<CashClosing[]>(CASH_CLOSINGS_KEY, [])
let cashAccountsStore: CashAccount[] = readPersisted<CashAccount[]>(
  CASH_ACCOUNTS_KEY,
  structuredClone(DEFAULT_CASH_ACCOUNTS)
)
let cashConversionsStore: CurrencyConversionRecord[] = readPersisted<CurrencyConversionRecord[]>(
  CASH_CONVERSIONS_KEY,
  []
)
let receivablesStore: ReceivablePayable[] = readPersisted<ReceivablePayable[]>(
  CASH_RECEIVABLES_KEY,
  []
)

const INITIAL_BALANCE = CASH_MOCK_DATA.initialBalance

const EXPENSE_TREND = {
  label: CASH_MOCK_DATA.expenseAnalysis.trendLabel,
  percentage: CASH_MOCK_DATA.expenseAnalysis.trendPercentage,
  isNegative: CASH_MOCK_DATA.expenseAnalysis.isNegativeTrend,
}

function compareByDateTime(a: CashTransactionDTO, b: CashTransactionDTO): number {
  const dateDiff = (b.fecha ?? '').localeCompare(a.fecha ?? '')
  if (dateDiff !== 0) return dateDiff
  return b.hora.localeCompare(a.hora)
}

function toCalcItems(store: readonly CashTransactionDTO[]) {
  return store.map(dto => ({
    id: dto.id,
    type: dto.tipo,
    currency: dto.moneda,
    amount: dto.monto,
    status: dto.estado,
  }))
}

function computeTopExpenseCategories(
  store: readonly CashTransactionDTO[],
  currencyFilter?: CashCurrency
): CashAggregatesDTO['analisis_gastos']['top_categorias'] {
  const totalsByCategory = new Map<string, number>()
  let totalExpense = 0
  for (const dto of store) {
    if (dto.tipo !== 'expense') continue
    if (dto.estado === 'voided') continue
    const cur = dto.moneda === 'USD' ? 'USD' : 'ARS'
    if (currencyFilter && cur !== currencyFilter) continue
    totalsByCategory.set(dto.categoria, (totalsByCategory.get(dto.categoria) ?? 0) + dto.monto)
    totalExpense += dto.monto
  }
  return [...totalsByCategory.entries()]
    .map(([categoria, monto]) => ({
      categoria,
      monto,
      porcentaje: totalExpense > 0 ? Math.round((monto / totalExpense) * 100) : 0,
    }))
    .sort((a, b) => b.monto - a.monto)
}

function computeAggregates(
  store: readonly CashTransactionDTO[],
  currencyFilter?: CashCurrency
): CashAggregatesDTO {
  const summaries = computeAllCurrencySummaries(toCalcItems(store), INITIAL_BALANCE, 0)
  const focus = summaries[currencyFilter ?? 'ARS']

  return {
    saldo_inicial: focus.initialBalance,
    total_ingresos: focus.totalIncome,
    total_egresos: focus.totalExpense,
    saldo_actual: focus.currentBalance,
    por_moneda: {
      ARS: {
        saldo_inicial: summaries.ARS.initialBalance,
        total_ingresos: summaries.ARS.totalIncome,
        total_egresos: summaries.ARS.totalExpense,
        saldo_actual: summaries.ARS.currentBalance,
      },
      USD: {
        saldo_inicial: summaries.USD.initialBalance,
        total_ingresos: summaries.USD.totalIncome,
        total_egresos: summaries.USD.totalExpense,
        saldo_actual: summaries.USD.currentBalance,
      },
    },
    analisis_gastos: {
      tendencia_etiqueta: EXPENSE_TREND.label,
      tendencia_porcentaje: EXPENSE_TREND.percentage,
      tendencia_es_negativa: EXPENSE_TREND.isNegative,
      top_categorias: computeTopExpenseCategories(store, currencyFilter),
    },
  }
}

function resolveMockCashPage(
  query: PageQuery<CashMovementsQueryFilters, CashSortField>
): CashPageDTO {
  const aggregates = computeAggregates(cashTransactionsDTOStore, query.filters.currency)
  const filtered = query.filters.currency
    ? cashTransactionsDTOStore.filter(
        dto => (dto.moneda === 'USD' ? 'USD' : 'ARS') === query.filters.currency
      )
    : cashTransactionsDTOStore
  const sorted = [...filtered].sort(compareByDateTime)

  const total = sorted.length
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize))
  const safePage = Math.min(Math.max(1, query.page), totalPages)
  const start = (safePage - 1) * query.pageSize

  return {
    data: sorted.slice(start, start + query.pageSize),
    meta: { total, page: safePage, page_size: query.pageSize, aggregates },
  }
}

export async function getCashTransactionsPage(
  query: PageQuery<CashMovementsQueryFilters, CashSortField>,
  signal?: AbortSignal
): Promise<PageResult<CashTransaction, CashAggregates>> {
  const pageDTO = await httpClient.request<CashPageDTO>({
    method: 'GET',
    path: '/cash/transactions',
    params: {
      empresaId: query.filters.empresaId,
      currency: query.filters.currency,
      page: query.page,
      pageSize: query.pageSize,
    },
    signal,
    mock: () => resolveMockCashPage(query),
  })

  return {
    items: pageDTO.data.map(cashTransactionFromDTO),
    total: pageDTO.meta.total,
    page: pageDTO.meta.page,
    pageSize: pageDTO.meta.page_size,
    aggregates: {
      initialBalance: pageDTO.meta.aggregates.saldo_inicial,
      totalIncome: pageDTO.meta.aggregates.total_ingresos,
      totalExpense: pageDTO.meta.aggregates.total_egresos,
      currentBalance: pageDTO.meta.aggregates.saldo_actual,
      byCurrency: {
        ARS: {
          currency: 'ARS',
          initialBalance: pageDTO.meta.aggregates.por_moneda.ARS.saldo_inicial,
          totalIncome: pageDTO.meta.aggregates.por_moneda.ARS.total_ingresos,
          totalExpense: pageDTO.meta.aggregates.por_moneda.ARS.total_egresos,
          currentBalance: pageDTO.meta.aggregates.por_moneda.ARS.saldo_actual,
        },
        USD: {
          currency: 'USD',
          initialBalance: pageDTO.meta.aggregates.por_moneda.USD.saldo_inicial,
          totalIncome: pageDTO.meta.aggregates.por_moneda.USD.total_ingresos,
          totalExpense: pageDTO.meta.aggregates.por_moneda.USD.total_egresos,
          currentBalance: pageDTO.meta.aggregates.por_moneda.USD.saldo_actual,
        },
      },
      expenseAnalysis: {
        trendLabel: pageDTO.meta.aggregates.analisis_gastos.tendencia_etiqueta,
        trendPercentage: pageDTO.meta.aggregates.analisis_gastos.tendencia_porcentaje,
        isNegativeTrend: pageDTO.meta.aggregates.analisis_gastos.tendencia_es_negativa,
        topCategories: pageDTO.meta.aggregates.analisis_gastos.top_categorias.map(c => ({
          category: c.categoria,
          amount: c.monto,
          percentage: c.porcentaje,
        })),
      },
    },
  }
}

export async function exportCashTransactions(
  filters: CashMovementsQueryFilters
): Promise<ExportResult<CashTransaction>> {
  return httpClient.request<ExportResult<CashTransaction>>({
    method: 'GET',
    path: '/cash/transactions/export',
    params: { empresaId: filters.empresaId, currency: filters.currency },
    mock: () => {
      const base = filters.currency
        ? cashTransactionsDTOStore.filter(
            dto => (dto.moneda === 'USD' ? 'USD' : 'ARS') === filters.currency
          )
        : cashTransactionsDTOStore
      const sorted = [...base].sort(compareByDateTime).map(cashTransactionFromDTO)
      const truncated = sorted.length > MAX_EXPORT_ROWS
      const items = sorted.slice(0, MAX_EXPORT_ROWS)
      return { items: structuredClone(items), truncated }
    },
  })
}

function nextTransactionId(): string {
  return `ctx-${Date.now()}`
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

function isClosedTodayForCurrency(currency: CashCurrency): boolean {
  const today = todayIsoDate()
  return cashClosingsStore.some(
    c => (c.currency ?? 'ARS') === currency && c.closedAt.slice(0, 10) === today
  )
}

export async function createCashTransaction(
  empresaId: string,
  input: CashTransactionFormInput
): Promise<CashTransaction> {
  const currency = resolveTxCurrency(input)
  const dto = await httpClient.request<CashTransactionDTO>({
    method: 'POST',
    service: 'innov',
    path: '/innov/finance/transactions',
    body: { empresaId, ...cashTransactionFormInputToDTO({ ...input, currency }) },
    mock: () => {
      if (isClosedTodayForCurrency(currency)) {
        throw new ApiError(
          409,
          'CLIENT_ERROR',
          `La caja en ${currency} ya está cerrada por hoy: no admite movimientos nuevos.`
        )
      }
      if (!(input.amount > 0)) {
        throw new ApiError(400, 'CLIENT_ERROR', 'El monto tiene que ser mayor a cero.')
      }
      const newDTO: CashTransactionDTO = {
        id: nextTransactionId(),
        fecha: input.date || todayIsoDate(),
        hora: input.time,
        tipo: input.type,
        categoria: input.category,
        moneda: currency,
        entidad: input.entity,
        comprobante: input.linkedVoucher,
        descripcion: input.description,
        monto: input.amount,
        estado: 'active',
        cliente_id: input.clientId || undefined,
        proyecto_id: input.projectId || undefined,
        contrato_id: input.contractId || undefined,
        cuenta_id: input.accountId || undefined,
        presupuesto_id: input.quoteId || undefined,
        cuenta_cobrar_id: input.receivableId || undefined,
        grupo_transferencia: input.transferGroupId || undefined,
        conversion_id: input.conversionId || undefined,
        creado_por: input.createdBy || undefined,
      }
      cashTransactionsDTOStore = [newDTO, ...cashTransactionsDTOStore]
      writePersisted(CASH_STORAGE_KEY, cashTransactionsDTOStore)
      return newDTO
    },
  })
  return cashTransactionFromDTO(dto)
}

export interface UpdateCashTransactionInput {
  entity?: string
  linkedVoucher?: string
  description: string
}

export async function updateCashTransaction(
  empresaId: string,
  txId: string,
  input: UpdateCashTransactionInput
): Promise<CashTransaction> {
  const dto = await httpClient.request<CashTransactionDTO>({
    method: 'PUT',
    service: 'innov',
    path: `/innov/finance/transactions/${txId}`,
    body: { empresaId, ...input },
    mock: () => {
      const target = cashTransactionsDTOStore.find(t => t.id === txId)
      if (!target) {
        throw new ApiError(404, 'CLIENT_ERROR', 'Movimiento no encontrado.')
      }
      if (target.estado === 'voided') {
        throw new ApiError(409, 'CLIENT_ERROR', 'No se puede editar un movimiento anulado.')
      }
      const updated: CashTransactionDTO = {
        ...target,
        entidad: input.entity?.trim() || target.entidad,
        comprobante: input.linkedVoucher?.trim() ?? target.comprobante,
        descripcion: input.description.trim(),
      }
      cashTransactionsDTOStore = cashTransactionsDTOStore.map(t => (t.id === txId ? updated : t))
      writePersisted(CASH_STORAGE_KEY, cashTransactionsDTOStore)
      return updated
    },
  })
  return cashTransactionFromDTO(dto)
}

export async function voidCashTransaction(
  empresaId: string,
  txId: string,
  reason: string
): Promise<CashTransaction> {
  const dto = await httpClient.request<CashTransactionDTO>({
    method: 'POST',
    service: 'innov',
    path: `/innov/finance/transactions/${txId}/void`,
    body: { empresaId, reason },
    mock: () => {
      const cleanReason = reason.trim()
      if (!cleanReason) {
        throw new ApiError(400, 'CLIENT_ERROR', 'Indicá el motivo de anulación.')
      }
      const target = cashTransactionsDTOStore.find(t => t.id === txId)
      if (!target) {
        throw new ApiError(404, 'CLIENT_ERROR', 'Movimiento no encontrado.')
      }
      if (target.estado === 'voided') {
        throw new ApiError(409, 'CLIENT_ERROR', 'El movimiento ya fue anulado.')
      }
      const updated: CashTransactionDTO = {
        ...target,
        estado: 'voided',
        motivo_anulacion: cleanReason,
        anulado_en: new Date().toISOString(),
      }
      cashTransactionsDTOStore = cashTransactionsDTOStore.map(t => (t.id === txId ? updated : t))
      writePersisted(CASH_STORAGE_KEY, cashTransactionsDTOStore)
      return updated
    },
  })
  return cashTransactionFromDTO(dto)
}

export type CloseCashResult =
  | { success: true; closing: CashClosing }
  | { success: false; reason: 'already-closed' | 'invalid-amount' }

export interface CloseCashInput {
  currency?: CashCurrency
  countedAmount: number
  notes: string
}

export async function getCashClosing(
  empresaId: string,
  signal?: AbortSignal,
  currency: CashCurrency = 'ARS'
): Promise<CashClosing | null> {
  return httpClient.request<CashClosing | null>({
    method: 'GET',
    path: '/cash/closing',
    params: { empresaId, currency },
    signal,
    mock: () => {
      const today = todayIsoDate()
      const found = cashClosingsStore.find(
        c => (c.currency ?? 'ARS') === currency && c.closedAt.slice(0, 10) === today
      )
      return found ? structuredClone(found) : null
    },
  })
}

export async function getCashClosingsHistory(
  empresaId: string,
  signal?: AbortSignal
): Promise<CashClosing[]> {
  return httpClient.request<CashClosing[]>({
    method: 'GET',
    path: '/cash/closings',
    params: { empresaId },
    signal,
    mock: () => structuredClone(cashClosingsStore),
  })
}

export async function closeCash(
  empresaId: string,
  input: CloseCashInput
): Promise<CloseCashResult> {
  const currency = input.currency ?? 'ARS'
  return httpClient.request<CloseCashResult>({
    method: 'POST',
    service: 'innov',
    path: '/innov/finance/closings',
    body: { empresaId, ...input, currency },
    mock: () => {
      if (isClosedTodayForCurrency(currency)) {
        return { success: false, reason: 'already-closed' }
      }
      if (!isValidCountedAmount(input.countedAmount)) {
        return { success: false, reason: 'invalid-amount' }
      }
      const systemBalance =
        computeAllCurrencySummaries(toCalcItems(cashTransactionsDTOStore), INITIAL_BALANCE, 0)[
          currency
        ].currentBalance
      const { difference, kind } = computeCashClosingDifference(systemBalance, input.countedAmount)
      const now = new Date()
      let adjustmentId: string | undefined
      if (kind !== 'balanced') {
        adjustmentId = nextTransactionId()
        const adjustment: CashTransactionDTO = {
          id: adjustmentId,
          fecha: todayIsoDate(),
          hora: now.toLocaleTimeString('es-AR', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }),
          tipo: kind === 'surplus' ? 'income' : 'expense',
          categoria: kind === 'surplus' ? 'otros_ingresos' : 'otros_egresos',
          moneda: currency,
          entidad: 'Ajuste de cierre de caja',
          comprobante: '',
          descripcion: `Ajuste automático por ${kind === 'surplus' ? 'sobrante' : 'faltante'} en el cierre (${currency})`,
          monto: Math.abs(difference),
          estado: 'active',
        }
        cashTransactionsDTOStore = [adjustment, ...cashTransactionsDTOStore]
        writePersisted(CASH_STORAGE_KEY, cashTransactionsDTOStore)
      }
      const closing: CashClosing = {
        id: `cls-${now.getTime()}`,
        currency,
        closedAt: now.toISOString(),
        systemBalance,
        countedAmount: input.countedAmount,
        difference,
        notes: input.notes.trim(),
        ...(adjustmentId ? { adjustmentId } : {}),
      }
      cashClosingsStore = [closing, ...cashClosingsStore]
      writePersisted(CASH_CLOSINGS_KEY, cashClosingsStore)
      return { success: true, closing: structuredClone(closing) }
    },
  })
}

export function listAllCashTransactionsSnapshot(): CashTransaction[] {
  return cashTransactionsDTOStore.map(cashTransactionFromDTO).filter(isTxActive)
}

export function listAllCashTransactionsRawSnapshot(): CashTransaction[] {
  return cashTransactionsDTOStore.map(cashTransactionFromDTO)
}

export function replaceAllCashTransactions(items: CashTransaction[]): void {
  cashTransactionsDTOStore = items.map(cashTransactionToDTO)
  writePersisted(CASH_STORAGE_KEY, cashTransactionsDTOStore)
}

export function listCashClosingsHistorySnapshot(): CashClosing[] {
  return structuredClone(cashClosingsStore)
}

export function replaceAllCashClosings(closings: CashClosing[]): void {
  cashClosingsStore = structuredClone(closings)
  writePersisted(CASH_CLOSINGS_KEY, cashClosingsStore)
}

// ============================================================
// Cuentas financieras, transferencias, conversiones explicitas
// y cuentas por cobrar / pagar (Modulo 07)
// ============================================================

export function listCashAccountsSnapshot(): Array<CashAccount & { currentBalance: number }> {
  return cashAccountsStore.map(acc => {
    const txs = cashTransactionsDTOStore
      .map(cashTransactionFromDTO)
      .filter(tx => isTxActive(tx) && resolveTxCurrency(tx) === acc.currency)
      .filter(tx => (tx.accountId ? tx.accountId === acc.id : Boolean(acc.isDefault)))
    const balance = txs.reduce(
      (sum, tx) => (tx.type === 'income' ? sum + tx.amount : sum - tx.amount),
      acc.initialBalance
    )
    return { ...acc, currentBalance: balance }
  })
}

export function createCashAccount(input: {
  name: string
  kind: CashAccountKind
  currency: CashCurrency
  initialBalance: number
}): CashAccount {
  if (!input.name.trim()) {
    throw new ApiError(400, 'CLIENT_ERROR', 'El nombre de la cuenta es obligatorio.')
  }
  const created: CashAccount = {
    id: `acc-${Date.now()}`,
    name: input.name.trim(),
    kind: input.kind,
    currency: input.currency,
    initialBalance: Number.isFinite(input.initialBalance) ? input.initialBalance : 0,
  }
  cashAccountsStore = [...cashAccountsStore, created]
  writePersisted(CASH_ACCOUNTS_KEY, cashAccountsStore)
  return structuredClone(created)
}

export function replaceAllCashAccounts(accounts: CashAccount[]): void {
  cashAccountsStore = structuredClone(accounts)
  writePersisted(CASH_ACCOUNTS_KEY, cashAccountsStore)
}

export function transferBetweenAccounts(input: {
  sourceAccountId: string
  targetAccountId: string
  amount: number
  description: string
  actorName?: string
}): void {
  if (input.sourceAccountId === input.targetAccountId) {
    throw new ApiError(400, 'CLIENT_ERROR', 'Elegí cuentas distintas para transferir.')
  }
  if (!(input.amount > 0)) {
    throw new ApiError(400, 'CLIENT_ERROR', 'El monto a transferir debe ser mayor a cero.')
  }
  const src = cashAccountsStore.find(a => a.id === input.sourceAccountId)
  const dst = cashAccountsStore.find(a => a.id === input.targetAccountId)
  if (!src || !dst) throw new ApiError(404, 'CLIENT_ERROR', 'Cuenta no encontrada.')
  if (src.currency !== dst.currency) {
    throw new ApiError(
      400,
      'CLIENT_ERROR',
      'Para cuentas en distinta moneda usá "Conversión explícita ARS/USD".'
    )
  }
  const groupId = `trf-${Date.now()}`
  const time = new Date().toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const date = todayIsoDate()
  const outDto: CashTransactionDTO = {
    id: `ctx-${Date.now()}-a`,
    fecha: date,
    hora: time,
    tipo: 'expense',
    categoria: 'otros_egresos',
    moneda: src.currency,
    entidad: `Transferencia → ${dst.name}`,
    comprobante: groupId,
    descripcion: input.description.trim() || `Transferencia a ${dst.name}`,
    monto: input.amount,
    estado: 'active',
  }
  const inDto: CashTransactionDTO = {
    id: `ctx-${Date.now()}-b`,
    fecha: date,
    hora: time,
    tipo: 'income',
    categoria: 'otros_ingresos',
    moneda: dst.currency,
    entidad: `Transferencia ← ${src.name}`,
    comprobante: groupId,
    descripcion: input.description.trim() || `Transferencia desde ${src.name}`,
    monto: input.amount,
    estado: 'active',
  }
  const outMapped = cashTransactionToDTO({
    ...cashTransactionFromDTO(outDto),
    accountId: src.id,
    transferGroupId: groupId,
    createdBy: input.actorName,
  })
  const inMapped = cashTransactionToDTO({
    ...cashTransactionFromDTO(inDto),
    accountId: dst.id,
    transferGroupId: groupId,
    createdBy: input.actorName,
  })
  cashTransactionsDTOStore = [inMapped, outMapped, ...cashTransactionsDTOStore]
  writePersisted(CASH_STORAGE_KEY, cashTransactionsDTOStore)
}

export function listCurrencyConversionsSnapshot(): CurrencyConversionRecord[] {
  return structuredClone(cashConversionsStore)
}

export function replaceAllCurrencyConversions(items: CurrencyConversionRecord[]): void {
  cashConversionsStore = structuredClone(items)
  writePersisted(CASH_CONVERSIONS_KEY, cashConversionsStore)
}

export function convertCurrencyExplicitly(input: {
  sourceAccountId: string
  targetAccountId: string
  originalAmount: number
  exchangeRate: number
  notes?: string
  actorName?: string
}): CurrencyConversionRecord {
  if (!(input.originalAmount > 0) || !(input.exchangeRate > 0)) {
    throw new ApiError(400, 'CLIENT_ERROR', 'Importe y tipo de cambio deben ser mayores a cero.')
  }
  const src = cashAccountsStore.find(a => a.id === input.sourceAccountId)
  const dst = cashAccountsStore.find(a => a.id === input.targetAccountId)
  if (!src || !dst) throw new ApiError(404, 'CLIENT_ERROR', 'Cuenta no encontrada.')
  if (src.currency === dst.currency) {
    throw new ApiError(400, 'CLIENT_ERROR', 'Las cuentas deben tener monedas diferentes.')
  }
  const convertedAmount =
    src.currency === 'USD'
      ? Math.round(input.originalAmount * input.exchangeRate * 100) / 100
      : Math.round((input.originalAmount / input.exchangeRate) * 100) / 100
  const conversionId = `conv-${Date.now()}`
  const date = todayIsoDate()
  const time = new Date().toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const outTx: CashTransaction = {
    id: `ctx-${Date.now()}-out`,
    date,
    time,
    type: 'expense',
    category: 'otros_egresos',
    currency: src.currency,
    accountId: src.id,
    entity: `Conversión ${src.currency}→${dst.currency}`,
    linkedVoucher: conversionId,
    description: `Conversión a ${dst.currency} (TC ${input.exchangeRate})`,
    amount: input.originalAmount,
    status: 'active',
    conversionId,
    createdBy: input.actorName,
  }
  const inTx: CashTransaction = {
    id: `ctx-${Date.now()}-in`,
    date,
    time,
    type: 'income',
    category: 'otros_ingresos',
    currency: dst.currency,
    accountId: dst.id,
    entity: `Conversión ${src.currency}→${dst.currency}`,
    linkedVoucher: conversionId,
    description: `Ingreso por conversión desde ${src.currency} (TC ${input.exchangeRate})`,
    amount: convertedAmount,
    status: 'active',
    conversionId,
    createdBy: input.actorName,
  }
  cashTransactionsDTOStore = [
    cashTransactionToDTO(inTx),
    cashTransactionToDTO(outTx),
    ...cashTransactionsDTOStore,
  ]
  writePersisted(CASH_STORAGE_KEY, cashTransactionsDTOStore)

  const record: CurrencyConversionRecord = {
    id: conversionId,
    date,
    originalAmount: input.originalAmount,
    originalCurrency: src.currency,
    exchangeRate: input.exchangeRate,
    convertedAmount,
    targetCurrency: dst.currency,
    sourceAccountId: src.id,
    targetAccountId: dst.id,
    outTxId: outTx.id,
    inTxId: inTx.id,
    createdBy: input.actorName || 'INNOV',
    createdAt: new Date().toISOString(),
    notes: input.notes?.trim() || undefined,
  }
  cashConversionsStore = [record, ...cashConversionsStore]
  writePersisted(CASH_CONVERSIONS_KEY, cashConversionsStore)
  return structuredClone(record)
}

export function listReceivablesSnapshot(kind?: ReceivableKind): ReceivablePayable[] {
  const list = kind ? receivablesStore.filter(r => r.kind === kind) : receivablesStore
  return structuredClone(list)
}

export function createReceivable(input: {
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
  dueDate: string
}): ReceivablePayable {
  if (!input.entityName.trim() || !(input.totalAmount > 0)) {
    throw new ApiError(400, 'CLIENT_ERROR', 'Entidad y monto mayor a cero son obligatorios.')
  }
  const created: ReceivablePayable = {
    id: `rec-${Date.now()}`,
    kind: input.kind,
    entityName: input.entityName.trim(),
    clientId: input.clientId || undefined,
    contractId: input.contractId || undefined,
    contractNumber: input.contractNumber || undefined,
    quoteId: input.quoteId || undefined,
    projectId: input.projectId || undefined,
    concept: input.concept.trim() || 'Cuota / Compromiso',
    currency: input.currency,
    totalAmount: input.totalAmount,
    paidAmount: 0,
    dueDate: input.dueDate,
    status: 'pending',
    createdAt: new Date().toISOString(),
  }
  receivablesStore = [created, ...receivablesStore]
  writePersisted(CASH_RECEIVABLES_KEY, receivablesStore)
  return structuredClone(created)
}

export async function registerReceivablePayment(
  empresaId: string,
  receivableId: string,
  amount: number,
  accountId?: string,
  note?: string
): Promise<ReceivablePayable> {
  const target = receivablesStore.find(r => r.id === receivableId)
  if (!target) throw new ApiError(404, 'CLIENT_ERROR', 'Cuenta por cobrar/pagar no encontrada.')
  const pending = Math.max(0, target.totalAmount - target.paidAmount)
  if (!(amount > 0) || amount > pending) {
    throw new ApiError(400, 'CLIENT_ERROR', `El monto debe estar entre 0 y ${pending}.`)
  }
  await createCashTransaction(empresaId, {
    date: todayIsoDate(),
    time: new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }),
    type: target.kind === 'receivable' ? 'income' : 'expense',
    category: target.kind === 'receivable' ? 'cobro' : 'pago_proveedor',
    currency: target.currency,
    accountId,
    entity: target.entityName,
    linkedVoucher: target.contractNumber || target.id,
    description: note?.trim() || `${target.kind === 'receivable' ? 'Cobro' : 'Pago'}: ${target.concept}`,
    amount,
    clientId: target.clientId,
    contractId: target.contractId,
    projectId: target.projectId,
    quoteId: target.quoteId,
    receivableId: target.id,
  })
  const nextPaid = Math.round((target.paidAmount + amount) * 100) / 100
  const nextStatus = nextPaid >= target.totalAmount ? 'paid' : 'partial'
  const updated: ReceivablePayable = {
    ...target,
    paidAmount: nextPaid,
    status: nextStatus,
  }
  receivablesStore = receivablesStore.map(r => (r.id === receivableId ? updated : r))
  writePersisted(CASH_RECEIVABLES_KEY, receivablesStore)
  return structuredClone(updated)
}

export function replaceAllReceivables(items: ReceivablePayable[]): void {
  receivablesStore = structuredClone(items)
  writePersisted(CASH_RECEIVABLES_KEY, receivablesStore)
}

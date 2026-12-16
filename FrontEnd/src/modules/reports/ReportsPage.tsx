import { useMemo, useState, type FC } from 'react'
import { BarChart3, Filter, RotateCcw } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ExportButton, type ExportColumn } from '@/shared/components/ui/ExportButton'
import { Badge } from '@/shared/components/ui/Badge'
import { Table } from '@/shared/components/ui/Table'
import { listClients } from '@/modules/clients/api/clients.store'
import { listOpportunities } from '@/modules/opportunities/api/opportunities.store'
import { listQuotes } from '@/modules/quotes/api/quotes.store'
import { listProjects } from '@/modules/projects/api/projects.store'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import {
  listAllCashTransactionsSnapshot,
  listReceivablesSnapshot,
} from '@/modules/cash/api/cash.service'
import { formatCashAmount, resolveTxCurrency } from '@/modules/cash/api/cashCalculations'
import { getCashCategoryDisplay } from '@/modules/cash/cashCategoryLabels'
import { PROJECT_STATUS_META } from '@/modules/projects/projectStatusLabels'
import type { ProjectStatus } from '@/shared/types/project.types'
import '../projects/ProjectsPage.css'
import './ReportsPage.css'

interface CashFlowPoint {
  date: string
  income: number
  expense: number
}

interface ExpenseCategoryPoint {
  category: string
  name: string
  amount: number
}

type ReportPeriod = 'all' | '7d' | '30d' | 'month' | 'custom'
type CashFlowView = 'area' | 'bar'

interface ProjectReportRow {
  id: string
  code: string
  name: string
  clientName: string
  owner: string
  currency: 'ARS' | 'USD'
  budget: number
  sameCurrencyCosts: number
  otherCurrencyCosts: number
  margin: number
  estimatedHours: number
  loggedHours: number
  progress: number
  status: ProjectStatus
  statusLabel: string
}

const PROJECT_STATUS_COLORS: Record<ProjectStatus, string> = {
  discovery: 'var(--color-info)',
  planning: 'var(--color-brand-yellow)',
  in_progress: 'var(--color-accent)',
  qa_review: 'var(--color-warning)',
  waiting_client: 'var(--color-brand-red)',
  delivered: 'var(--color-success)',
  paused: 'var(--color-text-tertiary)',
  cancelled: 'var(--color-danger)',
}

const EXPENSE_CHART_COLORS = [
  'var(--color-accent)',
  'var(--color-brand-yellow)',
  'var(--color-info)',
  'var(--color-success)',
  'var(--color-brand-red)',
]

function formatCompactCurrency(value: number, currency: 'ARS' | 'USD'): string {
  const symbol = currency === 'ARS' ? '$' : 'US$'
  if (value >= 1_000_000) {
    return `${symbol}${(value / 1_000_000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} M`
  }
  if (value >= 1_000) {
    return `${symbol}${(value / 1_000).toLocaleString('es-AR', { maximumFractionDigits: 0 })} mil`
  }
  return `${symbol}${value.toLocaleString('es-AR')}`
}

function toLocalDateInputValue(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function formatChartDate(value: string): string {
  if (value === 'Sin fecha') return value
  return new Date(`${value}T12:00:00`).toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
  })
}

const CashFlowChart: FC<{ currency: 'ARS' | 'USD'; data: CashFlowPoint[] }> = ({
  currency,
  data,
}) => {
  const [view, setView] = useState<CashFlowView>('area')

  return (
    <article className="reports-chart-card">
      <header className="reports-chart-card__header">
        <div>
          <h3>Evolución de caja</h3>
          <p>Ingresos y egresos registrados por día</p>
        </div>
        <div className="reports-chart-card__tools">
          <div
            className="reports-chart-card__view-toggle"
            role="group"
            aria-label={`Tipo de gráfico de caja en ${currency}`}
          >
            <button
              type="button"
              onClick={() => setView('area')}
              aria-pressed={view === 'area'}
              aria-label="Ver gráfico de área"
            >
              Área
            </button>
            <button
              type="button"
              onClick={() => setView('bar')}
              aria-pressed={view === 'bar'}
              aria-label="Ver gráfico de barras"
            >
              Barras
            </button>
          </div>
          <Badge label={currency} variant={currency === 'USD' ? 'accent' : 'info'} />
        </div>
      </header>
      <div className="reports-chart-card__plot">
        {data.length === 0 ? (
          <p className="reports-chart-card__empty">Sin movimientos para el período seleccionado.</p>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            {view === 'area' ? (
              <AreaChart data={data} margin={{ top: 8, right: 12, left: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id={`flow-income-${currency}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id={`flow-expense-${currency}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fb7185" stopOpacity={0.24} />
                    <stop offset="95%" stopColor="#fb7185" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="var(--color-border)"
                  strokeDasharray="3 5"
                  vertical={false}
                />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatChartDate}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--color-text-tertiary)', fontSize: 11 }}
                  tickMargin={10}
                />
                <YAxis
                  width={64}
                  tickFormatter={value => formatCompactCurrency(Number(value), currency)}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--color-text-tertiary)', fontSize: 10 }}
                  tickMargin={5}
                />
                <Tooltip
                  labelFormatter={value => formatChartDate(String(value))}
                  formatter={(value, name) => [formatCashAmount(Number(value), currency), name]}
                  contentStyle={{
                    background: 'var(--color-bg-surface)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                    color: 'var(--color-text-primary)',
                  }}
                  labelStyle={{ color: 'var(--color-text-secondary)' }}
                />
                <Area
                  type="monotone"
                  dataKey="income"
                  name="Ingresos"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill={`url(#flow-income-${currency})`}
                  activeDot={{ r: 4, strokeWidth: 0 }}
                />
                <Area
                  type="monotone"
                  dataKey="expense"
                  name="Egresos"
                  stroke="#fb7185"
                  strokeWidth={2.5}
                  fill={`url(#flow-expense-${currency})`}
                  activeDot={{ r: 4, strokeWidth: 0 }}
                />
              </AreaChart>
            ) : (
              <BarChart data={data} margin={{ top: 8, right: 12, left: 8, bottom: 0 }}>
                <CartesianGrid
                  stroke="var(--color-border)"
                  strokeDasharray="3 5"
                  vertical={false}
                />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatChartDate}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--color-text-tertiary)', fontSize: 11 }}
                  tickMargin={10}
                />
                <YAxis
                  width={64}
                  tickFormatter={value => formatCompactCurrency(Number(value), currency)}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--color-text-tertiary)', fontSize: 10 }}
                  tickMargin={5}
                />
                <Tooltip
                  labelFormatter={value => formatChartDate(String(value))}
                  formatter={(value, name) => [formatCashAmount(Number(value), currency), name]}
                  contentStyle={{
                    background: 'var(--color-bg-surface)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                    color: 'var(--color-text-primary)',
                  }}
                  labelStyle={{ color: 'var(--color-text-secondary)' }}
                />
                <Bar dataKey="income" name="Ingresos" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="Egresos" fill="#fb7185" radius={[4, 4, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
      <div className="reports-chart-card__legend">
        <span>
          <i data-tone="income" />
          Ingresos
        </span>
        <span>
          <i data-tone="expense" />
          Egresos
        </span>
        <span className="reports-chart-card__hint">Pasá sobre el gráfico para ver el detalle</span>
      </div>
    </article>
  )
}

const ExpenseCategoryChart: FC<{
  currency: 'ARS' | 'USD'
  data: ExpenseCategoryPoint[]
  selectedCategory: string
  onSelectCategory: (category: string) => void
}> = ({ currency, data, selectedCategory, onSelectCategory }) => (
  <article className="reports-chart-card">
    <header className="reports-chart-card__header">
      <div>
        <h3>Egresos por categoría</h3>
        <p>
          {selectedCategory
            ? `Filtrado: ${getCashCategoryDisplay(selectedCategory).label}`
            : 'Seleccioná una barra para filtrar el reporte'}
        </p>
      </div>
      <Badge label={currency} variant={currency === 'USD' ? 'accent' : 'info'} />
    </header>
    <div className="reports-chart-card__plot">
      {data.length === 0 ? (
        <p className="reports-chart-card__empty">Sin egresos para el período seleccionado.</p>
      ) : (
        <ResponsiveContainer width="100%" height={280}>
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
          >
            <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 5" horizontal={false} />
            <XAxis
              type="number"
              tickFormatter={value => formatCompactCurrency(Number(value), currency)}
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--color-text-tertiary)', fontSize: 10 }}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={96}
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--color-text-secondary)', fontSize: 11 }}
            />
            <Tooltip
              cursor={false}
              formatter={value => [formatCashAmount(Number(value), currency), 'Egresos']}
              contentStyle={{
                background: 'var(--color-bg-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--color-text-primary)',
                boxShadow: 'var(--shadow-lg)',
              }}
              labelStyle={{ color: 'var(--color-text-secondary)' }}
              itemStyle={{ color: 'var(--color-text-primary)' }}
            />
            <Bar dataKey="amount" name="Egresos" radius={[0, 5, 5, 0]} maxBarSize={26}>
              {data.map((entry, index) => (
                <Cell
                  key={entry.category}
                  fill={
                    selectedCategory && selectedCategory !== entry.category
                      ? 'var(--color-border-strong)'
                      : selectedCategory
                        ? 'var(--color-accent)'
                        : EXPENSE_CHART_COLORS[index % EXPENSE_CHART_COLORS.length]
                  }
                  cursor="pointer"
                  onClick={() =>
                    onSelectCategory(selectedCategory === entry.category ? '' : entry.category)
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  </article>
)

const ProjectProgressChart: FC<{ data: ProjectReportRow[] }> = ({ data }) => (
  <article className="reports-chart-card reports-chart-card--wide">
    <header className="reports-chart-card__header">
      <div>
        <h3>Avance de proyectos</h3>
        <p>Progreso actual por proyecto, con los filtros seleccionados</p>
      </div>
      <BarChart3 size={18} aria-hidden="true" />
    </header>
    <div className="reports-chart-card__plot reports-chart-card__plot--projects">
      {data.length === 0 ? (
        <p className="reports-chart-card__empty">
          No hay proyectos para los filtros seleccionados.
        </p>
      ) : (
        <ResponsiveContainer width="100%" height={336}>
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
          >
            <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 5" horizontal={false} />
            <XAxis
              type="number"
              domain={[0, 100]}
              tickFormatter={value => `${value}%`}
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--color-text-tertiary)', fontSize: 11 }}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={176}
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--color-text-secondary)', fontSize: 11 }}
            />
            <Tooltip
              cursor={false}
              formatter={value => [`${Number(value)}%`, 'Avance']}
              contentStyle={{
                background: 'var(--color-bg-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--color-text-primary)',
                boxShadow: 'var(--shadow-lg)',
              }}
              labelStyle={{ color: 'var(--color-text-secondary)' }}
              itemStyle={{ color: 'var(--color-text-primary)' }}
            />
            <Bar dataKey="progress" name="Avance" radius={[0, 5, 5, 0]} maxBarSize={22}>
              {data.map(project => (
                <Cell key={project.id} fill={PROJECT_STATUS_COLORS[project.status]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  </article>
)

const projectReportColumns: ExportColumn<ProjectReportRow>[] = [
  { header: 'Código', accessor: r => r.code },
  { header: 'Proyecto', accessor: r => r.name },
  { header: 'Cliente', accessor: r => r.clientName },
  { header: 'Responsable', accessor: r => r.owner },
  { header: 'Moneda', accessor: r => r.currency },
  { header: 'Presupuesto', accessor: r => r.budget },
  { header: 'Costos Misma Moneda', accessor: r => r.sameCurrencyCosts },
  { header: 'Margen', accessor: r => r.margin },
  { header: 'Hs Estimadas', accessor: r => r.estimatedHours },
  { header: 'Hs Reales', accessor: r => r.loggedHours },
  { header: 'Avance (%)', accessor: r => r.progress },
  { header: 'Estado', accessor: r => r.statusLabel },
]

export const ReportsPage: FC = () => {
  const clients = listClients()
  const opportunities = listOpportunities()
  const quotes = listQuotes()
  const projects = listProjects()
  const contracts = listContracts()
  const transactions = listAllCashTransactionsSnapshot()
  const receivables = listReceivablesSnapshot()

  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('all')
  const [currencyFilter, setCurrencyFilter] = useState<'' | 'ARS' | 'USD'>('')
  const [clientIdFilter, setClientIdFilter] = useState('')
  const [ownerFilter, setOwnerFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')

  function applyPeriod(period: Exclude<ReportPeriod, 'custom'>) {
    if (period === 'all') {
      setDateFrom('')
      setDateTo('')
      setReportPeriod('all')
      return
    }

    const today = new Date()
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    const start = new Date(end)
    if (period === '7d') start.setDate(start.getDate() - 6)
    if (period === '30d') start.setDate(start.getDate() - 29)
    if (period === 'month') start.setDate(1)
    setDateFrom(toLocalDateInputValue(start))
    setDateTo(toLocalDateInputValue(end))
    setReportPeriod(period)
  }

  function clearFilters() {
    applyPeriod('all')
    setCurrencyFilter('')
    setClientIdFilter('')
    setOwnerFilter('')
    setCategoryFilter('')
  }

  const owners = useMemo(() => {
    const set = new Set<string>()
    opportunities.forEach(o => o.owner && set.add(o.owner))
    projects.forEach(p => p.owner && set.add(p.owner))
    clients.forEach(c => c.sellerName && set.add(c.sellerName))
    return Array.from(set).sort()
  }, [opportunities, projects, clients])

  const txCategories = useMemo(() => {
    const set = new Set<string>()
    transactions.forEach(t => set.add(t.category))
    return Array.from(set).sort()
  }, [transactions])

  function inDateRange(isoOrDate: string | undefined): boolean {
    if (!isoOrDate) return true
    const day = isoOrDate.slice(0, 10)
    if (dateFrom && day < dateFrom) return false
    if (dateTo && day > dateTo) return false
    return true
  }

  const filteredClients = useMemo(
    () =>
      clients.filter(c => {
        if (clientIdFilter && c.id !== clientIdFilter) return false
        if (ownerFilter && c.sellerName !== ownerFilter) return false
        return true
      }),
    [clients, clientIdFilter, ownerFilter]
  )

  const filteredOpportunities = useMemo(
    () =>
      opportunities.filter(o => {
        if (clientIdFilter && o.clientId !== clientIdFilter) return false
        if (ownerFilter && o.owner !== ownerFilter) return false
        if (currencyFilter && o.currency !== currencyFilter) return false
        if (!inDateRange(o.createdAt)) return false
        return true
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [opportunities, clientIdFilter, ownerFilter, currencyFilter, dateFrom, dateTo]
  )

  const filteredQuotes = useMemo(
    () =>
      quotes.filter(q => {
        if (clientIdFilter && q.clientId !== clientIdFilter) return false
        if (currencyFilter && q.currency !== currencyFilter) return false
        if (!inDateRange(q.issueDate)) return false
        return true
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [quotes, clientIdFilter, currencyFilter, dateFrom, dateTo]
  )

  const filteredContracts = useMemo(
    () =>
      contracts.filter(c => {
        if (c.status === 'cancelled') return false
        if (clientIdFilter && c.clientId !== clientIdFilter) return false
        if (currencyFilter && c.currency !== currencyFilter) return false
        if (!inDateRange(c.startDate || c.createdAt)) return false
        return true
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contracts, clientIdFilter, currencyFilter, dateFrom, dateTo]
  )

  const filteredTxs = useMemo(
    () =>
      transactions.filter(tx => {
        const cur = resolveTxCurrency(tx)
        if (tx.status === 'voided') return false
        if (currencyFilter && cur !== currencyFilter) return false
        if (clientIdFilter && tx.clientId !== clientIdFilter) return false
        if (categoryFilter && tx.category !== categoryFilter) return false
        if (!inDateRange(tx.date)) return false
        return true
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, currencyFilter, clientIdFilter, categoryFilter, dateFrom, dateTo]
  )

  const sentQuotesCount = filteredQuotes.filter(q => q.status !== 'draft').length
  const approvedQuotesCount = filteredQuotes.filter(q => q.status === 'approved').length
  const quoteConversionRate =
    sentQuotesCount > 0 ? Math.round((approvedQuotesCount / sentQuotesCount) * 100) : 0

  const wonOpps = filteredOpportunities.filter(o => o.stage === 'ganado').length
  const closedOpps = filteredOpportunities.filter(
    o => o.stage === 'ganado' || o.stage === 'perdido'
  ).length
  const oppWinRate = closedOpps > 0 ? Math.round((wonOpps / closedOpps) * 100) : 0

  const cashByCurrency = useMemo(() => {
    const out: Record<'ARS' | 'USD', { income: number; expense: number }> = {
      ARS: { income: 0, expense: 0 },
      USD: { income: 0, expense: 0 },
    }
    for (const tx of filteredTxs) {
      const cur = resolveTxCurrency(tx)
      if (tx.type === 'income') out[cur].income += tx.amount
      else out[cur].expense += tx.amount
    }
    return out
  }, [filteredTxs])

  const cashFlowByCurrency = useMemo(() => {
    const out: Record<'ARS' | 'USD', CashFlowPoint[]> = { ARS: [], USD: [] }
    for (const currency of ['ARS', 'USD'] as const) {
      const byDate = new Map<string, CashFlowPoint>()
      for (const tx of filteredTxs) {
        if (resolveTxCurrency(tx) !== currency) continue
        const date = tx.date?.slice(0, 10) || 'Sin fecha'
        const point = byDate.get(date) ?? { date, income: 0, expense: 0 }
        if (tx.type === 'income') point.income += tx.amount
        else point.expense += tx.amount
        byDate.set(date, point)
      }
      out[currency] = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date))
    }
    return out
  }, [filteredTxs])

  const expensesByCategory = useMemo(() => {
    const map = new Map<string, { ARS: number; USD: number }>()
    for (const tx of filteredTxs) {
      if (tx.type !== 'expense') continue
      const cur = resolveTxCurrency(tx)
      const prev = map.get(tx.category) ?? { ARS: 0, USD: 0 }
      prev[cur] += tx.amount
      map.set(tx.category, prev)
    }
    return Array.from(map.entries())
  }, [filteredTxs])

  const expenseChartData = useMemo(() => {
    const toChartRows = (currency: 'ARS' | 'USD') =>
      expensesByCategory
        .map(([category, totals]) => ({
          category,
          name: getCashCategoryDisplay(category).label,
          amount: totals[currency],
        }))
        .filter(row => row.amount > 0)
        .sort((a, b) => b.amount - a.amount)
    return { ARS: toChartRows('ARS'), USD: toChartRows('USD') }
  }, [expensesByCategory])

  const receivablesPending = useMemo(() => {
    const out: Record<'ARS' | 'USD', number> = { ARS: 0, USD: 0 }
    for (const r of receivables) {
      if (r.kind !== 'receivable' || r.status === 'paid') continue
      if (currencyFilter && r.currency !== currencyFilter) continue
      if (clientIdFilter && r.clientId !== clientIdFilter) continue
      out[r.currency] += Math.max(0, r.totalAmount - r.paidAmount)
    }
    return out
  }, [receivables, currencyFilter, clientIdFilter])

  const projectRows: ProjectReportRow[] = useMemo(
    () =>
      projects
        .filter(p => {
          if (clientIdFilter && p.clientId !== clientIdFilter) return false
          if (ownerFilter && (p.owner || '') !== ownerFilter) return false
          if (currencyFilter && p.currency !== currencyFilter) return false
          if (!inDateRange(p.startDate || p.createdAt)) return false
          return true
        })
        .map(p => {
          const costs = p.costs ?? []
          const sameCurrencyCosts = costs
            .filter(c => c.currency === p.currency)
            .reduce((s, c) => s + c.amount, 0)
          const otherCurrencyCosts = costs
            .filter(c => c.currency !== p.currency)
            .reduce((s, c) => s + c.amount, 0)
          const loggedHours = (p.timeEntries ?? []).reduce((s, te) => s + te.hours, 0)
          return {
            id: p.id,
            code: p.code,
            name: p.name,
            clientName: p.clientName,
            owner: p.owner || 'INNOV',
            currency: p.currency,
            budget: p.budget,
            sameCurrencyCosts,
            otherCurrencyCosts,
            margin: p.budget - sameCurrencyCosts,
            estimatedHours: p.estimatedHours ?? 0,
            loggedHours,
            progress: p.progress,
            status: p.status,
            statusLabel: PROJECT_STATUS_META[p.status].label,
          }
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects, clientIdFilter, ownerFilter, currencyFilter, dateFrom, dateTo]
  )

  const totalHoursLogged = projectRows.reduce((s, r) => s + r.loggedHours, 0)
  const totalHoursEstimated = projectRows.reduce((s, r) => s + r.estimatedHours, 0)
  const visibleCurrencies = (['ARS', 'USD'] as const).filter(
    currency => !currencyFilter || currencyFilter === currency
  )
  const activeFiltersCount = [
    reportPeriod !== 'all' && (reportPeriod !== 'custom' || Boolean(dateFrom || dateTo)),
    Boolean(currencyFilter),
    Boolean(clientIdFilter),
    Boolean(ownerFilter),
    Boolean(categoryFilter),
  ].filter(Boolean).length

  return (
    <div className="innov-module-page reports-page page-enter">
      <header className="page-header">
        <div>
          <h2 className="page-header__title">Reportes y Analítica</h2>
          <p className="page-header__subtitle">
            Indicadores comerciales, rentabilidad, proyectos y evolución de caja en tiempo real
          </p>
        </div>
        <div className="innov-module-actions">
          <ExportButton
            fileNamePrefix="reporte-proyectos-innov"
            columns={projectReportColumns}
            fetchRows={async () => ({ items: projectRows, truncated: false })}
            disabled={projectRows.length === 0}
          />
        </div>
      </header>

      <section
        className="innov-filters-bar reports-filter-panel"
        aria-labelledby="reports-filter-title"
      >
        <div className="reports-filter-panel__top">
          <div className="reports-filters-bar__label" id="reports-filter-title">
            <Filter size={15} />
            <span>Filtros del reporte</span>
          </div>
          <div className="reports-period-toggle" role="group" aria-label="Período rápido">
            {(
              [
                ['all', 'Todo'],
                ['7d', '7 días'],
                ['30d', '30 días'],
                ['month', 'Este mes'],
              ] as const
            ).map(([period, label]) => (
              <button
                type="button"
                key={period}
                className={reportPeriod === period ? 'is-active' : ''}
                aria-pressed={reportPeriod === period}
                onClick={() => applyPeriod(period)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="reports-filter-panel__controls">
          <label className="reports-filter-date">
            <span>Desde</span>
            <input
              type="date"
              className="innov-filters-bar__select"
              aria-label="Desde"
              value={dateFrom}
              onChange={e => {
                setDateFrom(e.target.value)
                setReportPeriod('custom')
              }}
            />
          </label>
          <label className="reports-filter-date">
            <span>Hasta</span>
            <input
              type="date"
              className="innov-filters-bar__select"
              aria-label="Hasta"
              value={dateTo}
              onChange={e => {
                setDateTo(e.target.value)
                setReportPeriod('custom')
              }}
            />
          </label>
          <select
            className="innov-filters-bar__select"
            aria-label="Moneda"
            value={currencyFilter}
            onChange={e => setCurrencyFilter(e.target.value as '' | 'ARS' | 'USD')}
          >
            <option value="">Todas las monedas (separadas)</option>
            <option value="USD">Solo USD</option>
            <option value="ARS">Solo ARS</option>
          </select>
          <select
            className="innov-filters-bar__select"
            aria-label="Cliente"
            value={clientIdFilter}
            onChange={e => setClientIdFilter(e.target.value)}
          >
            <option value="">Todos los clientes</option>
            {clients.map(c => (
              <option key={c.id} value={c.id}>
                {c.clientName}
              </option>
            ))}
          </select>
          <select
            className="innov-filters-bar__select"
            aria-label="Responsable"
            value={ownerFilter}
            onChange={e => setOwnerFilter(e.target.value)}
          >
            <option value="">Todos los responsables</option>
            {owners.map(o => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          <select
            className="innov-filters-bar__select"
            aria-label="Categoría de caja"
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
          >
            <option value="">Todas las categorías de caja</option>
            {txCategories.map(cat => (
              <option key={cat} value={cat}>
                {getCashCategoryDisplay(cat).label}
              </option>
            ))}
          </select>
        </div>
        <div className="reports-filter-panel__summary">
          <span>
            <strong>{filteredTxs.length}</strong> movimientos ·{' '}
            <strong>{projectRows.length}</strong> proyectos en este reporte
          </span>
          {activeFiltersCount > 0 && (
            <button type="button" onClick={clearFilters}>
              <RotateCcw size={13} aria-hidden="true" />
              Limpiar {activeFiltersCount} filtro{activeFiltersCount === 1 ? '' : 's'}
            </button>
          )}
        </div>
      </section>

      <div
        className="innov-kpi-strip reports-kpi-strip"
        role="list"
        aria-label="Indicadores ejecutivos"
      >
        <div className="innov-kpi-mini" role="listitem">
          <span className="innov-kpi-mini__label">Clientes Activos / Total</span>
          <span className="innov-kpi-mini__value">
            {filteredClients.filter(c => c.isActive).length} / {filteredClients.length}
          </span>
        </div>
        <div className="innov-kpi-mini" role="listitem">
          <span className="innov-kpi-mini__label">Conversión Presupuestos</span>
          <span className="innov-kpi-mini__value">
            {quoteConversionRate}% ({approvedQuotesCount}/{sentQuotesCount})
          </span>
        </div>
        <div className="innov-kpi-mini" role="listitem">
          <span className="innov-kpi-mini__label">Cierre Oportunidades</span>
          <span className="innov-kpi-mini__value">
            {oppWinRate}% ({wonOpps}/{closedOpps})
          </span>
        </div>
        <div className="innov-kpi-mini" role="listitem">
          <span className="innov-kpi-mini__label">Contratos en Cartera</span>
          <span className="innov-kpi-mini__value">{filteredContracts.length}</span>
        </div>
        <div className="innov-kpi-mini" role="listitem">
          <span className="innov-kpi-mini__label">Horas (Reales / Est.)</span>
          <span className="innov-kpi-mini__value">
            {totalHoursLogged}h / {totalHoursEstimated}h
          </span>
        </div>
      </div>

      <section className="reports-currency-grid" aria-label="Resumen financiero por moneda">
        {visibleCurrencies.map(currency => {
          const net = cashByCurrency[currency].income - cashByCurrency[currency].expense
          return (
            <article
              className="reports-currency-card"
              data-currency={currency.toLowerCase()}
              data-selected={currencyFilter === currency}
              key={currency}
            >
              <header className="reports-currency-card__header">
                <div>
                  <span className="reports-currency-card__eyebrow">Resumen financiero</span>
                  <h3>Operación en {currency}</h3>
                </div>
                <Badge label={currency} variant={currency === 'USD' ? 'accent' : 'info'} />
              </header>
              <div className="reports-currency-card__metrics">
                <div>
                  <span>Ingresos cobrados</span>
                  <strong className="is-income">
                    {formatCashAmount(cashByCurrency[currency].income, currency)}
                  </strong>
                </div>
                <div>
                  <span>Egresos registrados</span>
                  <strong className="is-expense">
                    {formatCashAmount(cashByCurrency[currency].expense, currency)}
                  </strong>
                </div>
                <div>
                  <span>Resultado neto</span>
                  <strong className={net >= 0 ? 'is-income' : 'is-expense'}>
                    {formatCashAmount(net, currency)}
                  </strong>
                </div>
                <div>
                  <span>Cuentas por cobrar</span>
                  <strong className="is-pending">
                    {formatCashAmount(receivablesPending[currency], currency)}
                  </strong>
                </div>
              </div>
              <button
                type="button"
                className="reports-currency-card__action"
                aria-pressed={currencyFilter === currency}
                onClick={() => setCurrencyFilter(currencyFilter === currency ? '' : currency)}
              >
                {currencyFilter === currency ? 'Ver ambas monedas' : `Ver solo ${currency}`}
              </button>
            </article>
          )
        })}
      </section>

      <section className="reports-chart-grid" aria-label="Evolución diaria de caja">
        {visibleCurrencies.map(currency => (
          <CashFlowChart key={currency} currency={currency} data={cashFlowByCurrency[currency]} />
        ))}
      </section>

      <section className="reports-chart-grid" aria-label="Egresos por categoría">
        {visibleCurrencies.map(currency => (
          <ExpenseCategoryChart
            key={currency}
            currency={currency}
            data={expenseChartData[currency]}
            selectedCategory={categoryFilter}
            onSelectCategory={setCategoryFilter}
          />
        ))}
      </section>

      <section className="reports-project-section" aria-label="Avance de proyectos">
        <ProjectProgressChart data={projectRows} />
      </section>

      <section className="reports-project-table">
        <header className="reports-project-table__header">
          <div>
            <h3>Rentabilidad y horas por proyecto</h3>
            <p>Detalle de costos, márgenes y capacidad del equipo</p>
          </div>
          <span>{projectRows.length} proyectos</span>
        </header>
        {projectRows.length === 0 ? (
          <p className="reports-project-table__empty">
            No hay proyectos para los filtros seleccionados.
          </p>
        ) : (
          <Table
            data={projectRows}
            keyExtractor={r => r.id}
            columns={[
              {
                header: 'Código',
                accessor: r => <span className="innov-code-badge">{r.code}</span>,
              },
              {
                header: 'Proyecto',
                accessor: r => (
                  <div className="innov-cell-stack">
                    <span className="innov-cell-main">{r.name}</span>
                    <span className="innov-cell-sub">
                      {r.clientName} · {r.owner}
                    </span>
                  </div>
                ),
              },
              {
                header: 'Presupuesto',
                accessor: r => `${r.currency} ${r.budget.toLocaleString('es-AR')}`,
              },
              {
                header: 'Costos Asociados',
                accessor: r =>
                  `${r.currency} ${r.sameCurrencyCosts.toLocaleString('es-AR')}${
                    r.otherCurrencyCosts > 0
                      ? ` (+${r.currency === 'USD' ? 'ARS' : 'USD'} ${r.otherCurrencyCosts.toLocaleString('es-AR')})`
                      : ''
                  }`,
              },
              {
                header: 'Margen',
                accessor: r => (
                  <strong
                    style={{
                      color: r.margin >= 0 ? 'var(--color-success)' : 'var(--color-danger)',
                    }}
                  >
                    {r.currency} {r.margin.toLocaleString('es-AR')}
                  </strong>
                ),
              },
              {
                header: 'Horas (Real / Est.)',
                accessor: r => `${r.loggedHours}h / ${r.estimatedHours}h`,
              },
              {
                header: 'Avance',
                accessor: r => (
                  <span className="reports-table-progress">
                    <span>
                      <i style={{ width: `${r.progress}%` }} />
                    </span>
                    <strong>{r.progress}%</strong>
                  </span>
                ),
              },
              {
                header: 'Estado',
                accessor: r => (
                  <Badge label={r.statusLabel} variant={PROJECT_STATUS_META[r.status].variant} />
                ),
              },
            ]}
          />
        )}
      </section>
    </div>
  )
}

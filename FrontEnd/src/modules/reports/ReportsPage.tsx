import { useMemo, useState, type FC } from 'react'
import { BarChart3, Filter } from 'lucide-react'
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
import { PROJECT_STATUS_META } from '@/modules/projects/projectStatusLabels'
import '../projects/ProjectsPage.css'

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
  statusLabel: string
}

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
  const [currencyFilter, setCurrencyFilter] = useState<'' | 'ARS' | 'USD'>('')
  const [clientIdFilter, setClientIdFilter] = useState('')
  const [ownerFilter, setOwnerFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')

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
            statusLabel: PROJECT_STATUS_META[p.status].label,
          }
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects, clientIdFilter, ownerFilter, currencyFilter, dateFrom, dateTo]
  )

  const totalHoursLogged = projectRows.reduce((s, r) => s + r.loggedHours, 0)
  const totalHoursEstimated = projectRows.reduce((s, r) => s + r.estimatedHours, 0)

  return (
    <div className="innov-module-page page-enter">
      <header className="page-header">
        <div>
          <h2 className="page-header__title">Reportes y Analítica</h2>
          <p className="page-header__subtitle">
            Indicadores comerciales, rentabilidad por proyecto, horas trabajadas y caja con monedas separadas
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

      {/* Filtros */}
      <div className="innov-filters-bar">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', color: 'var(--color-text-tertiary)' }}>
          <Filter size={15} />
          <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>Filtros:</span>
        </div>
        <input
          type="date"
          className="innov-filters-bar__select"
          aria-label="Desde"
          value={dateFrom}
          onChange={e => setDateFrom(e.target.value)}
        />
        <input
          type="date"
          className="innov-filters-bar__select"
          aria-label="Hasta"
          value={dateTo}
          onChange={e => setDateTo(e.target.value)}
        />
        <select
          className="innov-filters-bar__select"
          value={currencyFilter}
          onChange={e => setCurrencyFilter(e.target.value as '' | 'ARS' | 'USD')}
        >
          <option value="">Todas las monedas (separadas)</option>
          <option value="USD">Solo USD</option>
          <option value="ARS">Solo ARS</option>
        </select>
        <select
          className="innov-filters-bar__select"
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
          value={categoryFilter}
          onChange={e => setCategoryFilter(e.target.value)}
        >
          <option value="">Todas las categorías de caja</option>
          {txCategories.map(cat => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* KPIs Comerciales y Operativos */}
      <div className="innov-kpi-strip" role="list" aria-label="Indicadores ejecutivos">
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

      {/* Resumen Financiero por Moneda Separada */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(18rem, 1fr))',
          gap: 'var(--space-4)',
        }}
      >
        {(['ARS', 'USD'] as const)
          .filter(cur => !currencyFilter || currencyFilter === cur)
          .map(cur => {
            const net = cashByCurrency[cur].income - cashByCurrency[cur].expense
            return (
              <div
                key={cur}
                style={{
                  background: 'var(--color-bg-surface)',
                  border: '0.0625rem solid var(--color-border)',
                  borderRadius: 'var(--radius-lg)',
                  padding: 'var(--space-4)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 'var(--space-2)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>Evolución Financiera ({cur})</strong>
                  <Badge label={cur} variant={cur === 'USD' ? 'accent' : 'info'} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--font-size-sm)' }}>
                  <span>Ingresos cobrados:</span>
                  <strong style={{ color: 'var(--color-success)' }}>
                    {formatCashAmount(cashByCurrency[cur].income, cur)}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--font-size-sm)' }}>
                  <span>Egresos registrados:</span>
                  <strong style={{ color: 'var(--color-danger)' }}>
                    {formatCashAmount(cashByCurrency[cur].expense, cur)}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--font-size-sm)' }}>
                  <span>Resultado neto caja ({cur}):</span>
                  <strong>{formatCashAmount(net, cur)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--font-size-sm)' }}>
                  <span>Cuentas por cobrar pendientes:</span>
                  <strong style={{ color: 'var(--color-warning)' }}>
                    {formatCashAmount(receivablesPending[cur], cur)}
                  </strong>
                </div>
              </div>
            )
          })}
      </div>

      {/* Egresos por categoría */}
      <div
        style={{
          background: 'var(--color-bg-surface)',
          border: '0.0625rem solid var(--color-border)',
          borderRadius: 'var(--radius-lg)',
          padding: 'var(--space-4)',
        }}
      >
        <h3 style={{ fontSize: 'var(--font-size-sm)', marginBottom: 'var(--space-3)' }}>
          <BarChart3 size={15} style={{ marginRight: '0.35rem', verticalAlign: 'middle' }} />
          Egresos por Categoría
        </h3>
        {expensesByCategory.length === 0 ? (
          <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
            Sin egresos registrados en el período seleccionado.
          </p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(14rem, 1fr))', gap: 'var(--space-3)' }}>
            {expensesByCategory.map(([cat, totals]) => (
              <div
                key={cat}
                style={{
                  padding: 'var(--space-3)',
                  background: 'var(--color-bg-base)',
                  border: '0.0625rem solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: 'var(--font-size-xs)',
                }}
              >
                <div style={{ fontWeight: 600, textTransform: 'uppercase' }}>{cat}</div>
                {totals.ARS > 0 && <div>ARS: {formatCashAmount(totals.ARS, 'ARS')}</div>}
                {totals.USD > 0 && <div>USD: {formatCashAmount(totals.USD, 'USD')}</div>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rentabilidad y Horas por Proyecto */}
      <div>
        <h3 style={{ fontSize: 'var(--font-size-md)', marginBottom: 'var(--space-3)' }}>
          Rentabilidad y Horas por Proyecto
        </h3>
        {projectRows.length === 0 ? (
          <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-tertiary)' }}>
            No hay proyectos para los filtros seleccionados.
          </p>
        ) : (
          <Table
            data={projectRows}
            keyExtractor={r => r.id}
            columns={[
              { header: 'Código', accessor: r => <span className="innov-code-badge">{r.code}</span> },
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
              { header: 'Estado', accessor: r => r.statusLabel },
            ]}
          />
        )}
      </div>
    </div>
  )
}

import { lazy, Suspense, useState, type FC } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarClock,
  CheckSquare,
  FileSignature,
  FileText,
  FolderGit2,
  Target,
  Users,
  Wallet,
} from 'lucide-react'
import { useDashboard } from '@/shared/hooks/useDashboard'
import { ENABLED_MODULES } from '@/shared/config/modulesConfig'
import { useSessionStore } from '@/shared/state/useSessionStore'
import { listClients } from '@/modules/clients/api/clients.store'
import { listAllClientCrmProfiles } from '@/modules/clients/api/clientCrm.store'
import { listOpportunities } from '@/modules/opportunities/api/opportunities.store'
import { listQuotes } from '@/modules/quotes/api/quotes.store'
import { listProjects } from '@/modules/projects/api/projects.store'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import { listTasks } from '@/modules/tasks/api/tasks.store'
import {
  listAllCashTransactionsSnapshot,
  listReceivablesSnapshot,
} from '@/modules/cash/api/cash.service'
import { formatCashAmount, resolveTxCurrency } from '@/modules/cash/api/cashCalculations'
import { PROJECT_STATUS_META } from '@/modules/projects/projectStatusLabels'
import { CONTRACT_STATUS_META } from '@/modules/contracts/contractStatusLabels'
import { QUOTE_STATUS_META } from '@/modules/quotes/quoteStatusLabels'
import { OPPORTUNITY_STAGE_META } from '@/modules/opportunities/opportunityStatusLabels'
import { Badge } from '@/shared/components/ui/Badge'
import { StatCard } from '@/shared/components/ui/StatCard'
import { SkeletonLoader } from '@/shared/components/ui/SkeletonLoader'
import { KpiGrid } from './components/KpiGrid'
import { RecentOrdersTable } from './components/RecentOrdersTable'
import { DashboardAggregatesSection } from './components/DashboardAggregatesSection'
import './DashboardPage.css'

const SalesChart = lazy(() =>
  import('./components/SalesChart').then(m => ({ default: m.SalesChart }))
)
const TopProductsChart = lazy(() =>
  import('./components/TopProductsChart').then(m => ({ default: m.TopProductsChart }))
)

type PeriodFilter = 'all' | '7d' | '30d' | 'month'
type CurrencyFilter = 'all' | 'ARS' | 'USD'

function matchesPeriod(dateStr: string | undefined, period: PeriodFilter): boolean {
  if (period === 'all' || !dateStr) return true
  const day = dateStr.slice(0, 10)
  const now = new Date()
  const todayIso = now.toISOString().slice(0, 10)
  if (period === 'month') {
    return day.slice(0, 7) === todayIso.slice(0, 7)
  }
  const days = period === '7d' ? 7 : 30
  const cutoff = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10)
  return day >= cutoff
}

// ============================================================
// InnovDayOneDashboard — Tablero ejecutivo INNOV Company
// Lee en vivo todos los stores operativos (Clientes, CRM,
// Oportunidades, Presupuestos, Proyectos, Contratos, Caja,
// Cuentas por cobrar y Tareas) con monedas ARS/USD separadas.
// ============================================================
const InnovDayOneDashboard: FC = () => {
  useSessionStore(s => s.session?.company.id)
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all')
  const [currencyFilter, setCurrencyFilter] = useState<CurrencyFilter>('all')
  const { data: dashboardData, isLoading: dashboardLoading } = useDashboard()

  const clients = listClients()
  const crmProfiles = listAllClientCrmProfiles()
  const opportunities = listOpportunities()
  const quotes = listQuotes()
  const projects = listProjects()
  const contracts = listContracts()
  const tasks = listTasks()
  const allTxs = listAllCashTransactionsSnapshot()
  const receivables = listReceivablesSnapshot()
  const featuredClient = clients.find(client => client.clientName === 'Grupo Horizonte')
  const featuredOpportunity = opportunities.find(
    opportunity => opportunity.clientName === featuredClient?.clientName
  )
  const featuredQuote = quotes.find(
    quote => quote.clientName === featuredClient?.clientName && quote.status === 'approved'
  )
  const featuredContract = contracts.find(
    contract =>
      contract.clientName === featuredClient?.clientName &&
      (contract.status === 'active' || contract.status === 'signed')
  )
  const featuredProject = projects.find(
    project => project.clientName === featuredClient?.clientName && project.status !== 'cancelled'
  )
  const salesStory =
    featuredClient && featuredOpportunity && featuredQuote && featuredContract && featuredProject
      ? {
          client: featuredClient,
          opportunity: featuredOpportunity,
          quote: featuredQuote,
          contract: featuredContract,
          project: featuredProject,
        }
      : null
  const salesStoryQuery = salesStory ? `?q=${encodeURIComponent(salesStory.client.clientName)}` : ''

  const activeClients = clients.filter(c => c.isActive).length
  const openOpportunities = opportunities.filter(
    o =>
      o.stage !== 'ganado' &&
      o.stage !== 'perdido' &&
      (currencyFilter === 'all' || o.currency === currencyFilter) &&
      matchesPeriod(o.createdAt, periodFilter)
  )
  const pendingQuotes = quotes.filter(
    q =>
      (q.status === 'draft' || q.status === 'sent' || q.status === 'viewed') &&
      (currencyFilter === 'all' || q.currency === currencyFilter) &&
      matchesPeriod(q.issueDate, periodFilter)
  )
  const approvedQuotes = quotes.filter(
    q =>
      q.status === 'approved' &&
      (currencyFilter === 'all' || q.currency === currencyFilter) &&
      matchesPeriod(q.issueDate, periodFilter)
  )
  const activeProjects = projects.filter(
    p =>
      p.status !== 'delivered' &&
      p.status !== 'cancelled' &&
      (currencyFilter === 'all' || p.currency === currencyFilter)
  )
  const activeContracts = contracts.filter(
    c =>
      (c.status === 'signed' || c.status === 'active') &&
      (currencyFilter === 'all' || c.currency === currencyFilter)
  )
  const pendingTasks = tasks.filter(t => t.status !== 'done')

  const cashFlow: Record<'ARS' | 'USD', { income: number; expense: number; balance: number }> = {
    ARS: { income: 0, expense: 0, balance: 0 },
    USD: { income: 0, expense: 0, balance: 0 },
  }
  for (const tx of allTxs) {
    const cur = resolveTxCurrency(tx)
    if (tx.type === 'income') {
      cashFlow[cur].balance += tx.amount
      if (matchesPeriod(tx.date, periodFilter)) cashFlow[cur].income += tx.amount
    } else {
      cashFlow[cur].balance -= tx.amount
      if (matchesPeriod(tx.date, periodFilter)) cashFlow[cur].expense += tx.amount
    }
  }

  const pendingReceivables: Record<'ARS' | 'USD', number> = { ARS: 0, USD: 0 }
  for (const r of receivables) {
    if (r.kind !== 'receivable' || r.status === 'paid') continue
    pendingReceivables[r.currency] += Math.max(0, r.totalAmount - r.paidAmount)
  }

  const todayIso = new Date().toISOString().slice(0, 10)
  const dueItems: Array<{ id: string; kind: string; title: string; date: string; route: string }> =
    []
  for (const q of pendingQuotes) {
    if (q.validUntil && q.validUntil >= todayIso) {
      dueItems.push({
        id: `due-q-${q.id}`,
        kind: 'Presupuesto',
        title: `${q.quoteNumber} · ${q.clientName}`,
        date: q.validUntil,
        route: '/presupuestos',
      })
    }
  }
  for (const r of receivables.filter(x => x.status !== 'paid')) {
    dueItems.push({
      id: `due-r-${r.id}`,
      kind: r.kind === 'receivable' ? 'Cobro' : 'Pago',
      title: `${r.entityName} · ${formatCashAmount(r.totalAmount - r.paidAmount, r.currency)}`,
      date: r.dueDate,
      route: '/caja',
    })
  }
  for (const t of pendingTasks) {
    if (t.dueDate) {
      dueItems.push({
        id: `due-t-${t.id}`,
        kind: 'Tarea',
        title: `${t.code} · ${t.title}`,
        date: t.dueDate,
        route: '/tareas',
      })
    }
  }
  const upcomingDueDates = dueItems.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6)

  const actionsList: Array<{
    id: string
    entity: string
    action: string
    date: string
    route: string
  }> = []
  for (const o of openOpportunities) {
    if (o.nextAction || o.followUpDate) {
      actionsList.push({
        id: `act-o-${o.id}`,
        entity: `${o.code} · ${o.clientName}`,
        action: o.nextAction || OPPORTUNITY_STAGE_META[o.stage].label,
        date: o.followUpDate || o.createdAt.slice(0, 10),
        route: '/oportunidades',
      })
    }
  }
  for (const crm of crmProfiles) {
    if (crm.nextFollowUpDate || crm.nextFollowUpNote) {
      const cli = clients.find(c => c.id === crm.clientId)
      if (cli) {
        actionsList.push({
          id: `act-c-${cli.id}`,
          entity: cli.clientName,
          action: crm.nextFollowUpNote || 'Seguimiento comercial',
          date: crm.nextFollowUpDate || 'Pendiente',
          route: '/clientes',
        })
      }
    }
  }
  const nextCommercialActions = actionsList.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6)

  const feed: Array<{ id: string; label: string; detail: string; at: string }> = []
  for (const tx of allTxs.slice(0, 4)) {
    feed.push({
      id: `ev-tx-${tx.id}`,
      label: tx.type === 'income' ? 'Ingreso en Caja' : 'Egreso en Caja',
      detail: `${tx.entity || tx.description} · ${formatCashAmount(tx.amount, resolveTxCurrency(tx))}`,
      at: tx.date || '',
    })
  }
  for (const q of quotes.slice(0, 3)) {
    feed.push({
      id: `ev-q-${q.id}`,
      label: `Presupuesto ${QUOTE_STATUS_META[q.status].label}`,
      detail: `${q.quoteNumber} · ${q.clientName}`,
      at: q.updatedAt.slice(0, 10),
    })
  }
  for (const p of projects.slice(0, 3)) {
    feed.push({
      id: `ev-p-${p.id}`,
      label: 'Proyecto actualizado',
      detail: `${p.code} · ${p.name} (${p.progress}%)`,
      at: p.createdAt.slice(0, 10),
    })
  }
  const recentActivity = feed.slice(0, 6)

  const isDayOne =
    clients.length === 0 &&
    opportunities.length === 0 &&
    quotes.length === 0 &&
    projects.length === 0 &&
    contracts.length === 0

  const balanceDisplay =
    currencyFilter === 'ARS'
      ? formatCashAmount(cashFlow.ARS.balance, 'ARS')
      : currencyFilter === 'USD'
        ? formatCashAmount(cashFlow.USD.balance, 'USD')
        : `${formatCashAmount(cashFlow.ARS.balance, 'ARS')} · ${formatCashAmount(cashFlow.USD.balance, 'USD')}`

  const receivablesDisplay =
    currencyFilter === 'ARS'
      ? formatCashAmount(pendingReceivables.ARS, 'ARS')
      : currencyFilter === 'USD'
        ? formatCashAmount(pendingReceivables.USD, 'USD')
        : `${formatCashAmount(pendingReceivables.ARS, 'ARS')} · ${formatCashAmount(pendingReceivables.USD, 'USD')}`

  return (
    <div className="dashboard page-enter">
      {/* Bienvenida + Filtros */}
      <section className="innov-hero" aria-label="Resumen ejecutivo INNOV">
        <div className="innov-hero__content">
          <span className="innov-hero__tag">INNOV COMPANY · SISTEMA INTEGRAL DE GESTIÓN</span>
          <h1 className="innov-hero__title">
            {isDayOne ? 'Tu sistema está listo para el primer cliente' : 'Tablero Ejecutivo'}
          </h1>
          <p className="innov-hero__subtitle">
            {isDayOne
              ? 'Operación lista desde el Día 1: captá oportunidades, emití presupuestos en PDF, convertilos en contratos y proyectos, y controlá saldos ARS/USD separados.'
              : 'Indicadores en tiempo real de CRM, presupuestos, proyectos, contratos, tareas y finanzas ARS/USD.'}
          </p>
        </div>
        <div className="innov-hero__actions" style={{ flexWrap: 'wrap' }}>
          <select
            aria-label="Filtrar período del tablero"
            className="innov-filters-bar__select"
            value={periodFilter}
            onChange={e => setPeriodFilter(e.target.value as PeriodFilter)}
          >
            <option value="all">Todo el histórico</option>
            <option value="7d">Últimos 7 días</option>
            <option value="30d">Últimos 30 días</option>
            <option value="month">Mes en curso</option>
          </select>
          <select
            aria-label="Filtrar moneda del tablero"
            className="innov-filters-bar__select"
            value={currencyFilter}
            onChange={e => setCurrencyFilter(e.target.value as CurrencyFilter)}
          >
            <option value="all">ARS + USD (separados)</option>
            <option value="USD">Solo USD</option>
            <option value="ARS">Solo ARS</option>
          </select>
          <Link to="/oportunidades" className="client-modal-btn client-modal-btn--outline">
            <Target size={15} aria-hidden="true" />
            Oportunidades
          </Link>
          <Link to="/presupuestos" className="client-modal-btn client-modal-btn--primary">
            <FileText size={15} aria-hidden="true" />
            Presupuestos
          </Link>
        </div>
      </section>

      {import.meta.env.MODE === 'demo' && salesStory && (
        <section className="innov-sales-tour" aria-label="Recorrido comercial sugerido">
          <header className="innov-sales-tour__header">
            <div className="innov-sales-tour__intro">
              <span className="innov-sales-tour__eyebrow">RECORRIDO COMERCIAL · 5 MIN</span>
              <h2>De una necesidad a una operación en marcha</h2>
              <p>
                Seguí una misma historia de principio a fin: {salesStory.client.clientName} y su
                proyecto {salesStory.project.name}.
              </p>
            </div>
            <div className="innov-sales-tour__result">
              <span>CASO CONECTADO</span>
              <strong>
                {formatCashAmount(salesStory.contract.amount, salesStory.contract.currency)}
              </strong>
              <small>Propuesta aprobada · Proyecto al {salesStory.project.progress}%</small>
              <div
                className="innov-sales-tour__progress"
                role="progressbar"
                aria-label={`Avance del proyecto ${salesStory.project.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={salesStory.project.progress}
              >
                <span style={{ width: `${salesStory.project.progress}%` }} />
              </div>
            </div>
          </header>

          <ol className="innov-sales-tour__steps">
            <li>
              <Link to={`/clientes${salesStoryQuery}`} aria-label="Paso 1: abrir cliente y CRM">
                <span className="innov-sales-tour__number">01</span>
                <span className="innov-sales-tour__step-copy">
                  <small>RELACIÓN</small>
                  <strong>Cliente y CRM</strong>
                  <span>Contexto, contactos y seguimiento.</span>
                </span>
                <Users size={17} aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link
                to={`/oportunidades${salesStoryQuery}`}
                aria-label="Paso 2: abrir oportunidad comercial"
              >
                <span className="innov-sales-tour__number">02</span>
                <span className="innov-sales-tour__step-copy">
                  <small>PIPELINE</small>
                  <strong>Oportunidad</strong>
                  <span>{salesStory.opportunity.title}</span>
                </span>
                <Target size={17} aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link
                to={`/presupuestos${salesStoryQuery}`}
                aria-label="Paso 3: abrir presupuesto aprobado"
              >
                <span className="innov-sales-tour__number">03</span>
                <span className="innov-sales-tour__step-copy">
                  <small>PROPUESTA</small>
                  <strong>Presupuesto</strong>
                  <span>{salesStory.quote.quoteNumber} · aprobado</span>
                </span>
                <FileText size={17} aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link to={`/contratos${salesStoryQuery}`} aria-label="Paso 4: abrir contrato vigente">
                <span className="innov-sales-tour__number">04</span>
                <span className="innov-sales-tour__step-copy">
                  <small>ACUERDO</small>
                  <strong>Contrato</strong>
                  <span>{salesStory.contract.contractNumber} · vigente</span>
                </span>
                <FileSignature size={17} aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link
                to={`/proyectos${salesStoryQuery}`}
                aria-label="Paso 5: abrir proyecto en ejecución"
              >
                <span className="innov-sales-tour__number">05</span>
                <span className="innov-sales-tour__step-copy">
                  <small>ENTREGA</small>
                  <strong>Proyecto</strong>
                  <span>{salesStory.project.progress}% de avance</span>
                </span>
                <FolderGit2 size={17} aria-hidden="true" />
              </Link>
            </li>
          </ol>

          <footer className="innov-sales-tour__footer">
            <span>Los cambios de prueba son temporales y no se guardan.</span>
            <Link to="/reportes">
              Ver resultados en Reportes <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </footer>
        </section>
      )}

      {/* KPIs Operativos y Comerciales */}
      <section className="kpi-grid" aria-label="Métricas operativas">
        <StatCard
          metric={{
            id: 'innov-clients',
            label: 'Clientes Activos',
            value: String(activeClients),
            rawValue: activeClients,
            delta: 0,
            deltaLabel: `${clients.length} registrados`,
            trend: activeClients > 0 ? 'up' : 'neutral',
          }}
        />
        <StatCard
          metric={{
            id: 'innov-opps',
            label: 'Oportunidades Abiertas',
            value: String(openOpportunities.length),
            rawValue: openOpportunities.length,
            delta: 0,
            deltaLabel: `${opportunities.length} en pipeline`,
            trend: openOpportunities.length > 0 ? 'up' : 'neutral',
          }}
        />
        <StatCard
          metric={{
            id: 'innov-quotes',
            label: 'Presupuestos Pendientes',
            value: String(pendingQuotes.length),
            rawValue: pendingQuotes.length,
            delta: 0,
            deltaLabel: `${approvedQuotes.length} aprobado(s)`,
            trend: approvedQuotes.length > 0 ? 'up' : 'neutral',
          }}
        />
        <StatCard
          metric={{
            id: 'innov-projects',
            label: 'Proyectos Activos',
            value: String(activeProjects.length),
            rawValue: activeProjects.length,
            delta: 0,
            deltaLabel: `${activeContracts.length} contrato(s) vigente(s)`,
            trend: activeProjects.length > 0 ? 'up' : 'neutral',
          }}
        />
      </section>

      {/* KPIs Financieros y Tareas */}
      <section className="kpi-grid" aria-label="Métricas financieras y agenda">
        <StatCard
          metric={{
            id: 'innov-cash-balance',
            label: 'Saldos en Caja (ARS / USD)',
            value: balanceDisplay,
            rawValue: cashFlow.ARS.balance,
            delta: 0,
            deltaLabel: `Ingresos período: ${formatCashAmount(cashFlow.ARS.income, 'ARS')} / ${formatCashAmount(cashFlow.USD.income, 'USD')}`,
            trend: cashFlow.ARS.balance > 0 || cashFlow.USD.balance > 0 ? 'up' : 'neutral',
          }}
        />
        <StatCard
          metric={{
            id: 'innov-cash-expense',
            label: 'Egresos del Período',
            value:
              currencyFilter === 'USD'
                ? formatCashAmount(cashFlow.USD.expense, 'USD')
                : currencyFilter === 'ARS'
                  ? formatCashAmount(cashFlow.ARS.expense, 'ARS')
                  : `${formatCashAmount(cashFlow.ARS.expense, 'ARS')} · ${formatCashAmount(cashFlow.USD.expense, 'USD')}`,
            rawValue: cashFlow.ARS.expense,
            delta: 0,
            deltaLabel: 'Monedas no mezcladas',
            trend: 'neutral',
          }}
        />
        <StatCard
          metric={{
            id: 'innov-receivables',
            label: 'Cuentas por Cobrar',
            value: receivablesDisplay,
            rawValue: pendingReceivables.ARS,
            delta: 0,
            deltaLabel: `${receivables.filter(r => r.kind === 'receivable' && r.status !== 'paid').length} pendientes`,
            trend: pendingReceivables.ARS > 0 || pendingReceivables.USD > 0 ? 'up' : 'neutral',
          }}
        />
        <StatCard
          metric={{
            id: 'innov-tasks',
            label: 'Tareas Pendientes',
            value: String(pendingTasks.length),
            rawValue: pendingTasks.length,
            delta: 0,
            deltaLabel: `${pendingTasks.filter(t => t.isMyDay).length} en Mi Día`,
            trend: 'neutral',
          }}
        />
      </section>

      {/* Accesos rápidos para el tablero no-demo */}
      {(import.meta.env.MODE !== 'demo' || !salesStory) && (
        <section className="innov-checklist" aria-label="Circuito comercial INNOV">
          <Link to="/clientes" className="innov-quick-card">
            <div className="innov-quick-card__icon">
              <Users size={18} aria-hidden="true" />
            </div>
            <div className="innov-quick-card__body">
              <h3>1. Clientes y CRM</h3>
              <p>Contactos, historial de interacciones y próximos seguimientos.</p>
            </div>
            <ArrowRight size={16} className="innov-quick-card__arrow" aria-hidden="true" />
          </Link>

          <Link to="/oportunidades" className="innov-quick-card">
            <div className="innov-quick-card__icon">
              <Target size={18} aria-hidden="true" />
            </div>
            <div className="innov-quick-card__body">
              <h3>2. Oportunidades</h3>
              <p>Pipeline Kanban y conversión directa a presupuesto.</p>
            </div>
            <ArrowRight size={16} className="innov-quick-card__arrow" aria-hidden="true" />
          </Link>

          <Link to="/presupuestos" className="innov-quick-card">
            <div className="innov-quick-card__icon">
              <FileText size={18} aria-hidden="true" />
            </div>
            <div className="innov-quick-card__body">
              <h3>3. Presupuestos PDF</h3>
              <p>Emití PRE-001 y convertilos en contrato + proyecto sin duplicar carga.</p>
            </div>
            <ArrowRight size={16} className="innov-quick-card__arrow" aria-hidden="true" />
          </Link>

          <Link to="/proyectos" className="innov-quick-card">
            <div className="innov-quick-card__icon">
              <FolderGit2 size={18} aria-hidden="true" />
            </div>
            <div className="innov-quick-card__body">
              <h3>4. Proyectos</h3>
              <p>Hitos, horas trabajadas, costos asociados y rentabilidad.</p>
            </div>
            <ArrowRight size={16} className="innov-quick-card__arrow" aria-hidden="true" />
          </Link>

          <Link to="/caja" className="innov-quick-card">
            <div className="innov-quick-card__icon">
              <Wallet size={18} aria-hidden="true" />
            </div>
            <div className="innov-quick-card__body">
              <h3>5. Finanzas y Caja</h3>
              <p>Cuentas ARS/USD, conversiones explícitas, cobros parciales y cierres.</p>
            </div>
            <ArrowRight size={16} className="innov-quick-card__arrow" aria-hidden="true" />
          </Link>
        </section>
      )}

      <div className="dashboard__charts-row" aria-label="Gráficos profesionales del tablero">
        <div className="dashboard__chart-main">
          <Suspense fallback={<SkeletonLoader height="24rem" />}>
            <SalesChart data={dashboardData?.salesSeries ?? []} isLoading={dashboardLoading} />
          </Suspense>
        </div>
        <div className="dashboard__chart-side">
          <Suspense fallback={<SkeletonLoader height="24rem" />}>
            <TopProductsChart
              products={dashboardData?.topProducts ?? []}
              isLoading={dashboardLoading}
            />
          </Suspense>
        </div>
      </div>

      {/* Paneles de seguimiento y actividad real */}
      <div className="innov-dash-panels">
        <section className="innov-dash-panel" aria-label="Próximos vencimientos y tareas">
          <div className="innov-dash-panel__header">
            <h2 className="innov-dash-panel__title">
              <CalendarClock
                size={15}
                style={{ marginRight: '0.35rem', verticalAlign: 'middle' }}
              />
              Próximos Vencimientos y Compromisos
            </h2>
            <Link to="/tareas" className="innov-dash-panel__link">
              Ver Tareas
            </Link>
          </div>
          {upcomingDueDates.length === 0 ? (
            <p className="innov-dash-panel__empty">
              Sin vencimientos ni tareas pendientes próximos.
            </p>
          ) : (
            <ul className="innov-dash-list">
              {upcomingDueDates.map(item => (
                <li key={item.id} className="innov-dash-list__item">
                  <div>
                    <div className="innov-dash-list__name">{item.title}</div>
                    <div className="innov-dash-list__meta">
                      {item.kind} · Vence {item.date}
                    </div>
                  </div>
                  <Link to={item.route} className="innov-dash-panel__link">
                    Abrir
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="innov-dash-panel" aria-label="Próximas acciones comerciales">
          <div className="innov-dash-panel__header">
            <h2 className="innov-dash-panel__title">
              <CheckSquare size={15} style={{ marginRight: '0.35rem', verticalAlign: 'middle' }} />
              Próximas Acciones Comerciales
            </h2>
            <Link to="/oportunidades" className="innov-dash-panel__link">
              Pipeline
            </Link>
          </div>
          {nextCommercialActions.length === 0 ? (
            <p className="innov-dash-panel__empty">
              Sin acciones pendientes. Registrá seguimientos en Clientes u Oportunidades.
            </p>
          ) : (
            <ul className="innov-dash-list">
              {nextCommercialActions.map(act => (
                <li key={act.id} className="innov-dash-list__item">
                  <div>
                    <div className="innov-dash-list__name">{act.action}</div>
                    <div className="innov-dash-list__meta">
                      {act.entity} · Fecha: {act.date}
                    </div>
                  </div>
                  <Link to={act.route} className="innov-dash-panel__link">
                    Ver
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="innov-dash-panel" aria-label="Proyectos recientes">
          <div className="innov-dash-panel__header">
            <h2 className="innov-dash-panel__title">Proyectos Recientes</h2>
            <Link to="/proyectos" className="innov-dash-panel__link">
              Ver todos
            </Link>
          </div>
          {projects.length === 0 ? (
            <p className="innov-dash-panel__empty">Sin proyectos todavía.</p>
          ) : (
            <ul className="innov-dash-list">
              {projects.slice(0, 5).map(p => {
                const meta = PROJECT_STATUS_META[p.status]
                return (
                  <li key={p.id} className="innov-dash-list__item">
                    <div>
                      <div className="innov-dash-list__name">{p.name}</div>
                      <div className="innov-dash-list__meta">
                        {p.code} · {p.clientName} · {p.progress}%
                      </div>
                    </div>
                    <Badge label={meta.label} variant={meta.variant} />
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="innov-dash-panel" aria-label="Contratos y actividad reciente">
          <div className="innov-dash-panel__header">
            <h2 className="innov-dash-panel__title">
              <FileSignature
                size={15}
                style={{ marginRight: '0.35rem', verticalAlign: 'middle' }}
              />
              Actividad y Contratos Recientes
            </h2>
            <Link to="/contratos" className="innov-dash-panel__link">
              Contratos
            </Link>
          </div>
          {contracts.length === 0 && recentActivity.length === 0 ? (
            <p className="innov-dash-panel__empty">
              Sin contratos ni actividad registrada todavía.
            </p>
          ) : (
            <ul className="innov-dash-list">
              {contracts.slice(0, 3).map(c => {
                const meta = CONTRACT_STATUS_META[c.status]
                return (
                  <li key={c.id} className="innov-dash-list__item">
                    <div>
                      <div className="innov-dash-list__name">{c.title}</div>
                      <div className="innov-dash-list__meta">
                        {c.contractNumber} · {c.clientName} · {c.currency}{' '}
                        {c.amount.toLocaleString('es-AR')}
                      </div>
                    </div>
                    <Badge label={meta.label} variant={meta.variant} />
                  </li>
                )
              })}
              {recentActivity.slice(0, 3).map(ev => (
                <li key={ev.id} className="innov-dash-list__item">
                  <div>
                    <div className="innov-dash-list__name">{ev.label}</div>
                    <div className="innov-dash-list__meta">
                      {ev.detail} {ev.at ? `· ${ev.at}` : ''}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

const DistributorDashboard: FC = () => {
  const { data, isLoading, error, refetch } = useDashboard()

  if (error) {
    return (
      <div className="dashboard-error" role="alert">
        <div className="dashboard-error__content">
          <div className="dashboard-error__icon" aria-hidden="true">
            <svg
              width="48"
              height="48"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M12 8v4M12 16h.01"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <h2 className="dashboard-error__title">Error al cargar el Dashboard</h2>
          <p className="dashboard-error__message">{error}</p>
          <button id="dashboard-retry-btn" className="dashboard-error__retry" onClick={refetch}>
            Reintentar
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="dashboard page-enter">
      <section className="dashboard__section" aria-label="Metricas clave">
        <KpiGrid metrics={data?.kpis ?? []} isLoading={isLoading} />
      </section>

      <div className="dashboard__charts-row">
        <div className="dashboard__chart-main">
          <Suspense fallback={<SkeletonLoader height="24rem" />}>
            <SalesChart data={data?.salesSeries ?? []} isLoading={isLoading} />
          </Suspense>
        </div>
        <div className="dashboard__chart-side">
          <Suspense fallback={<SkeletonLoader height="24rem" />}>
            <TopProductsChart products={data?.topProducts ?? []} isLoading={isLoading} />
          </Suspense>
        </div>
      </div>

      <section className="dashboard__section" aria-label="Pedidos recientes">
        <RecentOrdersTable orders={data?.recentOrders ?? []} isLoading={isLoading} />
      </section>

      <DashboardAggregatesSection />
    </div>
  )
}

export const DashboardPage: FC = () => {
  if (!ENABLED_MODULES.orders) {
    return <InnovDayOneDashboard />
  }
  return <DistributorDashboard />
}

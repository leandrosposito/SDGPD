import { useState, type FC } from 'react'
import {
  ArrowUpRight,
  FileText,
  FolderGit2,
  MapPin,
  MessageSquareText,
  Target,
  Users,
} from 'lucide-react'
import type { ClientAccount } from '@/shared/types/client.types'
import type { InteractionType } from '@/shared/types/clientCrm.types'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import { listOpportunities } from '@/modules/opportunities/api/opportunities.store'
import { listProjects } from '@/modules/projects/api/projects.store'
import { listQuotes } from '@/modules/quotes/api/quotes.store'
import { getClientCrmProfile } from '../api/clientCrm.store'

interface ClientPortfolioViewProps {
  clients: ClientAccount[]
  onViewClient: (client: ClientAccount) => void
}

type LifecycleStage = 'prospecting' | 'meeting' | 'proposal' | 'negotiation' | 'active' | 'closed'
type LifecycleFilter = LifecycleStage | 'all'

const LIFECYCLE_META: Record<LifecycleStage, { label: string; filterLabel: string }> = {
  prospecting: { label: 'Prospección', filterLabel: 'En prospección' },
  meeting: { label: 'Reunión', filterLabel: 'En reunión' },
  proposal: { label: 'Propuesta', filterLabel: 'Con propuesta' },
  negotiation: { label: 'Negociación', filterLabel: 'En negociación' },
  active: { label: 'Cliente activo', filterLabel: 'Clientes activos' },
  closed: { label: 'Cerrado', filterLabel: 'Cerrados' },
}

const INTERACTION_LABELS: Record<InteractionType, string> = {
  call: 'Llamada',
  meeting: 'Reunión',
  email: 'Email',
  whatsapp: 'WhatsApp',
  note: 'Nota',
}

function formatDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return 'Sin fecha'
  return new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' }).format(
    new Date(year, month - 1, day)
  )
}

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('')
}

function getLifecycleStage(
  client: ClientAccount,
  opportunities: ReturnType<typeof listOpportunities>,
  quotes: ReturnType<typeof listQuotes>,
  contracts: ReturnType<typeof listContracts>,
  projects: ReturnType<typeof listProjects>
): LifecycleStage {
  const belongsToClient = (record: { clientId: string; clientName: string }) =>
    record.clientId === client.id || record.clientName === client.clientName

  const hasActiveDelivery = projects.some(
    project => belongsToClient(project) && project.status !== 'cancelled'
  )
  const hasActiveContract = contracts.some(
    contract =>
      belongsToClient(contract) && (contract.status === 'signed' || contract.status === 'active')
  )
  if (hasActiveDelivery || hasActiveContract) return 'active'

  const latestOpportunity = opportunities
    .filter(belongsToClient)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  if (latestOpportunity?.stage === 'ganado') return 'active'
  if (latestOpportunity?.stage === 'perdido') return 'closed'
  if (latestOpportunity?.stage === 'negociacion') return 'negotiation'

  const clientQuotes = quotes.filter(belongsToClient)
  if (clientQuotes.some(quote => quote.status === 'approved')) return 'negotiation'

  const hasPendingProposal = clientQuotes.some(
    quote => quote.status === 'draft' || quote.status === 'sent' || quote.status === 'viewed'
  )
  if (
    latestOpportunity?.stage === 'presupuesto_solicitado' ||
    latestOpportunity?.stage === 'presupuesto_enviado' ||
    hasPendingProposal
  ) {
    return 'proposal'
  }
  if (
    latestOpportunity?.stage === 'reunion_pendiente' ||
    latestOpportunity?.stage === 'reunion_realizada'
  ) {
    return 'meeting'
  }
  return 'prospecting'
}

export const ClientPortfolioView: FC<ClientPortfolioViewProps> = ({ clients, onViewClient }) => {
  const [selectedStage, setSelectedStage] = useState<LifecycleFilter>('all')
  const [selectedCategory, setSelectedCategory] = useState('')
  const opportunities = listOpportunities()
  const quotes = listQuotes()
  const contracts = listContracts()
  const projects = listProjects()
  const portfolio = clients.map(client => {
    const crm = getClientCrmProfile(client.id)
    const lastInteraction = crm.interactions[0]
    const lifecycleStage = getLifecycleStage(client, opportunities, quotes, contracts, projects)
    return { client, crm, lastInteraction, lifecycleStage }
  })

  const categories = [
    ...new Set(portfolio.map(({ client }) => client.businessCategory.trim() || 'Sin rubro')),
  ].sort((a, b) => a.localeCompare(b, 'es'))
  const stageCounts: Record<LifecycleStage, number> = {
    prospecting: 0,
    meeting: 0,
    proposal: 0,
    negotiation: 0,
    active: 0,
    closed: 0,
  }
  portfolio.forEach(({ lifecycleStage }) => {
    stageCounts[lifecycleStage] += 1
  })

  const visibleClients = portfolio.filter(
    ({ client, lifecycleStage }) =>
      (selectedStage === 'all' || lifecycleStage === selectedStage) &&
      (!selectedCategory || (client.businessCategory.trim() || 'Sin rubro') === selectedCategory)
  )
  const activityCount = portfolio.reduce((total, { crm }) => total + crm.interactions.length, 0)

  return (
    <section className="client-portfolio" aria-labelledby="client-portfolio-title">
      <header className="client-portfolio__intro">
        <div>
          <span className="client-portfolio__eyebrow">RELACIONES COMERCIALES</span>
          <h3 id="client-portfolio-title">Cartera de clientes</h3>
          <p>Seguimiento, actividad reciente y próximos pasos en una sola vista.</p>
        </div>
        <div className="client-portfolio__live">
          <span aria-hidden="true" />
          Seguimiento comercial
        </div>
      </header>

      <div className="client-portfolio__metrics" aria-label="Resumen de la cartera">
        <article className="client-portfolio__metric">
          <span className="client-portfolio__metric-icon">
            <Users size={17} aria-hidden="true" />
          </span>
          <div>
            <span>Clientes en cartera</span>
            <strong>{portfolio.length}</strong>
          </div>
        </article>
        <article className="client-portfolio__metric">
          <span className="client-portfolio__metric-icon client-portfolio__metric-icon--proposal">
            <FileText size={17} aria-hidden="true" />
          </span>
          <div>
            <span>Con propuesta</span>
            <strong>{stageCounts.proposal}</strong>
          </div>
        </article>
        <article className="client-portfolio__metric">
          <span className="client-portfolio__metric-icon client-portfolio__metric-icon--negotiation">
            <Target size={17} aria-hidden="true" />
          </span>
          <div>
            <span>En negociación</span>
            <strong>{stageCounts.negotiation}</strong>
          </div>
        </article>
        <article className="client-portfolio__metric">
          <span className="client-portfolio__metric-icon client-portfolio__metric-icon--active">
            <FolderGit2 size={17} aria-hidden="true" />
          </span>
          <div>
            <span>Clientes activos</span>
            <strong>{stageCounts.active}</strong>
          </div>
        </article>
      </div>

      <div className="client-portfolio__segments">
        <div className="client-portfolio__segments-heading">
          <div>
            <h4>Etapa comercial</h4>
            <p>Filtrá la cartera por avance y priorizá el siguiente paso de cada relación.</p>
          </div>
          <label className="client-portfolio__category-filter">
            <span>Rubro</span>
            <select
              className="client-filters__select"
              value={selectedCategory}
              onChange={event => setSelectedCategory(event.target.value)}
              aria-label="Filtrar por rubro"
            >
              <option value="">Todos los rubros</option>
              {categories.map(category => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div
          className="client-portfolio__segment-list"
          role="group"
          aria-label="Filtrar por etapa comercial"
        >
          <button
            type="button"
            className={`client-portfolio__segment ${selectedStage === 'all' ? 'is-active' : ''}`}
            aria-pressed={selectedStage === 'all'}
            onClick={() => setSelectedStage('all')}
          >
            Toda la cartera <span>{portfolio.length}</span>
          </button>
          {(Object.keys(LIFECYCLE_META) as LifecycleStage[])
            .filter(stage => stageCounts[stage] > 0)
            .map(stage => (
              <button
                type="button"
                key={stage}
                className={`client-portfolio__segment client-portfolio__segment--${stage} ${selectedStage === stage ? 'is-active' : ''}`}
                aria-pressed={selectedStage === stage}
                onClick={() => setSelectedStage(stage)}
              >
                {LIFECYCLE_META[stage].filterLabel} <span>{stageCounts[stage]}</span>
              </button>
            ))}
        </div>
        <p className="client-portfolio__result-count">
          {visibleClients.length} {visibleClients.length === 1 ? 'cliente' : 'clientes'} en esta
          vista
        </p>
      </div>

      <div className="client-portfolio__cards">
        {visibleClients.map(({ client, crm, lastInteraction, lifecycleStage }) => (
          <article className="client-portfolio-card" key={client.id}>
            <div className="client-portfolio-card__top">
              <div className="client-portfolio-card__identity">
                <span className="client-portfolio-card__avatar">{initials(client.clientName)}</span>
                <div>
                  <h4>{client.clientName}</h4>
                  <span>{client.businessCategory || 'Sin rubro'}</span>
                </div>
              </div>
              <div className="client-portfolio-card__flags">
                <span
                  className={`client-portfolio-card__stage client-portfolio-card__stage--${lifecycleStage}`}
                >
                  {LIFECYCLE_META[lifecycleStage].label}
                </span>
                <span
                  className={`client-portfolio-card__status ${client.isActive ? 'is-active' : 'is-inactive'}`}
                >
                  {client.isActive ? 'Cuenta activa' : 'Inactiva'}
                </span>
              </div>
            </div>

            <div className="client-portfolio-card__meta">
              <span>
                <MapPin size={14} aria-hidden="true" />
                {[crm.city, crm.province].filter(Boolean).join(', ') || 'Ubicación por completar'}
              </span>
              <span>
                <Users size={14} aria-hidden="true" />
                {client.sellerName}
              </span>
            </div>

            <div className="client-portfolio-card__follow-up">
              <div>
                <span>PRÓXIMO PASO</span>
                {crm.nextFollowUpDate && <time>{formatDate(crm.nextFollowUpDate)}</time>}
              </div>
              <p>{crm.nextFollowUpNote || 'Definir próxima acción comercial'}</p>
            </div>

            <div className="client-portfolio-card__activity">
              <span className="client-portfolio-card__activity-label">ACTIVIDAD RECIENTE</span>
              {lastInteraction ? (
                <>
                  <div className="client-portfolio-card__activity-meta">
                    <span>{INTERACTION_LABELS[lastInteraction.type]}</span>
                    <time>{formatDate(lastInteraction.date)}</time>
                  </div>
                  <p>{lastInteraction.summary}</p>
                </>
              ) : (
                <p className="client-portfolio-card__empty">Sin interacciones registradas.</p>
              )}
            </div>

            <button
              type="button"
              className="client-portfolio-card__open"
              onClick={() => onViewClient(client)}
            >
              Abrir ficha y actividad <ArrowUpRight size={15} aria-hidden="true" />
            </button>
          </article>
        ))}
        {visibleClients.length === 0 && (
          <p className="client-portfolio__empty">
            No hay clientes en este rubro con los filtros actuales.
          </p>
        )}
      </div>
      <div className="client-portfolio__activity-summary" aria-label="Resumen de actividad">
        <MessageSquareText size={15} aria-hidden="true" />
        {activityCount} interacciones registradas en la cartera.
      </div>
    </section>
  )
}

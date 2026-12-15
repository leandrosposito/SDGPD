import { useMemo, useState, type FC } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { Modal } from '@/shared/components/ui/Modal'
import { listClients } from '@/modules/clients/api/clients.store'
import { listAllClientCrmProfiles } from '@/modules/clients/api/clientCrm.store'
import { listOpportunities } from '@/modules/opportunities/api/opportunities.store'
import { listQuotes } from '@/modules/quotes/api/quotes.store'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import { listProjects } from '@/modules/projects/api/projects.store'
import { listTasks } from '@/modules/tasks/api/tasks.store'
import { listDocuments } from '@/modules/documents/api/documents.store'

interface SearchHit {
  id: string
  module: string
  title: string
  subtitle: string
  route: string
}

interface GlobalSearchModalProps {
  isOpen: boolean
  initialQuery?: string
  onClose: () => void
}

const GlobalSearchModalInner: FC<Omit<GlobalSearchModalProps, 'isOpen'>> = ({
  initialQuery = '',
  onClose,
}) => {
  const navigate = useNavigate()
  const [query, setQuery] = useState(initialQuery)

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase()
    const hits: SearchHit[] = []

    const clients = listClients()
    for (const c of clients) {
      if (
        !q ||
        [c.clientName, c.cuit, c.email, c.phone, c.businessCategory].join(' ').toLowerCase().includes(q)
      ) {
        hits.push({
          id: `cli-${c.id}`,
          module: 'Clientes',
          title: c.clientName,
          subtitle: `${c.cuit} · ${c.email || c.phone || 'Cliente'}`,
          route: '/clientes',
        })
      }
    }

    const crmProfiles = listAllClientCrmProfiles()
    for (const crm of crmProfiles) {
      const parentClient = clients.find(c => c.id === crm.clientId)
      for (const cnt of crm.contacts) {
        if (!q || [cnt.name, cnt.role, cnt.email, cnt.phone, cnt.whatsapp].join(' ').toLowerCase().includes(q)) {
          hits.push({
            id: `cnt-${cnt.id}`,
            module: 'Contactos CRM',
            title: cnt.name,
            subtitle: `${cnt.role} · ${parentClient?.clientName ?? 'Cliente'}`,
            route: '/clientes',
          })
        }
      }
    }

    for (const o of listOpportunities()) {
      if (!q || [o.code, o.title, o.clientName, o.requestedService, o.nextAction].join(' ').toLowerCase().includes(q)) {
        hits.push({
          id: `opp-${o.id}`,
          module: 'Oportunidades',
          title: `${o.code} · ${o.title}`,
          subtitle: `${o.clientName} · ${o.currency} ${o.estimatedAmount.toLocaleString('es-AR')}`,
          route: '/oportunidades',
        })
      }
    }

    for (const qt of listQuotes()) {
      if (!q || [qt.quoteNumber, qt.description, qt.clientName].join(' ').toLowerCase().includes(q)) {
        hits.push({
          id: `qt-${qt.id}`,
          module: 'Presupuestos',
          title: `${qt.quoteNumber} · ${qt.description || qt.clientName}`,
          subtitle: `${qt.clientName} · ${qt.currency} ${qt.total.toLocaleString('es-AR')}`,
          route: '/presupuestos',
        })
      }
    }

    for (const ct of listContracts()) {
      if (!q || [ct.contractNumber, ct.title, ct.clientName].join(' ').toLowerCase().includes(q)) {
        hits.push({
          id: `ctr-${ct.id}`,
          module: 'Contratos',
          title: `${ct.contractNumber} · ${ct.title}`,
          subtitle: `${ct.clientName} · ${ct.currency} ${ct.amount.toLocaleString('es-AR')}`,
          route: '/contratos',
        })
      }
    }

    for (const pr of listProjects()) {
      if (!q || [pr.code, pr.name, pr.clientName, pr.stack].join(' ').toLowerCase().includes(q)) {
        hits.push({
          id: `prj-${pr.id}`,
          module: 'Proyectos',
          title: `${pr.code} · ${pr.name}`,
          subtitle: `${pr.clientName} · ${pr.progress}% avance`,
          route: '/proyectos',
        })
      }
    }

    for (const tk of listTasks()) {
      if (!q || [tk.code, tk.title, tk.clientName ?? '', tk.assignee].join(' ').toLowerCase().includes(q)) {
        hits.push({
          id: `tsk-${tk.id}`,
          module: 'Tareas',
          title: `${tk.code} · ${tk.title}`,
          subtitle: `${tk.assignee} · Vence ${tk.dueDate || '-'}`,
          route: '/tareas',
        })
      }
    }

    for (const doc of listDocuments()) {
      if (!q || [doc.code, doc.title, doc.fileName, doc.entityLabel ?? ''].join(' ').toLowerCase().includes(q)) {
        hits.push({
          id: `doc-${doc.id}`,
          module: 'Documentos',
          title: `${doc.code} · ${doc.title}`,
          subtitle: `${doc.fileName} · v${doc.currentVersion}`,
          route: '/documentos',
        })
      }
    }

    const groups = new Map<string, SearchHit[]>()
    for (const hit of hits.slice(0, 32)) {
      const list = groups.get(hit.module) ?? []
      list.push(hit)
      groups.set(hit.module, list)
    }
    return Array.from(groups.entries())
  }, [query])

  function handleSelect(route: string) {
    onClose()
    navigate(route)
  }

  return (
    <Modal isOpen onClose={onClose} title="Buscador Global (Ctrl + K)" size="md">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--space-2)',
            padding: '0 var(--space-3)',
            background: 'var(--color-bg-base)',
            border: '0.0625rem solid var(--color-border-strong)',
            borderRadius: 'var(--radius-md)',
          }}
        >
          <Search size={16} color="var(--color-text-tertiary)" />
          <input
            type="search"
            autoFocus
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              padding: '0.65rem 0',
              color: 'var(--color-text-primary)',
              outline: 'none',
              fontSize: 'var(--font-size-sm)',
            }}
            placeholder="Buscar clientes, contactos, oportunidades, PRE-001, CTR-001, proyectos, tareas o documentos..."
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>

        {grouped.length === 0 ? (
          <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-tertiary)', textAlign: 'center', padding: 'var(--space-4)' }}>
            No se encontraron resultados para "{query}".
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', maxHeight: '24rem', overflowY: 'auto' }}>
            {grouped.map(([moduleName, items]) => (
              <div key={moduleName} style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-accent-light)' }}>
                  {moduleName} ({items.length})
                </div>
                {items.map(hit => (
                  <button
                    key={hit.id}
                    type="button"
                    onClick={() => handleSelect(hit.route)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      textAlign: 'left',
                      padding: '0.55rem 0.75rem',
                      background: 'var(--color-bg-base)',
                      border: '0.0625rem solid var(--color-border)',
                      borderRadius: 'var(--radius-md)',
                      cursor: 'pointer',
                      color: 'var(--color-text-primary)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600 }}>{hit.title}</div>
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                        {hit.subtitle}
                      </div>
                    </div>
                    <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-accent-light)' }}>
                      Ir →
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

export const GlobalSearchModal: FC<GlobalSearchModalProps> = ({
  isOpen,
  initialQuery,
  onClose,
}) => {
  if (!isOpen) return null
  return <GlobalSearchModalInner key={initialQuery ?? 'open'} initialQuery={initialQuery} onClose={onClose} />
}

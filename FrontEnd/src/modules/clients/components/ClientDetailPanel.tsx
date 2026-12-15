import { useState, type FC, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Trash2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { SidePanel } from '@/shared/components/ui/SidePanel'
import { Badge } from '@/shared/components/ui/Badge'
import { useSessionStore } from '@/shared/state/useSessionStore'
import type { ClientAccount } from '@/shared/types/client.types'
import type { ClientCrmProfile, InteractionType } from '@/shared/types/clientCrm.types'
import {
  addClientContact,
  addClientInteraction,
  getClientCrmProfile,
  removeClientContact,
  saveClientCrmMeta,
} from '../api/clientCrm.store'
import { listOpportunities } from '@/modules/opportunities/api/opportunities.store'
import { OPPORTUNITY_STAGE_META } from '@/modules/opportunities/opportunityStatusLabels'
import { listQuotes } from '@/modules/quotes/api/quotes.store'
import { QUOTE_STATUS_META } from '@/modules/quotes/quoteStatusLabels'
import { listProjects } from '@/modules/projects/api/projects.store'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import { listAllCashTransactionsSnapshot } from '@/modules/cash/api/cash.service'
import { formatCashAmount, resolveTxCurrency } from '@/modules/cash/api/cashCalculations'
import { PROJECT_STATUS_META } from '@/modules/projects/projectStatusLabels'
import { CONTRACT_STATUS_META } from '@/modules/contracts/contractStatusLabels'
import '@/shared/components/ui/ModalForm.css'

interface ClientDetailPanelProps {
  client: ClientAccount | null
  isOpen: boolean
  onClose: () => void
  onEdit: (client: ClientAccount) => void
}

const INTERACTION_LABELS: Record<InteractionType, string> = {
  call: 'Llamada',
  meeting: 'Reunión',
  email: 'Email',
  whatsapp: 'WhatsApp',
  note: 'Nota interna',
}

const ClientDetailPanelInner: FC<{
  client: ClientAccount
  isOpen: boolean
  onClose: () => void
  onEdit: (client: ClientAccount) => void
}> = ({ client, isOpen, onClose, onEdit }) => {
  const actorName = useSessionStore(s => s.session?.fullName ?? 'INNOV')
  const [crm, setCrm] = useState<ClientCrmProfile>(() => getClientCrmProfile(client.id))

  // CRM Meta form state
  const [editingMeta, setEditingMeta] = useState(false)
  const [whatsapp, setWhatsapp] = useState(crm.whatsapp)
  const [website, setWebsite] = useState(crm.website)
  const [city, setCity] = useState(crm.city)
  const [province, setProvince] = useState(crm.province)
  const [nextFollowUpDate, setNextFollowUpDate] = useState(crm.nextFollowUpDate)
  const [nextFollowUpNote, setNextFollowUpNote] = useState(crm.nextFollowUpNote)

  // Contact form state
  const [showContactForm, setShowContactForm] = useState(false)
  const [contactName, setContactName] = useState('')
  const [contactRole, setContactRole] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [contactWhatsapp, setContactWhatsapp] = useState('')
  const [contactPrimary, setContactPrimary] = useState(false)

  // Interaction form state
  const [interactionType, setInteractionType] = useState<InteractionType>('call')
  const [interactionSummary, setInteractionSummary] = useState('')

  const clientOpportunities = listOpportunities().filter(
    o => o.clientId === client.id || o.clientName === client.clientName
  )
  const clientQuotes = listQuotes().filter(
    q => q.clientId === client.id || q.clientName === client.clientName
  )
  const clientProjects = listProjects().filter(
    p => p.clientId === client.id || p.clientName === client.clientName
  )
  const clientContracts = listContracts().filter(
    c => c.clientId === client.id || c.clientName === client.clientName
  )
  const clientPayments = listAllCashTransactionsSnapshot().filter(
    t => (t.clientId === client.id || t.entity === client.clientName) && t.status !== 'voided'
  )

  const collectedByCurrency = clientPayments
    .filter(t => t.type === 'income')
    .reduce<Record<'ARS' | 'USD', number>>(
      (acc, t) => {
        const cur = resolveTxCurrency(t)
        acc[cur] += t.amount
        return acc
      },
      { ARS: 0, USD: 0 }
    )
  const collectedParts = (['ARS', 'USD'] as const)
    .filter(cur => collectedByCurrency[cur] > 0)
    .map(cur => formatCashAmount(collectedByCurrency[cur], cur))
  const collectedSummary = collectedParts.length > 0 ? collectedParts.join(' + ') : '$0'

  const contractedByCurrency = clientContracts
    .filter(c => c.status !== 'cancelled')
    .reduce<Record<string, number>>((acc, c) => {
      acc[c.currency] = (acc[c.currency] ?? 0) + c.amount
      return acc
    }, {})

  function handleSaveCrmMeta(e: FormEvent) {
    e.preventDefault()
    const updated = saveClientCrmMeta(client.id, {
      whatsapp: whatsapp.trim(),
      website: website.trim(),
      city: city.trim(),
      province: province.trim(),
      nextFollowUpDate,
      nextFollowUpNote: nextFollowUpNote.trim(),
    })
    setCrm(updated)
    setEditingMeta(false)
    toast.success('Seguimiento y datos CRM actualizados.')
  }

  function handleAddContact(e: FormEvent) {
    e.preventDefault()
    if (!contactName.trim()) {
      toast.error('Ingresá el nombre del contacto.')
      return
    }
    const updated = addClientContact(client.id, {
      name: contactName.trim(),
      role: contactRole.trim() || 'Contacto',
      email: contactEmail.trim(),
      phone: contactPhone.trim(),
      whatsapp: contactWhatsapp.trim(),
      isPrimary: contactPrimary,
    })
    setCrm(updated)
    setContactName('')
    setContactRole('')
    setContactEmail('')
    setContactPhone('')
    setContactWhatsapp('')
    setContactPrimary(false)
    setShowContactForm(false)
    toast.success('Contacto agregado al cliente.')
  }

  function handleRemoveContact(contactId: string) {
    const updated = removeClientContact(client.id, contactId)
    setCrm(updated)
    toast.success('Contacto eliminado.')
  }

  function handleAddInteraction(e: FormEvent) {
    e.preventDefault()
    if (!interactionSummary.trim()) {
      toast.error('Escribí un resumen de la interacción.')
      return
    }
    const updated = addClientInteraction(client.id, interactionType, interactionSummary, actorName)
    setCrm(updated)
    setInteractionSummary('')
    toast.success('Interacción registrada.')
  }

  return (
    <SidePanel
      isOpen={isOpen}
      onClose={onClose}
      title={client.clientName}
      subtitle={`${client.cuit} · ${client.businessCategory || 'Cliente'}`}
      headerActions={
        <button
          type="button"
          className="client-modal-btn client-modal-btn--outline"
          style={{ height: '2rem', padding: '0 0.75rem', fontSize: '0.75rem' }}
          onClick={() => onEdit(client)}
        >
          Editar datos
        </button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Badge
            label={client.isActive ? 'Cliente Activo' : 'Inactivo'}
            variant={client.isActive ? 'success' : 'danger'}
          />
          <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
            Responsable: {client.sellerName}
          </span>
        </div>

        {/* Datos de contacto y fiscales */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 'var(--space-3)',
          }}
        >
          <div
            style={{
              background: 'var(--color-bg-base)',
              border: '0.0625rem solid var(--color-border)',
              borderRadius: 'var(--radius-md)',
              padding: 'var(--space-3)',
            }}
          >
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              EMAIL
            </div>
            <div style={{ fontSize: 'var(--font-size-sm)', marginTop: '0.2rem' }}>
              {client.email || 'Sin email'}
            </div>
          </div>

          <div
            style={{
              background: 'var(--color-bg-base)',
              border: '0.0625rem solid var(--color-border)',
              borderRadius: 'var(--radius-md)',
              padding: 'var(--space-3)',
            }}
          >
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              TELÉFONO / WHATSAPP
            </div>
            <div style={{ fontSize: 'var(--font-size-sm)', marginTop: '0.2rem' }}>
              {client.phone || 'Sin teléfono'}
              {crm.whatsapp ? ` · WA: ${crm.whatsapp}` : ''}
            </div>
          </div>

          <div
            style={{
              background: 'var(--color-bg-base)',
              border: '0.0625rem solid var(--color-border)',
              borderRadius: 'var(--radius-md)',
              padding: 'var(--space-3)',
            }}
          >
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              CONDICIÓN IVA / PAGO
            </div>
            <div style={{ fontSize: 'var(--font-size-sm)', marginTop: '0.2rem' }}>
              {client.ivaCondition} · {client.saleCondition}
            </div>
          </div>

          <div
            style={{
              background: 'var(--color-bg-base)',
              border: '0.0625rem solid var(--color-border)',
              borderRadius: 'var(--radius-md)',
              padding: 'var(--space-3)',
            }}
          >
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              DOMICILIO / CIUDAD
            </div>
            <div style={{ fontSize: 'var(--font-size-sm)', marginTop: '0.2rem' }}>
              {[client.address, crm.city, crm.province].filter(Boolean).join(', ') ||
                'Sin especificar'}
            </div>
          </div>
        </div>

        {/* CRM extendido & próximo seguimiento */}
        <div
          style={{
            background: 'var(--color-bg-base)',
            border: '0.0625rem solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-3)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 'var(--space-2)',
            }}
          >
            <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              CRM Y PRÓXIMO SEGUIMIENTO
            </span>
            <button
              type="button"
              className="innov-row-btn"
              onClick={() => setEditingMeta(prev => !prev)}
            >
              {editingMeta ? 'Cerrar' : 'Configurar CRM'}
            </button>
          </div>

          {editingMeta ? (
            <form
              onSubmit={handleSaveCrmMeta}
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}
            >
              <div className="client-form-grid">
                <input
                  type="text"
                  className="client-form-input"
                  placeholder="WhatsApp comercial"
                  value={whatsapp}
                  onChange={e => setWhatsapp(e.target.value)}
                />
                <input
                  type="url"
                  className="client-form-input"
                  placeholder="Sitio web (https://...)"
                  value={website}
                  onChange={e => setWebsite(e.target.value)}
                />
                <input
                  type="text"
                  className="client-form-input"
                  placeholder="Ciudad"
                  value={city}
                  onChange={e => setCity(e.target.value)}
                />
                <input
                  type="text"
                  className="client-form-input"
                  placeholder="Provincia"
                  value={province}
                  onChange={e => setProvince(e.target.value)}
                />
                <input
                  type="date"
                  className="client-form-input"
                  value={nextFollowUpDate}
                  onChange={e => setNextFollowUpDate(e.target.value)}
                />
                <input
                  type="text"
                  className="client-form-input"
                  placeholder="Próxima acción comercial"
                  value={nextFollowUpNote}
                  onChange={e => setNextFollowUpNote(e.target.value)}
                />
              </div>
              <button
                type="submit"
                className="client-modal-btn client-modal-btn--primary"
                style={{ alignSelf: 'flex-end', height: '2rem', padding: '0 0.75rem' }}
              >
                Guardar CRM
              </button>
            </form>
          ) : (
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
              {crm.website && (
                <div>
                  Web:{' '}
                  <a href={crm.website} target="_blank" rel="noreferrer" className="innov-detail-link">
                    {crm.website}
                  </a>
                </div>
              )}
              <div>
                Próximo seguimiento:{' '}
                <strong>{crm.nextFollowUpDate || 'Sin fecha'}</strong>
                {crm.nextFollowUpNote ? ` — ${crm.nextFollowUpNote}` : ''}
              </div>
            </div>
          )}
        </div>

        {client.notes && (
          <div
            style={{
              background: 'var(--color-bg-base)',
              border: '0.0625rem solid var(--color-border)',
              borderRadius: 'var(--radius-md)',
              padding: 'var(--space-3)',
            }}
          >
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              NOTAS INTERNAS
            </div>
            <div
              style={{
                fontSize: 'var(--font-size-sm)',
                color: 'var(--color-text-secondary)',
                marginTop: '0.25rem',
              }}
            >
              {client.notes}
            </div>
          </div>
        )}

        {/* Resumen financiero */}
        <div
          style={{
            background: 'var(--color-bg-base)',
            border: '0.0625rem solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-4)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 'var(--space-3)',
          }}
        >
          <div>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              CONTRATADO
            </div>
            <div style={{ fontSize: 'var(--font-size-md)', fontWeight: 'var(--font-weight-bold)' }}>
              {Object.keys(contractedByCurrency).length === 0
                ? '$0'
                : Object.entries(contractedByCurrency)
                    .map(([cur, val]) => `${cur} ${val.toLocaleString('es-AR')}`)
                    .join(' + ')}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              COBRADO EN CAJA
            </div>
            <div
              style={{
                fontSize: 'var(--font-size-md)',
                fontWeight: 'var(--font-weight-bold)',
                color: 'var(--color-success)',
              }}
            >
              {collectedSummary}
            </div>
          </div>
        </div>

        {/* Múltiples Contactos */}
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 'var(--space-2)',
            }}
          >
            <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-semibold)' }}>
              Contactos ({crm.contacts.length})
            </h4>
            <button
              type="button"
              className="innov-row-btn"
              onClick={() => setShowContactForm(prev => !prev)}
            >
              <UserPlus size={13} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
              {showContactForm ? 'Cancelar' : 'Agregar contacto'}
            </button>
          </div>

          {showContactForm && (
            <form
              onSubmit={handleAddContact}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--space-2)',
                padding: 'var(--space-3)',
                marginBottom: 'var(--space-2)',
                background: 'var(--color-bg-base)',
                border: '0.0625rem solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
              }}
            >
              <div className="client-form-grid">
                <input
                  type="text"
                  className="client-form-input"
                  placeholder="Nombre y apellido *"
                  value={contactName}
                  onChange={e => setContactName(e.target.value)}
                />
                <input
                  type="text"
                  className="client-form-input"
                  placeholder="Cargo / Rol"
                  value={contactRole}
                  onChange={e => setContactRole(e.target.value)}
                />
                <input
                  type="email"
                  className="client-form-input"
                  placeholder="Email"
                  value={contactEmail}
                  onChange={e => setContactEmail(e.target.value)}
                />
                <input
                  type="text"
                  className="client-form-input"
                  placeholder="Teléfono / WhatsApp"
                  value={contactWhatsapp || contactPhone}
                  onChange={e => {
                    setContactPhone(e.target.value)
                    setContactWhatsapp(e.target.value)
                  }}
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.75rem' }}>
                <input
                  type="checkbox"
                  checked={contactPrimary}
                  onChange={e => setContactPrimary(e.target.checked)}
                />
                Marcar como contacto principal
              </label>
              <button
                type="submit"
                className="client-modal-btn client-modal-btn--primary"
                style={{ alignSelf: 'flex-end', height: '2rem', padding: '0 0.75rem' }}
              >
                Guardar contacto
              </button>
            </form>
          )}

          {crm.contacts.length === 0 ? (
            <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              Sin contactos secundarios registrados todavía.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {crm.contacts.map(c => (
                <div
                  key={c.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: 'var(--space-3)',
                    background: 'var(--color-bg-base)',
                    border: '0.0625rem solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-medium)' }}>
                      {c.name} {c.isPrimary ? '★' : ''} · {c.role}
                    </div>
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                      {[c.email, c.phone || c.whatsapp].filter(Boolean).join(' · ') || 'Sin datos'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="innov-row-btn"
                    aria-label="Eliminar contacto"
                    onClick={() => handleRemoveContact(c.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Historial de Interacciones */}
        <div>
          <h4
            style={{
              fontSize: 'var(--font-size-sm)',
              fontWeight: 'var(--font-weight-semibold)',
              marginBottom: 'var(--space-2)',
            }}
          >
            Interacciones y Seguimientos ({crm.interactions.length})
          </h4>
          <form
            onSubmit={handleAddInteraction}
            style={{
              display: 'flex',
              gap: 'var(--space-2)',
              flexWrap: 'wrap',
              marginBottom: 'var(--space-2)',
            }}
          >
            <select
              className="innov-filters-bar__select"
              value={interactionType}
              onChange={e => setInteractionType(e.target.value as InteractionType)}
            >
              {Object.entries(INTERACTION_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="client-form-input"
              style={{ flex: 1, minWidth: '10rem', height: '2.25rem' }}
              placeholder="Registrar llamada, reunión o nota..."
              value={interactionSummary}
              onChange={e => setInteractionSummary(e.target.value)}
            />
            <button
              type="submit"
              className="client-modal-btn client-modal-btn--primary"
              style={{ height: '2.25rem', padding: '0 0.75rem' }}
            >
              <Plus size={14} /> Registrar
            </button>
          </form>

          {crm.interactions.length === 0 ? (
            <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              Sin interacciones registradas todavía.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {crm.interactions.map(item => (
                <div
                  key={item.id}
                  style={{
                    padding: 'var(--space-2) var(--space-3)',
                    background: 'var(--color-bg-base)',
                    border: '0.0625rem solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                    {INTERACTION_LABELS[item.type]} · {new Date(item.date).toLocaleString('es-AR')} ·{' '}
                    {item.author}
                  </div>
                  <div style={{ fontSize: 'var(--font-size-sm)', marginTop: '0.15rem' }}>
                    {item.summary}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Oportunidades del cliente */}
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 'var(--space-2)',
            }}
          >
            <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-semibold)' }}>
              Oportunidades ({clientOpportunities.length})
            </h4>
            <Link
              to="/oportunidades"
              style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-accent-light)' }}
            >
              Ir a Oportunidades →
            </Link>
          </div>
          {clientOpportunities.length === 0 ? (
            <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              Sin oportunidades comerciales registradas.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {clientOpportunities.map(o => {
                const meta = OPPORTUNITY_STAGE_META[o.stage]
                return (
                  <div
                    key={o.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: 'var(--space-3)',
                      background: 'var(--color-bg-base)',
                      border: '0.0625rem solid var(--color-border)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-medium)' }}>
                        {o.title}
                      </div>
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                        {o.code} · {o.currency} {o.estimatedAmount.toLocaleString('es-AR')} ({o.probability}%)
                      </div>
                    </div>
                    <Badge label={meta.label} variant={meta.variant} />
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Presupuestos del cliente */}
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 'var(--space-2)',
            }}
          >
            <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-semibold)' }}>
              Presupuestos ({clientQuotes.length})
            </h4>
            <Link
              to="/presupuestos"
              style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-accent-light)' }}
            >
              Ir a Presupuestos →
            </Link>
          </div>
          {clientQuotes.length === 0 ? (
            <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              Sin presupuestos emitidos todavía.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {clientQuotes.map(q => {
                const meta = QUOTE_STATUS_META[q.status]
                return (
                  <div
                    key={q.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: 'var(--space-3)',
                      background: 'var(--color-bg-base)',
                      border: '0.0625rem solid var(--color-border)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-medium)' }}>
                        {q.quoteNumber} · {q.description || q.clientName}
                      </div>
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                        {q.currency} {q.total.toLocaleString('es-AR')} · Vence {q.validUntil || '-'}
                      </div>
                    </div>
                    <Badge label={meta.label} variant={meta.variant} />
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Proyectos del cliente */}
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 'var(--space-2)',
            }}
          >
            <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-semibold)' }}>
              Proyectos ({clientProjects.length})
            </h4>
            <Link
              to="/proyectos"
              style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-accent-light)' }}
            >
              Ir a Proyectos →
            </Link>
          </div>
          {clientProjects.length === 0 ? (
            <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              Este cliente todavía no tiene proyectos vinculados.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {clientProjects.map(p => {
                const meta = PROJECT_STATUS_META[p.status]
                return (
                  <div
                    key={p.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: 'var(--space-3)',
                      background: 'var(--color-bg-base)',
                      border: '0.0625rem solid var(--color-border)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-medium)' }}>
                        {p.name}
                      </div>
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                        {p.code} · {p.progress}% avance · {p.license}
                      </div>
                    </div>
                    <Badge label={meta.label} variant={meta.variant} />
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Contratos del cliente */}
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 'var(--space-2)',
            }}
          >
            <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-semibold)' }}>
              Contratos ({clientContracts.length})
            </h4>
            <Link
              to="/contratos"
              style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-accent-light)' }}
            >
              Ir a Contratos →
            </Link>
          </div>
          {clientContracts.length === 0 ? (
            <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              Todavía no hay contratos asociados.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {clientContracts.map(c => {
                const meta = CONTRACT_STATUS_META[c.status]
                return (
                  <div
                    key={c.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: 'var(--space-3)',
                      background: 'var(--color-bg-base)',
                      border: '0.0625rem solid var(--color-border)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-medium)' }}>
                        {c.title}
                      </div>
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                        {c.contractNumber} · {c.currency} {c.amount.toLocaleString('es-AR')}
                      </div>
                    </div>
                    <Badge label={meta.label} variant={meta.variant} />
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Cobros en Caja */}
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 'var(--space-2)',
            }}
          >
            <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-semibold)' }}>
              Movimientos en Caja ({clientPayments.length})
            </h4>
            <Link
              to="/caja"
              style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-accent-light)' }}
            >
              Ir a Caja →
            </Link>
          </div>
          {clientPayments.length === 0 ? (
            <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
              Sin cobros ni movimientos registrados para este cliente.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {clientPayments.map(tx => (
                <div
                  key={tx.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: 'var(--space-3)',
                    background: 'var(--color-bg-base)',
                    border: '0.0625rem solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 'var(--font-size-sm)' }}>
                      {tx.description || 'Movimiento'}
                    </div>
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                      {tx.time} {tx.linkedVoucher ? `· ${tx.linkedVoucher}` : ''}
                    </div>
                  </div>
                  <span
                    style={{
                      fontWeight: 'var(--font-weight-semibold)',
                      color: tx.type === 'income' ? 'var(--color-success)' : 'var(--color-danger)',
                    }}
                  >
                    {tx.type === 'income' ? '+' : '-'}
                    {formatCashAmount(tx.amount, resolveTxCurrency(tx))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </SidePanel>
  )
}

export const ClientDetailPanel: FC<ClientDetailPanelProps> = ({
  client,
  isOpen,
  onClose,
  onEdit,
}) => {
  if (!client) return null
  return (
    <ClientDetailPanelInner
      key={client.id}
      client={client}
      isOpen={isOpen}
      onClose={onClose}
      onEdit={onEdit}
    />
  )
}

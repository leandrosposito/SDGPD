import { type FC } from 'react'
import { Eye, Pencil } from 'lucide-react'
import type { ClientAccount } from '@/shared/types/client.types'
import { ENABLED_MODULES } from '@/shared/config/modulesConfig'

interface ClientDirectoryTableProps {
  clients: ClientAccount[]
  onViewClient?: (client: ClientAccount) => void
  onEditClient?: (client: ClientAccount) => void
}

function whatsappHref(phone: string): string | null {
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 8) return null
  return `https://wa.me/${digits}`
}

export const ClientDirectoryTable: FC<ClientDirectoryTableProps> = ({
  clients,
  onViewClient,
  onEditClient,
}) => {
  return (
    <div className="client-table-wrapper">
      <table className="client-table">
        <thead>
          <tr>
            <th>Razon Social</th>
            <th>CUIT</th>
            <th>{ENABLED_MODULES.orders ? 'Direccion' : 'Email'}</th>
            <th>{ENABLED_MODULES.orders ? 'Zona' : 'Rubro'}</th>
            <th>Telefono</th>
            <th>{ENABLED_MODULES.orders ? 'Vendedor' : 'Responsable'}</th>
            <th>Activo</th>
            <th className="text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {clients.map(client => {
            const waUrl = whatsappHref(client.phone)
            return (
              <tr key={client.id}>
                <td className="font-medium text-primary">
                  {onViewClient ? (
                    <button
                      type="button"
                      onClick={() => onViewClient(client)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'inherit',
                        font: 'inherit',
                        cursor: 'pointer',
                        padding: 0,
                        textAlign: 'left',
                      }}
                    >
                      {client.clientName}
                    </button>
                  ) : (
                    client.clientName
                  )}
                </td>
                <td className="font-mono text-xs text-tertiary">{client.cuit}</td>
                <td>{ENABLED_MODULES.orders ? client.address : client.email || '—'}</td>
                <td>
                  <span className="client-badge client-badge--neutral">
                    {ENABLED_MODULES.orders ? client.zone : client.businessCategory || 'Cliente'}
                  </span>
                </td>
                <td>{client.phone || '—'}</td>
                <td>{client.sellerName}</td>
                <td>
                  <span
                    className={`client-badge ${client.isActive ? 'client-badge--success' : 'client-badge--danger'}`}
                  >
                    {client.isActive ? 'Activo' : 'Inactivo'}
                  </span>
                </td>
                <td className="text-right">
                  <div className="client-actions-row">
                    {onViewClient && (
                      <button
                        type="button"
                        className="client-btn-icon"
                        title="Ver ficha completa"
                        aria-label={`Ver ficha de ${client.clientName}`}
                        onClick={() => onViewClient(client)}
                      >
                        <Eye size={16} aria-hidden="true" />
                      </button>
                    )}
                    {onEditClient && (
                      <button
                        type="button"
                        className="client-btn-icon"
                        title="Editar cliente"
                        aria-label={`Editar ${client.clientName}`}
                        onClick={() => onEditClient(client)}
                      >
                        <Pencil size={16} aria-hidden="true" />
                      </button>
                    )}
                    {ENABLED_MODULES.orders && (
                      <button className="client-btn-icon" title="Nuevo Pedido">
                        <svg
                          viewBox="0 0 24 24"
                          width="18"
                          height="18"
                          fill="none"
                          xmlns="http://www.w3.org/2000/svg"
                        >
                          <path
                            d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    )}
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="client-btn-icon client-btn-icon--success"
                        title="Abrir WhatsApp"
                        aria-label={`Enviar WhatsApp a ${client.clientName}`}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          width="18"
                          height="18"
                          fill="none"
                          xmlns="http://www.w3.org/2000/svg"
                        >
                          <path
                            d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </a>
                    )}
                  </div>
                </td>
              </tr>
            )
          })}
          {clients.length === 0 && (
            <tr>
              <td colSpan={8} className="text-center text-tertiary" style={{ padding: '3rem' }}>
                Todavía no tenés clientes cargados. Usá «Nuevo Cliente» para registrar el primero.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

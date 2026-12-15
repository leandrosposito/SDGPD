import { type FC } from 'react'

interface ClientGeneralTabProps {
  cuit: string
  setCuit: (val: string) => void
  razonSocial: string
  setRazonSocial: (val: string) => void
  nombreFantasia: string
  setNombreFantasia: (val: string) => void
  condicionIva: string
  setCondicionIva: (val: string) => void
  telefono: string
  setTelefono: (val: string) => void
  email: string
  setEmail: (val: string) => void
  showErrors: boolean
}

export const ClientGeneralTab: FC<ClientGeneralTabProps> = ({
  cuit,
  setCuit,
  razonSocial,
  setRazonSocial,
  nombreFantasia,
  setNombreFantasia,
  condicionIva,
  setCondicionIva,
  telefono,
  setTelefono,
  email,
  setEmail,
  showErrors,
}) => {
  return (
    <div className="client-form-grid">
      <div className="client-form-group">
        <label className="client-form-label">
          CUIT / CUIL / ID Fiscal <span className="text-danger">*</span>
        </label>
        <input
          type="text"
          className={`client-form-input ${showErrors && !cuit ? 'client-form-input--error' : ''}`}
          placeholder="Ej: 30-71234567-8"
          value={cuit}
          onChange={e => setCuit(e.target.value)}
        />
      </div>

      <div className="client-form-group">
        <label className="client-form-label">
          Razon Social / Cliente <span className="text-danger">*</span>
        </label>
        <input
          type="text"
          className={`client-form-input ${showErrors && !razonSocial ? 'client-form-input--error' : ''}`}
          placeholder="Ej: Estudio Norte S.R.L."
          value={razonSocial}
          onChange={e => setRazonSocial(e.target.value)}
        />
      </div>

      <div className="client-form-group">
        <label className="client-form-label">Nombre Comercial / Proyecto</label>
        <input
          type="text"
          className="client-form-input"
          placeholder="Ej: Marca o nombre corto"
          value={nombreFantasia}
          onChange={e => setNombreFantasia(e.target.value)}
        />
      </div>

      <div className="client-form-group">
        <label className="client-form-label">Condicion ante el IVA</label>
        <select
          className="client-form-select"
          value={condicionIva}
          onChange={e => setCondicionIva(e.target.value)}
        >
          <option value="Responsable Inscripto">Responsable Inscripto</option>
          <option value="Monotributo">Monotributo</option>
          <option value="Exento">Exento</option>
          <option value="Consumidor Final">Consumidor Final</option>
        </select>
      </div>

      <div className="client-form-group">
        <label className="client-form-label">Telefono / WhatsApp</label>
        <input
          type="text"
          className="client-form-input"
          placeholder="Ej: +54 9 11 1234-5678"
          value={telefono}
          onChange={e => setTelefono(e.target.value)}
        />
      </div>

      <div className="client-form-group">
        <label className="client-form-label">Email de contacto</label>
        <input
          type="email"
          className="client-form-input"
          placeholder="contacto@cliente.com"
          value={email}
          onChange={e => setEmail(e.target.value)}
        />
      </div>
    </div>
  )
}

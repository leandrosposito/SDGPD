import { useRef, useState, type ChangeEvent, type FC, type FormEvent } from 'react'
import { toast } from 'sonner'
import type {
  AmountDisplayFormat,
  BaseCurrencyCode,
  CompanyProfile,
  IvaConditionCode,
} from '@/shared/types/companyProfile.types'
import {
  getCompanyProfileSnapshot,
  saveCompanyProfile,
} from '@/modules/settings/api/companyProfile.service'
import '@/modules/settings/SettingsPage.css'

const MAX_LOGO_BYTES = 1_000_000

export const TabCompanyProfile: FC = () => {
  const initial = getCompanyProfileSnapshot()

  const [tradeName, setTradeName] = useState(initial.tradeName)
  const [legalName, setLegalName] = useState(initial.legalName)
  const [cuit, setCuit] = useState(initial.cuit)
  const [ivaCondition, setIvaCondition] = useState<IvaConditionCode>(initial.ivaCondition)
  const [fiscalAddress, setFiscalAddress] = useState(initial.fiscalAddress)
  const [email, setEmail] = useState(initial.email)
  const [phone, setPhone] = useState(initial.phone)
  const [website, setWebsite] = useState(initial.website)
  const [baseCurrency, setBaseCurrency] = useState<BaseCurrencyCode>(initial.baseCurrency)
  const [displayFormat, setDisplayFormat] = useState<AmountDisplayFormat>(initial.displayFormat)
  const [paymentDetails, setPaymentDetails] = useState(initial.paymentDetails)
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(initial.logoDataUrl)
  const [lastSavedAt, setLastSavedAt] = useState<string>(initial.updatedAt)

  const fileInputRef = useRef<HTMLInputElement>(null)

  function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > MAX_LOGO_BYTES) {
      toast.error('El logo no debe superar 1 MB.')
      e.target.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result)
        toast.success('Logo cargado. Guardá los cambios para aplicarlo en los documentos.')
      }
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const payload: Omit<CompanyProfile, 'updatedAt'> = {
      tradeName,
      legalName,
      cuit,
      ivaCondition,
      fiscalAddress,
      email,
      phone,
      website,
      baseCurrency,
      displayFormat,
      paymentDetails,
      logoDataUrl,
    }
    const saved = saveCompanyProfile(payload)
    setLastSavedAt(saved.updatedAt)
    toast.success('Perfil de empresa guardado. Ya alimenta los documentos PDF.')
  }

  return (
    <form onSubmit={handleSubmit}>
      <h3 className="settings-section-title">Perfil de la Empresa</h3>
      <div className="settings-form-grid">
        <div className="settings-form-group">
          <label className="settings-label">Nombre Comercial</label>
          <input
            type="text"
            className="settings-input"
            placeholder="INNOV Company"
            value={tradeName}
            onChange={e => setTradeName(e.target.value)}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Razón Social</label>
          <input
            type="text"
            className="settings-input"
            placeholder="Ej: INNOV Company / Tu Razón Social"
            value={legalName}
            onChange={e => setLegalName(e.target.value)}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">CUIT / Identificación Fiscal</label>
          <input
            type="text"
            className="settings-input"
            placeholder="Ej: 20-12345678-9"
            value={cuit}
            onChange={e => setCuit(e.target.value)}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Condición frente al IVA</label>
          <select
            className="settings-select"
            value={ivaCondition}
            onChange={e => setIvaCondition(e.target.value as IvaConditionCode)}
          >
            <option value="MT">Monotributista</option>
            <option value="RI">Responsable Inscripto</option>
            <option value="EX">Exento</option>
          </select>
        </div>
        <div className="settings-form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="settings-label">Domicilio Fiscal / Operativo</label>
          <input
            type="text"
            className="settings-input"
            placeholder="Calle, número, ciudad, provincia"
            value={fiscalAddress}
            onChange={e => setFiscalAddress(e.target.value)}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Email Comercial</label>
          <input
            type="email"
            className="settings-input"
            placeholder="contacto@innov.com.ar"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Teléfono / WhatsApp</label>
          <input
            type="text"
            className="settings-input"
            placeholder="+54 9 11 ..."
            value={phone}
            onChange={e => setPhone(e.target.value)}
          />
        </div>
        <div className="settings-form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="settings-label">Sitio Web / Repositorio Público</label>
          <input
            type="text"
            className="settings-input"
            placeholder="https://innov.com.ar"
            value={website}
            onChange={e => setWebsite(e.target.value)}
          />
        </div>
      </div>

      <div className="divider"></div>

      <h3 className="settings-section-title">Datos Bancarios y Medios de Pago</h3>
      <div className="settings-form-group">
        <label className="settings-label">
          Alias / CBU / CVU / Datos para transferencias (se muestra en los PDF)
        </label>
        <textarea
          className="client-form-input client-form-input--textarea"
          placeholder="Ej: Alias: INNOV.COMPANY · Banco / Mercado Pago · Titular: ..."
          value={paymentDetails}
          onChange={e => setPaymentDetails(e.target.value)}
        />
      </div>

      <div className="divider"></div>

      <h3 className="settings-section-title">Configuración Regional</h3>
      <div className="settings-form-grid">
        <div className="settings-form-group">
          <label className="settings-label">Moneda Principal</label>
          <select
            className="settings-select"
            value={baseCurrency}
            onChange={e => setBaseCurrency(e.target.value as BaseCurrencyCode)}
          >
            <option value="ARS">Pesos Argentinos (ARS)</option>
            <option value="USD">Dólar Estadounidense (USD)</option>
            <option value="EUR">Euros (EUR)</option>
          </select>
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Formato de Visualización</label>
          <select
            className="settings-select"
            value={displayFormat}
            onChange={e => setDisplayFormat(e.target.value as AmountDisplayFormat)}
          >
            <option value="symbol">$ 1.500,00</option>
            <option value="code">ARS 1.500,00</option>
          </select>
        </div>
      </div>

      <div className="divider"></div>

      <h3 className="settings-section-title">Logo Oficial</h3>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml,image/webp"
        onChange={handleLogoUpload}
        style={{ display: 'none' }}
      />
      <div
        className="settings-dropzone"
        role="button"
        tabIndex={0}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            fileInputRef.current?.click()
          }
        }}
        style={{ cursor: 'pointer' }}
      >
        {logoDataUrl ? (
          <img
            src={logoDataUrl}
            alt="Logo oficial de la empresa"
            style={{
              maxHeight: '4.5rem',
              maxWidth: '14rem',
              objectFit: 'contain',
              background: '#000',
              padding: '0.4rem',
              borderRadius: '0.375rem',
            }}
          />
        ) : (
          <svg
            className="settings-dropzone-icon"
            width="48"
            height="48"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="17 8 12 3 7 8"></polyline>
            <line x1="12" y1="3" x2="12" y2="15"></line>
          </svg>
        )}
        <span className="settings-label" style={{ color: 'var(--color-text-primary)' }}>
          {logoDataUrl ? 'Hacé clic para reemplazar el logo' : 'Hacé clic para subir tu logo'}
        </span>
        <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
          PNG, SVG o JPG (máx. 1 MB). Se aplicará automáticamente en contratos y propuestas PDF.
        </span>
      </div>

      {logoDataUrl && (
        <div style={{ marginTop: 'var(--space-2)' }}>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--outline"
            onClick={() => setLogoDataUrl(undefined)}
          >
            Quitar logo personalizado
          </button>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 'var(--space-4)',
          gap: 'var(--space-3)',
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
          Última actualización: {new Date(lastSavedAt).toLocaleString('es-AR')}
        </span>
        <button type="submit" className="client-modal-btn client-modal-btn--primary">
          Guardar Cambios
        </button>
      </div>
    </form>
  )
}

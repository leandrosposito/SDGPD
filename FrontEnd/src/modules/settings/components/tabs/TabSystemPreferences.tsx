import { useState, type FC, type FormEvent } from 'react'
import { toast } from 'sonner'
import {
  getSystemPreferencesSnapshot,
  saveSystemPreferences,
} from '@/modules/settings/api/settingsPreferences.service'
import type { SystemPreferences } from '@/shared/types/settingsPreferences.types'
import '@/modules/settings/SettingsPage.css'

export const TabSystemPreferences: FC = () => {
  const initial = getSystemPreferencesSnapshot()

  const [language, setLanguage] = useState<SystemPreferences['language']>(initial.language)
  const [timezone, setTimezone] = useState(initial.timezone)
  const [dateFormat, setDateFormat] = useState<SystemPreferences['dateFormat']>(initial.dateFormat)
  const [numberFormat, setNumberFormat] = useState<SystemPreferences['numberFormat']>(
    initial.numberFormat
  )
  const [printFormat, setPrintFormat] = useState<SystemPreferences['printFormat']>(
    initial.printFormat
  )
  const [notifyFollowUps, setNotifyFollowUps] = useState(initial.notifyFollowUps)
  const [notifyExpiringQuotes, setNotifyExpiringQuotes] = useState(initial.notifyExpiringQuotes)
  const [notifyOverdueTasks, setNotifyOverdueTasks] = useState(initial.notifyOverdueTasks)

  function handleSave(e: FormEvent) {
    e.preventDefault()
    saveSystemPreferences({
      language,
      timezone: timezone.trim() || 'America/Argentina/Cordoba',
      dateFormat,
      numberFormat,
      printFormat,
      notifyFollowUps,
      notifyExpiringQuotes,
      notifyOverdueTasks,
    })
    toast.success('Preferencias del sistema guardadas.')
  }

  return (
    <form onSubmit={handleSave}>
      <h3 className="settings-section-title">Regionalización y Formato</h3>
      <div className="settings-form-grid">
        <div className="settings-form-group">
          <label className="settings-label">Idioma</label>
          <select
            className="settings-select"
            value={language}
            onChange={e => setLanguage(e.target.value as SystemPreferences['language'])}
          >
            <option value="es-AR">Español (Argentina / Latam)</option>
            <option value="en-US">English (US)</option>
          </select>
        </div>

        <div className="settings-form-group">
          <label className="settings-label">Zona Horaria</label>
          <input
            type="text"
            className="settings-input"
            value={timezone}
            onChange={e => setTimezone(e.target.value)}
          />
        </div>

        <div className="settings-form-group">
          <label className="settings-label">Formato de Fechas</label>
          <select
            className="settings-select"
            value={dateFormat}
            onChange={e => setDateFormat(e.target.value as SystemPreferences['dateFormat'])}
          >
            <option value="DD/MM/YYYY">DD/MM/AAAA</option>
            <option value="YYYY-MM-DD">AAAA-MM-DD (ISO)</option>
          </select>
        </div>

        <div className="settings-form-group">
          <label className="settings-label">Formato Numérico</label>
          <select
            className="settings-select"
            value={numberFormat}
            onChange={e => setNumberFormat(e.target.value as SystemPreferences['numberFormat'])}
          >
            <option value="es-AR">1.234,56 (es-AR)</option>
            <option value="en-US">1,234.56 (en-US)</option>
          </select>
        </div>
      </div>

      <div className="divider"></div>

      <h3 className="settings-section-title">Preferencias de Impresión PDF</h3>
      <div className="settings-form-grid">
        <div className="settings-form-group">
          <label className="settings-label">Tamaño de Papel Predeterminado</label>
          <div style={{ display: 'flex', gap: 'var(--space-4)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', cursor: 'pointer' }}>
              <input
                type="radio"
                name="printFormat"
                checked={printFormat === 'a4'}
                onChange={() => setPrintFormat('a4')}
              />
              A4 (Presupuestos y Contratos)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', cursor: 'pointer' }}>
              <input
                type="radio"
                name="printFormat"
                checked={printFormat === 'ticket'}
                onChange={() => setPrintFormat('ticket')}
              />
              Compacto 80mm
            </label>
          </div>
        </div>
      </div>

      <div className="divider"></div>

      <h3 className="settings-section-title">Alertas y Recordatorios Internos</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: 'var(--font-size-sm)' }}>
          <input
            type="checkbox"
            checked={notifyFollowUps}
            onChange={e => setNotifyFollowUps(e.target.checked)}
          />
          Alertar seguimientos comerciales próximos en Dashboard
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: 'var(--font-size-sm)' }}>
          <input
            type="checkbox"
            checked={notifyExpiringQuotes}
            onChange={e => setNotifyExpiringQuotes(e.target.checked)}
          />
          Destacar presupuestos próximos a vencer
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: 'var(--font-size-sm)' }}>
          <input
            type="checkbox"
            checked={notifyOverdueTasks}
            onChange={e => setNotifyOverdueTasks(e.target.checked)}
          />
          Mostrar alertas de tareas y cuotas vencidas
        </label>
      </div>

      <div className="divider"></div>

      <div
        style={{
          padding: 'var(--space-4)',
          borderRadius: 'var(--radius-md)',
          background: 'var(--color-bg-base)',
          border: '0.0625rem solid var(--color-border)',
          fontSize: 'var(--font-size-xs)',
          color: 'var(--color-text-secondary)',
        }}
      >
        <strong>Integración Fiscal AFIP / ARCA:</strong> Los documentos generados hoy en Presupuestos y
        Contratos son comprobantes comerciales no fiscales. La facturación electrónica AFIP requiere
        configurar certificados `.crt` / `.key` en el servidor backend.
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'var(--space-4)' }}>
        <button type="submit" className="client-modal-btn client-modal-btn--primary">
          Guardar Preferencias
        </button>
      </div>
    </form>
  )
}

import { useState, type FC, type FormEvent } from 'react'
import { toast } from 'sonner'
import {
  getCommercialSettingsSnapshot,
  saveCommercialSettings,
} from '@/modules/settings/api/settingsPreferences.service'
import '@/modules/settings/SettingsPage.css'

export const TabCommercial: FC = () => {
  const initial = getCommercialSettingsSnapshot()

  const [quotePrefix, setQuotePrefix] = useState(initial.quotePrefix)
  const [contractPrefix, setContractPrefix] = useState(initial.contractPrefix)
  const [projectPrefix, setProjectPrefix] = useState(initial.projectPrefix)
  const [opportunityPrefix, setOpportunityPrefix] = useState(initial.opportunityPrefix)
  const [defaultPaymentTerms, setDefaultPaymentTerms] = useState(initial.defaultPaymentTerms)
  const [defaultQuoteValidityDays, setDefaultQuoteValidityDays] = useState(
    initial.defaultQuoteValidityDays
  )
  const [defaultTaxRatePercent, setDefaultTaxRatePercent] = useState(initial.defaultTaxRatePercent)
  const [maxDiscountPercent, setMaxDiscountPercent] = useState(initial.maxDiscountPercent)
  const [allowArs, setAllowArs] = useState(initial.allowedCurrencies.includes('ARS'))
  const [allowUsd, setAllowUsd] = useState(initial.allowedCurrencies.includes('USD'))
  const [defaultContractTemplate, setDefaultContractTemplate] = useState(
    initial.defaultContractTemplate
  )
  const [whatsappNumber, setWhatsappNumber] = useState(initial.whatsappNumber)
  const [whatsappTemplate, setWhatsappTemplate] = useState(initial.whatsappTemplate)

  function handleSave(e: FormEvent) {
    e.preventDefault()
    const allowedCurrencies: Array<'ARS' | 'USD'> = []
    if (allowArs) allowedCurrencies.push('ARS')
    if (allowUsd) allowedCurrencies.push('USD')
    if (allowedCurrencies.length === 0) {
      toast.error('Debés habilitar al menos una moneda (ARS o USD).')
      return
    }
    saveCommercialSettings({
      quotePrefix,
      contractPrefix,
      projectPrefix,
      opportunityPrefix,
      defaultPaymentTerms,
      defaultQuoteValidityDays: Math.max(1, Number(defaultQuoteValidityDays) || 15),
      defaultTaxRatePercent: Math.max(0, Number(defaultTaxRatePercent) || 0),
      maxDiscountPercent: Math.min(100, Math.max(0, Number(maxDiscountPercent) || 0)),
      allowedCurrencies,
      defaultContractTemplate,
      whatsappNumber,
      whatsappTemplate,
    })
    toast.success('Configuración comercial guardada.')
  }

  return (
    <form onSubmit={handleSave}>
      <h3 className="settings-section-title">Numeración Automática</h3>
      <div className="settings-form-grid">
        <div className="settings-form-group">
          <label className="settings-label">Prefijo Presupuestos</label>
          <input
            type="text"
            className="settings-input"
            maxLength={6}
            value={quotePrefix}
            onChange={e => setQuotePrefix(e.target.value)}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Prefijo Contratos</label>
          <input
            type="text"
            className="settings-input"
            maxLength={6}
            value={contractPrefix}
            onChange={e => setContractPrefix(e.target.value)}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Prefijo Proyectos</label>
          <input
            type="text"
            className="settings-input"
            maxLength={6}
            value={projectPrefix}
            onChange={e => setProjectPrefix(e.target.value)}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Prefijo Oportunidades</label>
          <input
            type="text"
            className="settings-input"
            maxLength={6}
            value={opportunityPrefix}
            onChange={e => setOpportunityPrefix(e.target.value)}
          />
        </div>
      </div>

      <div className="divider"></div>

      <h3 className="settings-section-title">Condiciones Comerciales y Monedas</h3>
      <div className="settings-form-grid">
        <div className="settings-form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="settings-label">Condición de Pago por Defecto</label>
          <input
            type="text"
            className="settings-input"
            value={defaultPaymentTerms}
            onChange={e => setDefaultPaymentTerms(e.target.value)}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Validez Presupuestos (días)</label>
          <input
            type="number"
            min={1}
            className="settings-input"
            value={defaultQuoteValidityDays}
            onChange={e => setDefaultQuoteValidityDays(Number(e.target.value))}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Impuesto por defecto (%)</label>
          <input
            type="number"
            min={0}
            max={50}
            step="0.5"
            className="settings-input"
            value={defaultTaxRatePercent}
            onChange={e => setDefaultTaxRatePercent(Number(e.target.value))}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Descuento máximo permitido (%)</label>
          <input
            type="number"
            min={0}
            max={100}
            className="settings-input"
            value={maxDiscountPercent}
            onChange={e => setMaxDiscountPercent(Number(e.target.value))}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-label">Monedas Permitidas</label>
          <div style={{ display: 'flex', gap: 'var(--space-4)', paddingTop: '0.4rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <input
                type="checkbox"
                checked={allowArs}
                onChange={e => setAllowArs(e.target.checked)}
              />
              ARS ($)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <input
                type="checkbox"
                checked={allowUsd}
                onChange={e => setAllowUsd(e.target.checked)}
              />
              USD (Dólares)
            </label>
          </div>
        </div>
        <div className="settings-form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="settings-label">Texto Base para Contratos / Propuestas</label>
          <textarea
            className="settings-input"
            style={{ minHeight: '5rem' }}
            value={defaultContractTemplate}
            onChange={e => setDefaultContractTemplate(e.target.value)}
          />
        </div>
      </div>

      <div className="divider"></div>

      <h3 className="settings-section-title">Plantilla de Envío (WhatsApp / Enlace)</h3>
      <div className="settings-form-grid">
        <div className="settings-form-group">
          <label className="settings-label">Número WhatsApp Comercial</label>
          <input
            type="text"
            className="settings-input"
            placeholder="+54 9 ..."
            value={whatsappNumber}
            onChange={e => setWhatsappNumber(e.target.value)}
          />
        </div>
        <div className="settings-form-group" style={{ gridColumn: '1 / -1' }}>
          <label className="settings-label">Mensaje Base al Compartir Presupuesto / Contrato</label>
          <textarea
            className="settings-input"
            style={{ minHeight: '5rem' }}
            value={whatsappTemplate}
            onChange={e => setWhatsappTemplate(e.target.value)}
          />
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'var(--space-4)' }}>
        <button type="submit" className="client-modal-btn client-modal-btn--primary">
          Guardar Configuración Comercial
        </button>
      </div>
    </form>
  )
}

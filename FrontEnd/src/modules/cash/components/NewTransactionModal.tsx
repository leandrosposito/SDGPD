import { useState, useEffect, type FC } from 'react'
import { Modal } from '@/shared/components/ui/Modal'
import { ENABLED_MODULES } from '@/shared/config/modulesConfig'
import { listClients } from '@/modules/clients/api/clients.store'
import { listProjects } from '@/modules/projects/api/projects.store'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import { listQuotes } from '@/modules/quotes/api/quotes.store'
import { listCashAccountsSnapshot, type CashTransactionFormInput } from '@/modules/cash/api/cash.service'
import { useSessionStore } from '@/shared/state/useSessionStore'
import { TransactionTypeSelector } from './TransactionTypeSelector'
import { TransactionDropzone } from './TransactionDropzone'
import type { CashCurrency, TransactionCategory, TransactionType } from '@/shared/types/cash.types'
import './CashTransactionModal.css'

interface NewTransactionModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (data: CashTransactionFormInput, options: { keepOpen: boolean }) => void
}

const DEFAULT_CATEGORY: Record<TransactionType, TransactionCategory> = {
  income: 'cobro',
  expense: 'gasto',
}

export const NewTransactionModal: FC<NewTransactionModalProps> = ({ isOpen, onClose, onSave }) => {
  const actorName = useSessionStore(s => s.session?.fullName ?? 'INNOV')
  const [type, setType] = useState<TransactionType>('income')
  const [currency, setCurrency] = useState<CashCurrency>('ARS')
  const [accountId, setAccountId] = useState<string>('')
  const [txDate, setTxDate] = useState<string>(() => new Date().toISOString().slice(0, 10))
  const [currentTime, setCurrentTime] = useState<string>('')

  const [amount, setAmount] = useState<string>('')
  const [category, setCategory] = useState<TransactionCategory>(DEFAULT_CATEGORY.income)
  const [entity, setEntity] = useState<string>('')
  const [clientId, setClientId] = useState<string>('')
  const [projectId, setProjectId] = useState<string>('')
  const [contractId, setContractId] = useState<string>('')
  const [quoteId, setQuoteId] = useState<string>('')
  const [paymentMethod, setPaymentMethod] = useState<string>('transferencia')
  const [reference, setReference] = useState<string>('')
  const [description, setDescription] = useState<string>('')
  const [costCenter, setCostCenter] = useState<string>('')

  const clients = listClients()
  const projects = listProjects()
  const contracts = listContracts()
  const quotes = listQuotes()
  const accounts = listCashAccountsSnapshot().filter(a => a.currency === currency)

  const filteredProjects = clientId ? projects.filter(p => p.clientId === clientId) : projects
  const filteredContracts = clientId ? contracts.filter(c => c.clientId === clientId) : contracts
  const filteredQuotes = clientId ? quotes.filter(q => q.clientId === clientId) : quotes

  useEffect(() => {
    if (isOpen) {
      const now = new Date()
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reseteo de borrador al abrir modal persistente
      setCurrentTime(
        now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
      )
      setTxDate(now.toISOString().slice(0, 10))
      setCurrency('ARS')
      setAmount('')
      setEntity('')
      setClientId('')
      setProjectId('')
      setContractId('')
      setQuoteId('')
      setAccountId('')
      setReference('')
      setDescription('')
      setCategory(DEFAULT_CATEGORY[type])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  const handleTypeChange = (next: TransactionType) => {
    setType(next)
    setCategory(DEFAULT_CATEGORY[next])
  }

  const handleClientSelect = (nextClientId: string) => {
    setClientId(nextClientId)
    setProjectId('')
    setContractId('')
    const found = clients.find(c => c.id === nextClientId)
    if (found) {
      setEntity(found.clientName)
    }
  }

  const handleContractSelect = (nextContractId: string) => {
    setContractId(nextContractId)
    const found = contracts.find(c => c.id === nextContractId)
    if (found) {
      setCurrency(found.currency)
      if (!reference) setReference(found.contractNumber)
      if (!entity) setEntity(found.clientName)
      if (!clientId && found.clientId) setClientId(found.clientId)
      if (!projectId && found.projectId) setProjectId(found.projectId)
    }
  }

  const handleSave = (loadAnother: boolean = false) => {
    onSave(
      {
        type,
        category,
        currency,
        accountId: accountId || accounts.find(a => a.isDefault)?.id || accounts[0]?.id,
        date: txDate,
        amount: Number(amount),
        description,
        entity: entity || 'INNOV Company',
        linkedVoucher: reference,
        time: currentTime,
        clientId: clientId || undefined,
        projectId: projectId || undefined,
        contractId: contractId || undefined,
        quoteId: quoteId || undefined,
        createdBy: actorName,
      },
      { keepOpen: loadAnother }
    )

    if (loadAnother) {
      setAmount('')
      setReference('')
      setDescription('')
    }
  }

  const isFormValid = amount && Number(amount) > 0 && category

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Nuevo Movimiento de Caja">
      <div className="cash-modal-container" data-type={type}>
        <TransactionTypeSelector value={type} onChange={handleTypeChange} />

        <div className="tx-form-grid">
          <div className="tx-form-group">
            <label className="tx-label">Fecha</label>
            <input
              type="date"
              className="tx-input"
              value={txDate}
              onChange={e => setTxDate(e.target.value)}
            />
          </div>
          <div className="tx-form-group">
            <label className="tx-label">Hora</label>
            <input
              type="time"
              className="tx-input"
              value={currentTime}
              onChange={e => setCurrentTime(e.target.value)}
            />
          </div>
          <div className="tx-form-group">
            <label className="tx-label">Moneda</label>
            <select
              className="tx-select"
              value={currency}
              onChange={e => {
                setCurrency(e.target.value as CashCurrency)
                setAccountId('')
              }}
            >
              <option value="ARS">ARS ($)</option>
              <option value="USD">USD (Dólares)</option>
            </select>
          </div>
          <div className="tx-form-group">
            <label className="tx-label">Cuenta ({currency})</label>
            <select
              className="tx-select"
              value={accountId || accounts.find(a => a.isDefault)?.id || ''}
              onChange={e => setAccountId(e.target.value)}
            >
              {accounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="tx-form-group">
            <label className="tx-label">Categoría</label>
            <select
              className="tx-select"
              value={category}
              onChange={e => setCategory(e.target.value as TransactionCategory)}
            >
              {type === 'income' ? (
                <>
                  <option value="cobro">Cobro a Cliente</option>
                  <option value="anticipo_ingreso">Anticipo Recibido</option>
                  <option value="aporte">Aporte de Capital</option>
                  <option value="otros_ingresos">Otros Ingresos</option>
                </>
              ) : (
                <>
                  <option value="gasto">Gasto Operativo</option>
                  <option value="pago_proveedor">Pago a Servicio / Proveedor</option>
                  <option value="retiro">Retiro Dueño</option>
                  <option value="anticipo_egreso">Anticipo Otorgado</option>
                  <option value="otros_egresos">Otros Egresos</option>
                </>
              )}
            </select>
          </div>

          {!ENABLED_MODULES.orders && clients.length > 0 && (
            <div className="tx-form-group full-width">
              <label className="tx-label">Vincular a Cliente (opcional)</label>
              <select
                className="tx-select"
                value={clientId}
                onChange={e => handleClientSelect(e.target.value)}
              >
                <option value="">-- Movimiento general / otro --</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.clientName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!ENABLED_MODULES.orders && (filteredProjects.length > 0 || filteredContracts.length > 0) && (
            <>
              <div className="tx-form-group">
                <label className="tx-label">Proyecto (opcional)</label>
                <select
                  className="tx-select"
                  value={projectId}
                  onChange={e => setProjectId(e.target.value)}
                >
                  <option value="">-- Sin proyecto --</option>
                  {filteredProjects.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="tx-form-group">
                <label className="tx-label">Contrato (opcional)</label>
                <select
                  className="tx-select"
                  value={contractId}
                  onChange={e => handleContractSelect(e.target.value)}
                >
                  <option value="">-- Sin contrato --</option>
                  {filteredContracts.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.contractNumber} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
              {filteredQuotes.length > 0 && (
                <div className="tx-form-group full-width">
                  <label className="tx-label">Presupuesto (opcional)</label>
                  <select
                    className="tx-select"
                    value={quoteId}
                    onChange={e => setQuoteId(e.target.value)}
                  >
                    <option value="">-- Sin presupuesto --</option>
                    {filteredQuotes.map(q => (
                      <option key={q.id} value={q.id}>
                        {q.quoteNumber} — {q.description || q.clientName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          <div className="tx-form-group full-width">
            <label className="tx-label">Entidad o Responsable</label>
            <input
              type="text"
              className="tx-input"
              placeholder="Cliente, servicio (ej: AWS, GitHub) o nombre..."
              value={entity}
              onChange={e => setEntity(e.target.value)}
            />
          </div>
        </div>

        <div className="divider" style={{ margin: 0 }}></div>

        <div className="tx-form-grid">
          <div className="tx-form-group full-width">
            <label className="tx-label">Monto ({currency})</label>
            <div className="tx-amount-wrapper">
              <span className="tx-amount-symbol">{currency === 'USD' ? 'USD' : '$'}</span>
              <input
                type="number"
                className="tx-amount-input"
                placeholder="0.00"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                autoFocus
              />
            </div>
          </div>

          <div className="tx-form-group">
            <label className="tx-label">Medio de Pago</label>
            <select
              className="tx-select"
              value={paymentMethod}
              onChange={e => setPaymentMethod(e.target.value)}
            >
              <option value="transferencia">Transferencia Bancaria</option>
              <option value="efectivo">Efectivo</option>
              <option value="cheque">Cheque</option>
              <option value="cuenta_corriente">Mercado Pago / Digital</option>
            </select>
          </div>

          <div className="tx-form-group">
            <label className="tx-label">N° Referencia / Comprobante</label>
            <input
              type="text"
              className="tx-input"
              placeholder="Ej: CTR-001 o TR-49281"
              value={reference}
              onChange={e => setReference(e.target.value)}
            />
          </div>
        </div>

        <div className="divider" style={{ margin: 0 }}></div>

        <div className="tx-form-grid">
          <div className="tx-form-group full-width">
            <label className="tx-label">Concepto y Observaciones</label>
            <textarea
              className="tx-textarea"
              placeholder="Ej: Anticipo 50% desarrollo web..."
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>

          {type === 'expense' && (
            <div className="tx-form-group full-width">
              <label className="tx-label">Centro de Costo</label>
              <select
                className="tx-select"
                value={costCenter}
                onChange={e => setCostCenter(e.target.value)}
              >
                <option value="">-- Sin asignar --</option>
                {ENABLED_MODULES.orders ? (
                  <>
                    <option value="logistica">Logística y Flota</option>
                    <option value="admin">Administración</option>
                    <option value="ventas">Ventas y Marketing</option>
                    <option value="deposito">Depósito e Infraestructura</option>
                  </>
                ) : (
                  <>
                    <option value="infra">Infraestructura y Servidores</option>
                    <option value="tools">Licencias y Herramientas</option>
                    <option value="dev">Desarrollo y Diseño</option>
                    <option value="admin">Administración e Impuestos</option>
                    <option value="comercial">Comercial y Marketing</option>
                  </>
                )}
              </select>
            </div>
          )}

          <TransactionDropzone />
        </div>

        <div className="tx-modal-actions">
          <button type="button" className="tx-btn tx-btn--outline" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="tx-btn tx-btn--secondary"
            onClick={() => handleSave(true)}
            disabled={!isFormValid}
          >
            Guardar y Cargar Otro
          </button>
          <button
            type="button"
            className="tx-btn tx-btn--primary"
            onClick={() => handleSave(false)}
            disabled={!isFormValid}
          >
            Guardar y Cerrar
          </button>
        </div>
      </div>
    </Modal>
  )
}

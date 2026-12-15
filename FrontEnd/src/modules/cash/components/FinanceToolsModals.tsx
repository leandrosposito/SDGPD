import { useState, type FC } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/shared/components/ui/Modal'
import type {
  CashAccount,
  CashAccountKind,
  CashCurrency,
  ReceivableKind,
} from '@/shared/types/cash.types'
import { listClients } from '@/modules/clients/api/clients.store'
import { listContracts } from '@/modules/contracts/api/contracts.store'
import { listProjects } from '@/modules/projects/api/projects.store'
import { listQuotes } from '@/modules/quotes/api/quotes.store'
import { formatCashAmount } from '../api/cashCalculations'
import '@/shared/components/ui/ModalForm.css'

export const NewAccountModal: FC<{
  isOpen: boolean
  onClose: () => void
  onCreate: (input: {
    name: string
    kind: CashAccountKind
    currency: CashCurrency
    initialBalance: number
  }) => void
}> = ({ isOpen, onClose, onCreate }) => {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<CashAccountKind>('bank')
  const [currency, setCurrency] = useState<CashCurrency>('ARS')
  const [initialBalance, setInitialBalance] = useState(0)

  if (!isOpen) return null

  function handleSubmit() {
    if (!name.trim()) {
      toast.error('Ingresá un nombre para la cuenta.')
      return
    }
    onCreate({ name: name.trim(), kind, currency, initialBalance })
    setName('')
    setInitialBalance(0)
    onClose()
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Nueva Cuenta de Caja o Banco"
      size="sm"
      footer={
        <div className="client-modal-footer">
          <button
            type="button"
            className="client-modal-btn client-modal-btn--outline"
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={handleSubmit}
          >
            Crear Cuenta
          </button>
        </div>
      }
    >
      <div className="client-form-col">
        <div className="client-form-group">
          <label className="client-form-label">Nombre de Cuenta *</label>
          <input
            type="text"
            className="client-form-input"
            placeholder="Ej: Banco Galicia ARS / Wise USD"
            value={name}
            onChange={e => setName(e.target.value)}
          />
        </div>
        <div className="client-form-grid">
          <div className="client-form-group">
            <label className="client-form-label">Tipo</label>
            <select
              className="client-form-select"
              value={kind}
              onChange={e => setKind(e.target.value as CashAccountKind)}
            >
              <option value="cash">Caja Efectivo</option>
              <option value="bank">Cuenta Bancaria</option>
              <option value="digital_wallet">Billetera / Fintech</option>
            </select>
          </div>
          <div className="client-form-group">
            <label className="client-form-label">Moneda</label>
            <select
              className="client-form-select"
              value={currency}
              onChange={e => setCurrency(e.target.value as CashCurrency)}
            >
              <option value="ARS">ARS</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>
        <div className="client-form-group">
          <label className="client-form-label">Saldo Inicial ({currency})</label>
          <input
            type="number"
            className="client-form-input"
            value={initialBalance}
            onChange={e => setInitialBalance(Number(e.target.value))}
          />
        </div>
      </div>
    </Modal>
  )
}

export const TransferModal: FC<{
  isOpen: boolean
  onClose: () => void
  accounts: Array<CashAccount & { currentBalance: number }>
  onTransfer: (input: {
    sourceAccountId: string
    targetAccountId: string
    amount: number
    description: string
  }) => void
}> = ({ isOpen, onClose, accounts, onTransfer }) => {
  const [sourceId, setSourceId] = useState(accounts[0]?.id ?? '')
  const [targetId, setTargetId] = useState(accounts[1]?.id ?? '')
  const [amount, setAmount] = useState(0)
  const [description, setDescription] = useState('')

  if (!isOpen) return null

  const src = accounts.find(a => a.id === sourceId)
  const compatibleTargets = src ? accounts.filter(a => a.currency === src.currency && a.id !== src.id) : []

  function handleSubmit() {
    if (!sourceId || !targetId || !(amount > 0)) {
      toast.error('Completá cuenta origen, destino y monto mayor a cero.')
      return
    }
    onTransfer({ sourceAccountId: sourceId, targetAccountId: targetId, amount, description })
    setAmount(0)
    setDescription('')
    onClose()
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Transferencia entre Cuentas (Misma Moneda)"
      size="sm"
      footer={
        <div className="client-modal-footer">
          <button
            type="button"
            className="client-modal-btn client-modal-btn--outline"
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={handleSubmit}
          >
            Transferir
          </button>
        </div>
      }
    >
      <div className="client-form-col">
        <div className="client-form-group">
          <label className="client-form-label">Cuenta Origen</label>
          <select
            className="client-form-select"
            value={sourceId}
            onChange={e => {
              setSourceId(e.target.value)
              const nextSrc = accounts.find(a => a.id === e.target.value)
              const firstCompat = accounts.find(
                a => nextSrc && a.currency === nextSrc.currency && a.id !== nextSrc.id
              )
              setTargetId(firstCompat?.id ?? '')
            }}
          >
            {accounts.map(a => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency} · {formatCashAmount(a.currentBalance, a.currency)})
              </option>
            ))}
          </select>
        </div>
        <div className="client-form-group">
          <label className="client-form-label">Cuenta Destino</label>
          <select
            className="client-form-select"
            value={targetId}
            onChange={e => setTargetId(e.target.value)}
          >
            <option value="">Seleccioná destino...</option>
            {compatibleTargets.map(a => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </div>
        <div className="client-form-group">
          <label className="client-form-label">Monto ({src?.currency ?? 'ARS'})</label>
          <input
            type="number"
            min={0}
            className="client-form-input"
            value={amount}
            onChange={e => setAmount(Number(e.target.value))}
          />
        </div>
        <div className="client-form-group">
          <label className="client-form-label">Concepto</label>
          <input
            type="text"
            className="client-form-input"
            placeholder="Ej: Depósito bancario"
            value={description}
            onChange={e => setDescription(e.target.value)}
          />
        </div>
      </div>
    </Modal>
  )
}

export const ConversionModal: FC<{
  isOpen: boolean
  onClose: () => void
  accounts: Array<CashAccount & { currentBalance: number }>
  onConvert: (input: {
    sourceAccountId: string
    targetAccountId: string
    originalAmount: number
    exchangeRate: number
    notes?: string
  }) => void
}> = ({ isOpen, onClose, accounts, onConvert }) => {
  const usdAcc = accounts.find(a => a.currency === 'USD')
  const arsAcc = accounts.find(a => a.currency === 'ARS')

  const [sourceId, setSourceId] = useState(usdAcc?.id ?? accounts[0]?.id ?? '')
  const [targetId, setTargetId] = useState(arsAcc?.id ?? accounts[1]?.id ?? '')
  const [originalAmount, setOriginalAmount] = useState(0)
  const [exchangeRate, setExchangeRate] = useState(1150)
  const [notes, setNotes] = useState('')

  if (!isOpen) return null

  const src = accounts.find(a => a.id === sourceId)
  const dst = accounts.find(a => a.id === targetId)
  const oppositeAccounts = src ? accounts.filter(a => a.currency !== src.currency) : []
  const previewConverted =
    src && dst && originalAmount > 0 && exchangeRate > 0
      ? src.currency === 'USD'
        ? Math.round(originalAmount * exchangeRate * 100) / 100
        : Math.round((originalAmount / exchangeRate) * 100) / 100
      : 0

  function handleSubmit() {
    if (!sourceId || !targetId || !(originalAmount > 0) || !(exchangeRate > 0)) {
      toast.error('Completá origen, destino, monto y tipo de cambio válidos.')
      return
    }
    onConvert({
      sourceAccountId: sourceId,
      targetAccountId: targetId,
      originalAmount,
      exchangeRate,
      notes,
    })
    setOriginalAmount(0)
    setNotes('')
    onClose()
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Conversión Explícita ARS ↔ USD"
      size="sm"
      footer={
        <div className="client-modal-footer">
          <button
            type="button"
            className="client-modal-btn client-modal-btn--outline"
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={handleSubmit}
          >
            Registrar Conversión
          </button>
        </div>
      }
    >
      <div className="client-form-col">
        <div className="client-form-group">
          <label className="client-form-label">Cuenta Origen (Sale)</label>
          <select
            className="client-form-select"
            value={sourceId}
            onChange={e => {
              setSourceId(e.target.value)
              const nextSrc = accounts.find(a => a.id === e.target.value)
              const opp = accounts.find(a => nextSrc && a.currency !== nextSrc.currency)
              setTargetId(opp?.id ?? '')
            }}
          >
            {accounts.map(a => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </div>

        <div className="client-form-group">
          <label className="client-form-label">Cuenta Destino (Entra)</label>
          <select
            className="client-form-select"
            value={targetId}
            onChange={e => setTargetId(e.target.value)}
          >
            {oppositeAccounts.map(a => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </div>

        <div className="client-form-grid">
          <div className="client-form-group">
            <label className="client-form-label">Importe ({src?.currency ?? 'USD'})</label>
            <input
              type="number"
              min={0}
              step="0.01"
              className="client-form-input"
              value={originalAmount}
              onChange={e => setOriginalAmount(Number(e.target.value))}
            />
          </div>
          <div className="client-form-group">
            <label className="client-form-label">Tipo de Cambio (ARS por 1 USD)</label>
            <input
              type="number"
              min={1}
              step="0.01"
              className="client-form-input"
              value={exchangeRate}
              onChange={e => setExchangeRate(Number(e.target.value))}
            />
          </div>
        </div>

        <div
          style={{
            padding: 'var(--space-3)',
            borderRadius: 'var(--radius-md)',
            background: 'var(--color-bg-base)',
            border: '0.0625rem solid var(--color-border)',
            fontSize: 'var(--font-size-sm)',
          }}
        >
          Importe convertido acreditado en {dst?.currency ?? 'ARS'}:{' '}
          <strong>
            {dst ? formatCashAmount(previewConverted, dst.currency) : previewConverted}
          </strong>
        </div>

        <div className="client-form-group">
          <label className="client-form-label">Observación / Comprobante</label>
          <input
            type="text"
            className="client-form-input"
            placeholder="Ej: Liquidación dólar MEP / banco"
            value={notes}
            onChange={e => setNotes(e.target.value)}
          />
        </div>
      </div>
    </Modal>
  )
}

export const NewReceivableModal: FC<{
  isOpen: boolean
  onClose: () => void
  onCreate: (input: {
    kind: ReceivableKind
    entityName: string
    clientId?: string
    contractId?: string
    contractNumber?: string
    quoteId?: string
    projectId?: string
    concept: string
    currency: CashCurrency
    totalAmount: number
    dueDate: string
  }) => void
}> = ({ isOpen, onClose, onCreate }) => {
  const clients = listClients()
  const contracts = listContracts()
  const projects = listProjects()
  const quotes = listQuotes()

  const [kind, setKind] = useState<ReceivableKind>('receivable')
  const [clientId, setClientId] = useState('')
  const [entityName, setEntityName] = useState('')
  const [contractId, setContractId] = useState('')
  const [projectId, setProjectId] = useState('')
  const [quoteId, setQuoteId] = useState('')
  const [concept, setConcept] = useState('')
  const [currency, setCurrency] = useState<CashCurrency>('USD')
  const [totalAmount, setTotalAmount] = useState(0)
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10))

  if (!isOpen) return null

  function handleSubmit() {
    if (!entityName.trim() || !(totalAmount > 0)) {
      toast.error('Completá entidad y monto mayor a cero.')
      return
    }
    const foundContract = contracts.find(c => c.id === contractId)
    onCreate({
      kind,
      entityName: entityName.trim(),
      clientId: clientId || undefined,
      contractId: contractId || undefined,
      contractNumber: foundContract?.contractNumber,
      quoteId: quoteId || undefined,
      projectId: projectId || undefined,
      concept: concept.trim() || 'Cuota / Honorarios',
      currency,
      totalAmount,
      dueDate,
    })
    setEntityName('')
    setConcept('')
    setTotalAmount(0)
    onClose()
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Nueva Cuenta por Cobrar / Pagar"
      size="md"
      footer={
        <div className="client-modal-footer">
          <button
            type="button"
            className="client-modal-btn client-modal-btn--outline"
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="client-modal-btn client-modal-btn--primary"
            onClick={handleSubmit}
          >
            Registrar
          </button>
        </div>
      }
    >
      <div className="client-form-col">
        <div className="client-form-grid">
          <div className="client-form-group">
            <label className="client-form-label">Tipo</label>
            <select
              className="client-form-select"
              value={kind}
              onChange={e => setKind(e.target.value as ReceivableKind)}
            >
              <option value="receivable">Cuenta por Cobrar (Cliente)</option>
              <option value="payable">Cuenta por Pagar (Proveedor / Servicio)</option>
            </select>
          </div>
          <div className="client-form-group">
            <label className="client-form-label">Vencimiento</label>
            <input
              type="date"
              className="client-form-input"
              value={dueDate}
              onChange={e => setDueDate(e.target.value)}
            />
          </div>
          {clients.length > 0 && kind === 'receivable' && (
            <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
              <label className="client-form-label">Cliente (autocompleta)</label>
              <select
                className="client-form-select"
                value={clientId}
                onChange={e => {
                  setClientId(e.target.value)
                  const found = clients.find(c => c.id === e.target.value)
                  if (found) setEntityName(found.clientName)
                }}
              >
                <option value="">Seleccioná cliente o escribí abajo...</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.clientName}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Entidad / Cliente / Proveedor *</label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: Acme Corp / Hosting Hetzner"
              value={entityName}
              onChange={e => setEntityName(e.target.value)}
            />
          </div>
          <div className="client-form-group">
            <label className="client-form-label">Moneda</label>
            <select
              className="client-form-select"
              value={currency}
              onChange={e => setCurrency(e.target.value as CashCurrency)}
            >
              <option value="USD">USD</option>
              <option value="ARS">ARS</option>
            </select>
          </div>
          <div className="client-form-group">
            <label className="client-form-label">Monto Total ({currency}) *</label>
            <input
              type="number"
              min={0}
              className="client-form-input"
              value={totalAmount}
              onChange={e => setTotalAmount(Number(e.target.value))}
            />
          </div>
          <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="client-form-label">Concepto</label>
            <input
              type="text"
              className="client-form-input"
              placeholder="Ej: Cuota 1/3 desarrollo o Abono mensual"
              value={concept}
              onChange={e => setConcept(e.target.value)}
            />
          </div>
          {contracts.length > 0 && (
            <div className="client-form-group">
              <label className="client-form-label">Contrato (opcional)</label>
              <select
                className="client-form-select"
                value={contractId}
                onChange={e => setContractId(e.target.value)}
              >
                <option value="">-- Ninguno --</option>
                {contracts.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.contractNumber} — {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}
          {projects.length > 0 && (
            <div className="client-form-group">
              <label className="client-form-label">Proyecto (opcional)</label>
              <select
                className="client-form-select"
                value={projectId}
                onChange={e => setProjectId(e.target.value)}
              >
                <option value="">-- Ninguno --</option>
                {projects.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {quotes.length > 0 && (
            <div className="client-form-group" style={{ gridColumn: '1 / -1' }}>
              <label className="client-form-label">Presupuesto (opcional)</label>
              <select
                className="client-form-select"
                value={quoteId}
                onChange={e => setQuoteId(e.target.value)}
              >
                <option value="">-- Ninguno --</option>
                {quotes.map(q => (
                  <option key={q.id} value={q.id}>
                    {q.quoteNumber} — {q.description || q.clientName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

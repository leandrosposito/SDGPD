import { useState, type FC } from 'react'
import { Modal } from '@/shared/components/ui/Modal'
import type { CashCurrency } from '@/shared/types/cash.types'
import { computeCashClosingDifference, isValidCountedAmount } from '@/shared/utils/cashClosing'
import { formatCashAmount } from '../api/cashCalculations'
import './CashClosingModal.css'

interface CashClosingModalProps {
  isOpen: boolean
  onClose: () => void
  balancesByCurrency: Record<CashCurrency, number>
  closedCurrenciesToday: readonly CashCurrency[]
  isSaving: boolean
  onConfirm: (input: { currency: CashCurrency; countedAmount: number; notes: string }) => void
}

export const CashClosingModal: FC<CashClosingModalProps> = ({
  isOpen,
  onClose,
  balancesByCurrency,
  closedCurrenciesToday,
  isSaving,
  onConfirm,
}) => {
  const defaultCurrency: CashCurrency = closedCurrenciesToday.includes('ARS') ? 'USD' : 'ARS'
  const [currency, setCurrency] = useState<CashCurrency>(defaultCurrency)
  const [step, setStep] = useState<'count' | 'compare'>('count')
  const [counted, setCounted] = useState('')
  const [notes, setNotes] = useState('')

  const systemBalance = balancesByCurrency[currency] ?? 0
  const isCurrencyClosed = closedCurrenciesToday.includes(currency)
  const countedAmount = counted.trim() === '' ? Number.NaN : Number(counted)
  const countedValid = isValidCountedAmount(countedAmount)
  const comparison = countedValid
    ? computeCashClosingDifference(systemBalance, countedAmount)
    : null

  const handleClose = () => {
    setStep('count')
    setCounted('')
    setNotes('')
    onClose()
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Cierre de Caja">
      <div className="cash-closing">
        {step === 'count' ? (
          <>
            <p className="cash-closing__help">
              Elegí la moneda y cargá el saldo real contado. El saldo del sistema se muestra en el
              paso siguiente para evitar sesgos.
            </p>
            <label className="cash-closing__label" htmlFor="cash-closing-currency">
              Moneda a cerrar
            </label>
            <select
              id="cash-closing-currency"
              className="cash-closing__input"
              value={currency}
              onChange={e => setCurrency(e.target.value as CashCurrency)}
            >
              <option value="ARS">
                ARS {closedCurrenciesToday.includes('ARS') ? '(ya cerrada hoy)' : ''}
              </option>
              <option value="USD">
                USD {closedCurrenciesToday.includes('USD') ? '(ya cerrada hoy)' : ''}
              </option>
            </select>

            {isCurrencyClosed && (
              <p className="cash-closing__warning">
                La caja en {currency} ya registró su cierre del día.
              </p>
            )}

            <label className="cash-closing__label" htmlFor="cash-closing-counted">
              Saldo contado ({currency})
            </label>
            <input
              id="cash-closing-counted"
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              className="cash-closing__input"
              value={counted}
              onChange={e => setCounted(e.target.value)}
              autoFocus
            />
            <label className="cash-closing__label" htmlFor="cash-closing-notes">
              Observaciones (opcional)
            </label>
            <textarea
              id="cash-closing-notes"
              rows={2}
              className="cash-closing__input"
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />
            <div className="cash-closing__actions">
              <button
                type="button"
                className="client-modal-btn client-modal-btn--outline"
                onClick={handleClose}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="client-modal-btn client-modal-btn--primary"
                disabled={!countedValid || isCurrencyClosed}
                onClick={() => setStep('compare')}
              >
                Comparar con el sistema
              </button>
            </div>
          </>
        ) : (
          <>
            <dl className="cash-closing__summary">
              <div>
                <dt>Moneda</dt>
                <dd>{currency}</dd>
              </div>
              <div>
                <dt>Saldo del sistema</dt>
                <dd>{formatCashAmount(systemBalance, currency)}</dd>
              </div>
              <div>
                <dt>Saldo contado</dt>
                <dd>{formatCashAmount(countedAmount, currency)}</dd>
              </div>
              <div
                className={`cash-closing__difference cash-closing__difference--${comparison?.kind ?? 'balanced'}`}
              >
                <dt>
                  {comparison?.kind === 'surplus'
                    ? 'Sobrante'
                    : comparison?.kind === 'shortage'
                      ? 'Faltante'
                      : 'Diferencia'}
                </dt>
                <dd>
                  {comparison?.kind === 'balanced'
                    ? 'Sin diferencia'
                    : formatCashAmount(Math.abs(comparison?.difference ?? 0), currency)}
                </dd>
              </div>
            </dl>
            <p className="cash-closing__warning">
              {comparison?.kind === 'balanced'
                ? `El cierre en ${currency} quedará guardado en el historial y bloqueará nuevos movimientos de ${currency} por hoy.`
                : `Se generará automáticamente un ajuste en ${currency} por la diferencia y quedará guardado en el historial.`}
            </p>
            <div className="cash-closing__actions">
              <button
                type="button"
                className="client-modal-btn client-modal-btn--outline"
                onClick={() => setStep('count')}
                disabled={isSaving}
              >
                Volver a contar
              </button>
              <button
                type="button"
                className="client-modal-btn client-modal-btn--primary"
                disabled={isSaving}
                onClick={() => onConfirm({ currency, countedAmount, notes })}
              >
                {isSaving ? 'Cerrando...' : `Cerrar caja (${currency})`}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

import { useState, type FC, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import {
  ADJUSTMENT_MODES,
  ADJUSTMENT_REASONS,
  type AdjustmentMode,
  type AdjustmentReason,
} from '@sdgpd/contracts'
import type { InventoryItem } from '@/shared/types/inventory.types'
import type { Branch } from '@/shared/types/session.types'
import { useSessionStore } from '@/shared/state/useSessionStore'
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue'
import { useCachedQuery, CACHE_STALE_TIME } from '@/shared/hooks/useCachedQuery'
import { cachedQueryKey } from '@/shared/api/queryKeys'
import { searchProducts } from '@/shared/api/products/products.service'
import {
  createStockAdjustment,
  type AdjustmentFailure,
} from '@/shared/api/stock/stock-adjustments.service'
import './TabAdjustments.css'

// ============================================================
// TabAdjustments — Registrar un ajuste manual de stock (BE-4: POST /stock/adjustments). Una linea
// por documento: producto, modo (sumar / restar / dejar en), cantidad, motivo, lote y vencimiento
// opcionales. El motivo es del catalogo cerrado del contrato; el texto lo arma esta pantalla.
// Con 'stock' en mock solo cambia el saldo (no escribe el kardex del mock). Sin verificar contra
// un backend real.
// ============================================================

const SEARCH_DEBOUNCE_MS = 300

const REASON_LABELS: Record<AdjustmentReason, string> = {
  'count-correction': 'Inventario fisico (correccion de conteo)',
  damage: 'Producto roto o danado',
  expiry: 'Producto vencido',
  loss: 'Perdida',
  theft: 'Robo',
  found: 'Sobrante encontrado',
  other: 'Otro',
}

const MODE_LABELS: Record<AdjustmentMode, string> = {
  increase: 'Sumar',
  decrease: 'Restar',
  set: 'Dejar en (=)',
}

const FAILURE_MESSAGES: Record<AdjustmentFailure, string> = {
  'negative-stock': 'El ajuste dejaria el stock en negativo (o por debajo de lo reservado).',
  'adjustment-no-change': 'El ajuste no cambia nada: el stock ya tiene esa cantidad.',
  'invalid-lot': 'El lote no corresponde a ese producto en esta sucursal.',
  'invalid-product': 'El producto no existe.',
  'lot-not-found': 'Restar o dejar en una cantidad solo se puede sobre un lote que ya existe.',
  failed: 'No se pudo registrar el ajuste.',
}

function toMode(value: string): AdjustmentMode {
  return ADJUSTMENT_MODES.find(m => m === value) ?? 'increase'
}

function toReason(value: string): AdjustmentReason | '' {
  return ADJUSTMENT_REASONS.find(r => r === value) ?? ''
}

interface TabAdjustmentsProps {
  branchId: Branch['id']
  branchName: string
  // permiso inventory.editar de la sesion (mismo criterio que Stock Actual)
  canEdit: boolean
}

export const TabAdjustments: FC<TabAdjustmentsProps> = ({ branchId, branchName, canEdit }) => {
  const empresaId = useSessionStore(s => s.session?.company.id)
  const queryClient = useQueryClient()

  const [productSearch, setProductSearch] = useState('')
  const debouncedSearch = useDebouncedValue(productSearch, SEARCH_DEBOUNCE_MS)
  const [product, setProduct] = useState<InventoryItem | null>(null)
  const [mode, setMode] = useState<AdjustmentMode>('increase')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState<AdjustmentReason | ''>('')
  const [lotNumber, setLotNumber] = useState('')
  const [expirationDate, setExpirationDate] = useState('')
  const [notes, setNotes] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  // Busqueda acotada de producto (ADR-016): no se baja el catalogo entero.
  const term = debouncedSearch.trim()
  const { data: matches = [] } = useCachedQuery(
    'products-search',
    { q: term, source: 'adjustments' },
    signal => searchProducts(empresaId ?? '', { q: term, limit: 8 }, signal),
    { enabled: product === null && term.length >= 2, staleTime: CACHE_STALE_TIME.OPERATIONAL }
  )

  const quantityNumber = Number(quantity)
  const quantityValid =
    Number.isInteger(quantityNumber) &&
    quantityNumber >= (mode === 'set' ? 0 : 1) &&
    quantity.trim() !== ''
  const canSubmit = canEdit && product !== null && quantityValid && !isSaving

  const resetForm = () => {
    setProductSearch('')
    setProduct(null)
    setQuantity('')
    setLotNumber('')
    setExpirationDate('')
    setNotes('')
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit || product === null || reason === '') return
    setIsSaving(true)
    const result = await createStockAdjustment({
      branchId,
      productId: product.id,
      mode,
      quantity: quantityNumber,
      reason,
      lotNumber: lotNumber.trim() || undefined,
      expirationDate: expirationDate || undefined,
      notes: notes.trim(),
    })
    setIsSaving(false)
    if (!result.success) {
      toast.error(FAILURE_MESSAGES[result.reason])
      return
    }
    toast.success(
      `Ajuste registrado en "${product.name}": ${result.quantityBefore} → ${result.quantityAfter}.`
    )
    resetForm()
    if (empresaId) {
      for (const queryName of ['getStockedProductsPage', 'getLowStockPage', 'getMovementsPage']) {
        void queryClient.invalidateQueries({ queryKey: ['paged', queryName, empresaId] })
      }
      void queryClient.invalidateQueries({
        queryKey: cachedQueryKey({ queryName: 'product-lots', empresaId }),
      })
    }
  }

  return (
    <div className="tab-adjustments">
      <div className="tab-adjustments__panel">
        <h3 className="tab-adjustments__title">Registrar Ajuste Manual</h3>
        <p className="tab-adjustments__subtitle">
          Utiliza este panel para corregir discrepancias de inventario sin generar una orden de
          compra o venta. El ajuste se aplica en <strong>{branchName}</strong>.
        </p>

        <form className="tab-adjustments__form" onSubmit={e => void handleSubmit(e)}>
          <div className="tab-adjustments__form-group">
            <label htmlFor="adj-product">Producto (SKU, codigo o nombre)</label>
            {product ? (
              <p className="tab-adjustments__selected">
                <strong>{product.sku}</strong> — {product.name}{' '}
                <button
                  type="button"
                  className="tab-adjustments__btn-link"
                  onClick={() => setProduct(null)}
                >
                  Cambiar
                </button>
              </p>
            ) : (
              <>
                <input
                  id="adj-product"
                  type="text"
                  placeholder="Ej: ACE-GIR-15 o 'Cerveza'"
                  value={productSearch}
                  onChange={e => setProductSearch(e.target.value)}
                  className="tab-adjustments__input"
                  autoComplete="off"
                />
                {product === null && matches.length > 0 && (
                  <ul className="tab-adjustments__matches">
                    {matches.map(match => (
                      <li key={match.id}>
                        <button
                          type="button"
                          className="tab-adjustments__match"
                          onClick={() => setProduct(match)}
                        >
                          <span>{match.name}</span>
                          <span className="font-mono text-xs text-tertiary">{match.sku}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>

          <div className="tab-adjustments__form-row">
            <div className="tab-adjustments__form-group">
              <label htmlFor="adj-mode">Tipo de ajuste</label>
              <select
                id="adj-mode"
                value={mode}
                onChange={e => setMode(toMode(e.target.value))}
                className="tab-adjustments__input"
              >
                {(Object.keys(MODE_LABELS) as AdjustmentMode[]).map(m => (
                  <option key={m} value={m}>
                    {MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>

            <div className="tab-adjustments__form-group">
              <label htmlFor="adj-quantity">
                {mode === 'set' ? 'Cantidad final' : 'Cantidad a ajustar'}
              </label>
              <input
                id="adj-quantity"
                type="number"
                min={mode === 'set' ? 0 : 1}
                step={1}
                placeholder="Ej: 10"
                value={quantity}
                onChange={e => setQuantity(e.target.value)}
                className="tab-adjustments__input"
              />
            </div>
          </div>

          <div className="tab-adjustments__form-group">
            <label htmlFor="adj-motive">Motivo</label>
            <select
              id="adj-motive"
              value={reason}
              onChange={e => setReason(toReason(e.target.value))}
              className="tab-adjustments__input"
            >
              <option value="">Seleccione un motivo...</option>
              {(Object.keys(REASON_LABELS) as AdjustmentReason[]).map(r => (
                <option key={r} value={r}>
                  {REASON_LABELS[r]}
                </option>
              ))}
            </select>
          </div>

          <div className="tab-adjustments__form-row">
            <div className="tab-adjustments__form-group">
              <label htmlFor="adj-lote">N° Lote (Si aplica)</label>
              <input
                id="adj-lote"
                type="text"
                placeholder="Ej: L202405A"
                value={lotNumber}
                onChange={e => setLotNumber(e.target.value)}
                className="tab-adjustments__input"
              />
            </div>

            <div className="tab-adjustments__form-group">
              <label htmlFor="adj-vencimiento">Fecha de Vencimiento (lote nuevo)</label>
              <input
                id="adj-vencimiento"
                type="date"
                value={expirationDate}
                onChange={e => setExpirationDate(e.target.value)}
                disabled={lotNumber.trim() === ''}
                className="tab-adjustments__input"
              />
            </div>
          </div>

          <div className="tab-adjustments__form-group">
            <label htmlFor="adj-notes">Observaciones (Opcional)</label>
            <textarea
              id="adj-notes"
              rows={3}
              placeholder="Detalles adicionales del ajuste..."
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="tab-adjustments__input"
            />
          </div>

          <div className="tab-adjustments__actions">
            <button type="submit" className="tab-adjustments__btn-submit" disabled={!canSubmit || reason === ''}>
              {isSaving ? 'Registrando...' : 'Confirmar Ajuste'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

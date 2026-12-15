import { type FC } from 'react'
import { formatCurrency } from '@/shared/utils/format'

// ============================================================
// OrderTotalsSection — Financial breakdown
// ============================================================

// BE-5: la vista previa usa computeOrderLine/computeOrderTotals de @sdgpd/contracts (la misma cuenta
// que hace el servidor, con el IVA por linea y redondeo al centavo), calculadas en CreateOrderModal.
// Los importes llegan en pesos.
interface OrderTotalsSectionProps {
  subtotal: number
  discount: number
  tax: number
  total: number
}

export const OrderTotalsSection: FC<OrderTotalsSectionProps> = ({
  subtotal,
  discount,
  tax,
  total,
}) => {
  return (
    <section className="co-section co-section--totals">
      <div className="co-totals">
        <div className="co-totals__row">
          <span className="co-totals__label">Subtotal</span>
          <span className="co-totals__value">{formatCurrency(subtotal)}</span>
        </div>
        <div className="co-totals__row text-success">
          <span className="co-totals__label">Descuento General</span>
          <span className="co-totals__value">-{formatCurrency(discount)}</span>
        </div>
        <div className="co-totals__row">
          <span className="co-totals__label">IVA</span>
          <span className="co-totals__value">{formatCurrency(tax)}</span>
        </div>
        <div className="co-totals__row co-totals__row--grand">
          <span className="co-totals__label">TOTAL</span>
          <span className="co-totals__value">{formatCurrency(total)}</span>
        </div>
      </div>
    </section>
  )
}

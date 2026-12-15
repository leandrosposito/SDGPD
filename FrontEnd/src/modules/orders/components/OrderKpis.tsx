import type { FC } from 'react'
import type { OrdersAggregates } from '../api/orders.service'
import './OrderKpis.css'
import { formatCurrency } from '@/shared/utils/format'
import { formatMoney } from '@/shared/utils/money'

// ============================================================
// OrderKpis — Mini-Dashboard superior para métricas
//
// Tanda 3a: recibe `aggregates`, ya calculados server-side (P3,
// DECISIONES_TECNICAS.md), en vez de recorrer el array de pedidos en
// memoria — antes de esta tanda calculaba esto sobre `orders`
// completo, que ahora (paginado) solo trae la página actual. Puede
// venir `undefined` mientras `usePagedQuery` todavía no resolvió la
// primera carga.
// ============================================================

interface OrderKpisProps {
  aggregates: OrdersAggregates | undefined
}

export const OrderKpis: FC<OrderKpisProps> = ({ aggregates }) => {
  // Mientras llegan (primera carga) se muestra "—" en vez de un 0 que parezca un dato.
  const dash = '—'
  const countToday = aggregates ? aggregates.todayCount : dash
  const countPending = aggregates ? aggregates.pendingCount : dash
  const countPreparing = aggregates ? aggregates.preparingCount : dash
  const countDispatched = aggregates ? aggregates.dispatchedCount : dash
  // Con 'orders' por http la facturacion llega por moneda (no se suman monedas distintas).
  const billingToday = !aggregates
    ? dash
    : aggregates.todayBillingByCurrency
      ? aggregates.todayBillingByCurrency.length === 0
        ? formatCurrency(0)
        : aggregates.todayBillingByCurrency.map(formatMoney).join(' + ')
      : formatCurrency(aggregates.todayBilling)

  return (
    <div className="order-kpis">
      <div className="order-kpis__card">
        <p className="order-kpis__label">Pedidos Hoy</p>
        <p className="order-kpis__value">{countToday}</p>
      </div>
      <div className="order-kpis__card">
        <p className="order-kpis__label">Pendientes</p>
        <p className="order-kpis__value text-warning">{countPending}</p>
      </div>
      <div className="order-kpis__card">
        <p className="order-kpis__label">Preparando</p>
        <p className="order-kpis__value text-accent">{countPreparing}</p>
      </div>
      <div className="order-kpis__card">
        <p className="order-kpis__label">Despachados</p>
        <p className="order-kpis__value text-secondary">{countDispatched}</p>
      </div>
      <div className="order-kpis__card">
        <p className="order-kpis__label">Facturacion Hoy</p>
        <p className="order-kpis__value text-success">{billingToday}</p>
      </div>
    </div>
  )
}

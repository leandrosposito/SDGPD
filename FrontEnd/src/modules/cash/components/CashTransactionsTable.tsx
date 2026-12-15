import { type FC } from 'react'
import { Ban, Pencil } from 'lucide-react'
import type { CashTransaction } from '@/shared/types/cash.types'
import { Table } from '@/shared/components/ui/Table'
import { Badge } from '@/shared/components/ui/Badge'
import { formatCashAmount, resolveTxCurrency } from '../api/cashCalculations'
import { getCashCategoryDisplay } from '../cashCategoryLabels'
import '../CashPage.css'

interface CashTransactionsTableProps {
  transactions: CashTransaction[]
  onEdit?: (tx: CashTransaction) => void
  onVoid?: (tx: CashTransaction) => void
}

export const CashTransactionsTable: FC<CashTransactionsTableProps> = ({
  transactions,
  onEdit,
  onVoid,
}) => {
  return (
    <div className="cash-transactions-table-wrapper">
      <Table
        data={transactions}
        keyExtractor={t => t.id}
        emptyMessage="Todavía no tenés movimientos de caja registrados."
        columns={[
          {
            header: 'Fecha / Hora',
            accessor: row => (
              <span className="font-mono text-xs text-secondary">
                {row.date ? `${row.date} ` : ''}
                {row.time}
              </span>
            ),
          },
          {
            header: 'Categoría',
            accessor: row => {
              const { label, variant } = getCashCategoryDisplay(row.category)
              return <Badge label={label} variant={variant} />
            },
          },
          {
            header: 'Tipo',
            accessor: row => (
              <div
                className={`cash-type-indicator ${row.type === 'income' ? 'text-success' : 'text-danger'}`}
              >
                <span>{row.type === 'income' ? '↑ Ingreso' : '↓ Egreso'}</span>
              </div>
            ),
          },
          {
            header: 'Entidad',
            accessor: row => <span className="cash-entity">{row.entity || '-'}</span>,
          },
          {
            header: 'Comprobante',
            accessor: row =>
              row.linkedVoucher ? (
                <span className="cash-voucher">{row.linkedVoucher}</span>
              ) : (
                <span className="text-tertiary">-</span>
              ),
          },
          {
            header: 'Descripción',
            accessor: row => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.125rem' }}>
                <span
                  style={{
                    textDecoration: row.status === 'voided' ? 'line-through' : 'none',
                    color: row.status === 'voided' ? 'var(--color-text-tertiary)' : undefined,
                  }}
                >
                  {row.description || '—'}
                </span>
                {row.status === 'voided' && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--color-danger)' }}>
                    Anulado: {row.voidReason || 'Sin motivo'}
                  </span>
                )}
              </div>
            ),
          },
          {
            header: 'Monto',
            align: 'right',
            accessor: row => {
              const currency = resolveTxCurrency(row)
              const isVoided = row.status === 'voided'
              return (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                  <span
                    className={`font-bold ${isVoided ? 'text-tertiary' : row.type === 'income' ? 'text-success' : 'text-danger'}`}
                    style={{ textDecoration: isVoided ? 'line-through' : 'none' }}
                  >
                    {row.type === 'income' ? '+' : '-'}
                    {formatCashAmount(row.amount, currency)}
                  </span>
                  {isVoided && <Badge label="Anulado" variant="danger" />}
                </div>
              )
            },
          },
          {
            header: 'Acciones',
            align: 'right',
            accessor: row =>
              row.status === 'voided' ? (
                <span className="text-tertiary text-xs">Auditado</span>
              ) : (
                <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                  {onEdit && (
                    <button
                      type="button"
                      className="client-btn-icon"
                      title="Editar descripción o comprobante"
                      aria-label="Editar movimiento"
                      onClick={() => onEdit(row)}
                    >
                      <Pencil size={14} aria-hidden="true" />
                    </button>
                  )}
                  {onVoid && (
                    <button
                      type="button"
                      className="client-btn-icon"
                      style={{ color: 'var(--color-danger)' }}
                      title="Anular con motivo"
                      aria-label="Anular movimiento"
                      onClick={() => onVoid(row)}
                    >
                      <Ban size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ),
          },
        ]}
      />
    </div>
  )
}

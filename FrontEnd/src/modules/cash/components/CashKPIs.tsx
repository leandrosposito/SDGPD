import { type FC } from 'react'
import { ArrowDownRight, ArrowUpRight, Wallet } from 'lucide-react'
import type { CashAggregates } from '../api/cash.service'
import { formatCashAmount } from '../api/cashCalculations'
import { getCashCategoryDisplay } from '../cashCategoryLabels'
import '../CashPage.css'

interface CashKPIsProps {
  aggregates: CashAggregates | undefined
}

export const CashKPIs: FC<CashKPIsProps> = ({ aggregates }) => {
  const ars = aggregates?.byCurrency.ARS ?? {
    currency: 'ARS' as const,
    initialBalance: aggregates?.initialBalance ?? 0,
    totalIncome: aggregates?.totalIncome ?? 0,
    totalExpense: aggregates?.totalExpense ?? 0,
    currentBalance: aggregates?.currentBalance ?? 0,
  }
  const usd = aggregates?.byCurrency.USD ?? {
    currency: 'USD' as const,
    initialBalance: 0,
    totalIncome: 0,
    totalExpense: 0,
    currentBalance: 0,
  }
  const expenseAnalysis = aggregates?.expenseAnalysis

  return (
    <div className="cash-kpis">
      <div className="cash-kpi-card cash-kpi-card--balance cash-kpi-card--ars">
        <div className="cash-kpi-card__header">
          <span className="cash-kpi-card__label">Saldo ARS</span>
          <span className="cash-kpi-card__icon" aria-hidden="true">
            <Wallet size={16} />
          </span>
        </div>
        <span className="cash-kpi-card__value">{formatCashAmount(ars.currentBalance, 'ARS')}</span>
        <div className="cash-kpi-card__flows">
          <span className="cash-kpi-card__flow cash-kpi-card__flow--income">
            <ArrowUpRight size={13} aria-hidden="true" />
            <span>Ingresos</span>
            <strong>{formatCashAmount(ars.totalIncome, 'ARS')}</strong>
          </span>
          <span className="cash-kpi-card__flow cash-kpi-card__flow--expense">
            <ArrowDownRight size={13} aria-hidden="true" />
            <span>Egresos</span>
            <strong>{formatCashAmount(ars.totalExpense, 'ARS')}</strong>
          </span>
        </div>
      </div>

      <div className="cash-kpi-card cash-kpi-card--balance cash-kpi-card--usd">
        <div className="cash-kpi-card__header">
          <span className="cash-kpi-card__label">Saldo USD</span>
          <span className="cash-kpi-card__icon" aria-hidden="true">
            <Wallet size={16} />
          </span>
        </div>
        <span className="cash-kpi-card__value">{formatCashAmount(usd.currentBalance, 'USD')}</span>
        <div className="cash-kpi-card__flows">
          <span className="cash-kpi-card__flow cash-kpi-card__flow--income">
            <ArrowUpRight size={13} aria-hidden="true" />
            <span>Ingresos</span>
            <strong>{formatCashAmount(usd.totalIncome, 'USD')}</strong>
          </span>
          <span className="cash-kpi-card__flow cash-kpi-card__flow--expense">
            <ArrowDownRight size={13} aria-hidden="true" />
            <span>Egresos</span>
            <strong>{formatCashAmount(usd.totalExpense, 'USD')}</strong>
          </span>
        </div>
      </div>

      <div className="cash-kpi-card">
        <div className="cash-kpi-card__header">
          <span className="cash-kpi-card__label">Ingresos ARS</span>
          <span className="cash-kpi-card__icon cash-kpi-card__icon--income" aria-hidden="true">
            <ArrowUpRight size={16} />
          </span>
        </div>
        <span className="cash-kpi-card__value text-success">
          +{formatCashAmount(ars.totalIncome, 'ARS')}
        </span>
      </div>

      <div className="cash-kpi-card">
        <div className="cash-kpi-card__header">
          <span className="cash-kpi-card__label">Egresos ARS</span>
          <span className="cash-kpi-card__icon cash-kpi-card__icon--expense" aria-hidden="true">
            <ArrowDownRight size={16} />
          </span>
        </div>
        <span className="cash-kpi-card__value text-danger">
          -{formatCashAmount(ars.totalExpense, 'ARS')}
        </span>
      </div>

      {expenseAnalysis && (
        <div className="cash-expense-widget">
          <div className="cash-expense-widget__header">
            <span className="cash-expense-widget__title">Análisis de egresos</span>
            <div
              className={`cash-expense-widget__trend ${expenseAnalysis.isNegativeTrend ? 'text-danger' : 'text-success'}`}
            >
              <span className="cash-expense-widget__trend-text">
                {expenseAnalysis.isNegativeTrend ? '+' : '-'}
                {expenseAnalysis.trendPercentage}% {expenseAnalysis.trendLabel}
              </span>
            </div>
          </div>

          <div className="cash-expense-widget__list">
            {expenseAnalysis.topCategories.length === 0 ? (
              <span
                style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}
              >
                Sin egresos registrados.
              </span>
            ) : (
              expenseAnalysis.topCategories.map(cat => {
                const categoryLabel = getCashCategoryDisplay(cat.category).label
                return (
                  <div key={cat.category} className="cash-expense-widget__item">
                    <div className="cash-expense-widget__item-info">
                      <span className="cash-expense-widget__item-name">{categoryLabel}</span>
                      <span className="cash-expense-widget__item-amount">
                        {formatCashAmount(cat.amount, 'ARS')}
                      </span>
                    </div>
                    <div
                      className="cash-expense-widget__bar-bg"
                      role="progressbar"
                      aria-label={`Participación de ${categoryLabel}`}
                      aria-valuenow={cat.percentage}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="cash-expense-widget__bar-fill"
                        style={{ width: `${cat.percentage}%` }}
                      />
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}

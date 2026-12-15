import { type FC } from 'react'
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
      <div className="cash-kpi-card cash-kpi-card--highlight">
        <span className="cash-kpi-card__label">Saldo ARS</span>
        <span className="cash-kpi-card__value">{formatCashAmount(ars.currentBalance, 'ARS')}</span>
        <span style={{ fontSize: '0.7rem', color: 'var(--color-text-tertiary)' }}>
          +{formatCashAmount(ars.totalIncome, 'ARS')} / -{formatCashAmount(ars.totalExpense, 'ARS')}
        </span>
      </div>

      <div className="cash-kpi-card cash-kpi-card--highlight">
        <span className="cash-kpi-card__label">Saldo USD</span>
        <span className="cash-kpi-card__value">{formatCashAmount(usd.currentBalance, 'USD')}</span>
        <span style={{ fontSize: '0.7rem', color: 'var(--color-text-tertiary)' }}>
          +{formatCashAmount(usd.totalIncome, 'USD')} / -{formatCashAmount(usd.totalExpense, 'USD')}
        </span>
      </div>

      <div className="cash-kpi-card">
        <span className="cash-kpi-card__label">Ingresos ARS</span>
        <span className="cash-kpi-card__value text-success">
          +{formatCashAmount(ars.totalIncome, 'ARS')}
        </span>
      </div>

      <div className="cash-kpi-card">
        <span className="cash-kpi-card__label">Egresos ARS</span>
        <span className="cash-kpi-card__value text-danger">
          -{formatCashAmount(ars.totalExpense, 'ARS')}
        </span>
      </div>

      {expenseAnalysis && (
        <div className="cash-expense-widget">
          <div className="cash-expense-widget__header">
            <span className="cash-expense-widget__title">Análisis de Gastos</span>
            <div
              className={`cash-expense-widget__trend ${expenseAnalysis.isNegativeTrend ? 'text-danger' : 'text-success'}`}
            >
              <span className="cash-expense-widget__trend-text">
                +{expenseAnalysis.trendPercentage}% {expenseAnalysis.trendLabel}
              </span>
            </div>
          </div>

          <div className="cash-expense-widget__list">
            {expenseAnalysis.topCategories.length === 0 ? (
              <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                Sin egresos registrados.
              </span>
            ) : (
              expenseAnalysis.topCategories.map(cat => (
                <div key={cat.category} className="cash-expense-widget__item">
                  <div className="cash-expense-widget__item-info">
                    <span className="cash-expense-widget__item-name">
                      {getCashCategoryDisplay(cat.category).label}
                    </span>
                    <span className="cash-expense-widget__item-amount">
                      {formatCashAmount(cat.amount, 'ARS')}
                    </span>
                  </div>
                  <div className="cash-expense-widget__bar-bg">
                    <div
                      className="cash-expense-widget__bar-fill"
                      style={{ width: `${cat.percentage}%` }}
                    ></div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

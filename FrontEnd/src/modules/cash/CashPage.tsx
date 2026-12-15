import { useEffect, useMemo, useState, type FC } from 'react'
import { ArrowLeftRight, Plus, RefreshCw, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { Pagination } from '@/shared/components/ui/Pagination'
import { ErrorBoundary } from '@/shared/components/ui/ErrorBoundary'
import { ErrorState } from '@/shared/components/ui/ErrorState'
import { LoadingState } from '@/shared/components/ui/LoadingState'
import { FetchingOverlay } from '@/shared/components/ui/FetchingOverlay'
import { Badge } from '@/shared/components/ui/Badge'
import { Modal } from '@/shared/components/ui/Modal'
import { ExportButton, type ExportColumn } from '@/shared/components/ui/ExportButton'
import { usePagedQuery } from '@/shared/hooks/usePagedQuery'
import { useCachedQuery, CACHE_STALE_TIME } from '@/shared/hooks/useCachedQuery'
import { useUrlListState } from '@/shared/hooks/useUrlListState'
import { useSessionStore } from '@/shared/state/useSessionStore'
import type { CashCurrency, CashTransaction, ReceivablePayable } from '@/shared/types/cash.types'
import { CashKPIs } from './components/CashKPIs'
import { CashTransactionsTable } from './components/CashTransactionsTable'
import { NewTransactionModal } from './components/NewTransactionModal'
import { CashClosingModal } from './components/CashClosingModal'
import {
  ConversionModal,
  NewAccountModal,
  NewReceivableModal,
  TransferModal,
} from './components/FinanceToolsModals'
import { formatCashAmount, resolveTxCurrency } from './api/cashCalculations'
import {
  getCashTransactionsPage,
  createCashTransaction,
  updateCashTransaction,
  voidCashTransaction,
  exportCashTransactions,
  getCashClosingsHistory,
  closeCash,
  listCashAccountsSnapshot,
  createCashAccount,
  transferBetweenAccounts,
  convertCurrencyExplicitly,
  listCurrencyConversionsSnapshot,
  listReceivablesSnapshot,
  createReceivable,
  registerReceivablePayment,
  type CashMovementsQueryFilters,
  type CashTransactionFormInput,
} from './api/cash.service'
import './CashPage.css'

type FinanceTab = 'ledger' | 'accounts' | 'receivables' | 'closings'

const cashExportColumns: ExportColumn<CashTransaction>[] = [
  { header: 'Fecha', accessor: t => t.date ?? '' },
  { header: 'Hora', accessor: t => t.time },
  { header: 'Moneda', accessor: t => resolveTxCurrency(t) },
  { header: 'Tipo', accessor: t => (t.type === 'income' ? 'Ingreso' : 'Egreso') },
  { header: 'Estado', accessor: t => (t.status === 'voided' ? 'Anulado' : 'Activo') },
  { header: 'Categoría', accessor: t => t.category },
  { header: 'Entidad', accessor: t => t.entity ?? '' },
  { header: 'Comprobante', accessor: t => t.linkedVoucher ?? '' },
  { header: 'Descripción', accessor: t => t.description },
  { header: 'Monto', accessor: t => t.amount },
  { header: 'Motivo Anulación', accessor: t => t.voidReason ?? '' },
]

export const CashPage: FC = () => {
  const empresaId = useSessionStore(s => s.session?.company.id)
  const actorName = useSessionStore(s => s.session?.fullName ?? 'INNOV')

  const [activeTab, setActiveTab] = useState<FinanceTab>('ledger')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isClosingModalOpen, setIsClosingModalOpen] = useState(false)
  const [isClosing, setIsClosing] = useState(false)
  const [currencyFilter, setCurrencyFilter] = useState<CashCurrency | ''>('')

  const [isNewAccountOpen, setIsNewAccountOpen] = useState(false)
  const [isTransferOpen, setIsTransferOpen] = useState(false)
  const [isConvertOpen, setIsConvertOpen] = useState(false)
  const [isNewReceivableOpen, setIsNewReceivableOpen] = useState(false)

  // Modal de pago parcial/total de cuenta por cobrar/pagar
  const [payingRec, setPayingRec] = useState<ReceivablePayable | null>(null)
  const [payAmount, setPayAmount] = useState(0)
  const [payAccountId, setPayAccountId] = useState('')
  const [payNote, setPayNote] = useState('')
  const [isPaying, setIsPaying] = useState(false)

  // Counter para refrescar snapshots locales cuando cambian cuentas/conversiones/cuentas por cobrar
  const [, setFinanceTick] = useState(0)

  // Modal de edicion controlada
  const [editingTx, setEditingTx] = useState<CashTransaction | null>(null)
  const [editEntity, setEditEntity] = useState('')
  const [editVoucher, setEditVoucher] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [isSavingEdit, setIsSavingEdit] = useState(false)

  // Modal de anulacion con motivo
  const [voidingTx, setVoidingTx] = useState<CashTransaction | null>(null)
  const [voidReason, setVoidReason] = useState('')
  const [isVoiding, setIsVoiding] = useState(false)

  const filters: CashMovementsQueryFilters = useMemo(
    () => ({
      empresaId: empresaId ?? '',
      currency: currencyFilter || undefined,
    }),
    [empresaId, currencyFilter]
  )

  const urlState = useUrlListState()

  const {
    items: transactions,
    aggregates,
    page,
    pageSize,
    totalItems,
    totalPages,
    isLoading,
    isFetching,
    error,
    setPage,
    setPageSize,
    refetch,
  } = usePagedQuery(getCashTransactionsPage, filters, {
    enabled: Boolean(empresaId),
    page: urlState.page,
    onPageChange: urlState.setPage,
  })

  useEffect(() => {
    if (error) toast.error('No se pudo cargar el movimiento de caja.')
  }, [error])

  const { data: closingsHistory = [], refetch: refetchClosings } = useCachedQuery(
    'cash-closings-history',
    undefined,
    signal => getCashClosingsHistory(empresaId ?? '', signal),
    { enabled: Boolean(empresaId), staleTime: CACHE_STALE_TIME.OPERATIONAL }
  )

  const accounts = listCashAccountsSnapshot()
  const conversions = listCurrencyConversionsSnapshot()
  const receivables = listReceivablesSnapshot()

  const today = new Date().toISOString().slice(0, 10)
  const closedCurrenciesToday: CashCurrency[] = closingsHistory
    .filter(c => c.closedAt.slice(0, 10) === today)
    .map(c => c.currency ?? 'ARS')
  const allCurrenciesClosed =
    closedCurrenciesToday.includes('ARS') && closedCurrenciesToday.includes('USD')

  const pendingReceivablesARS = receivables
    .filter(r => r.kind === 'receivable' && r.currency === 'ARS' && r.status !== 'paid')
    .reduce((acc, r) => acc + Math.max(0, r.totalAmount - r.paidAmount), 0)
  const pendingReceivablesUSD = receivables
    .filter(r => r.kind === 'receivable' && r.currency === 'USD' && r.status !== 'paid')
    .reduce((acc, r) => acc + Math.max(0, r.totalAmount - r.paidAmount), 0)

  const handleConfirmClosing = async (input: {
    currency: CashCurrency
    countedAmount: number
    notes: string
  }) => {
    if (!empresaId) {
      toast.error('Todavía no hay una sesión activa.')
      return
    }
    setIsClosing(true)
    try {
      const result = await closeCash(empresaId, input)
      if (!result.success) {
        toast.error(
          result.reason === 'already-closed'
            ? `La caja en ${input.currency} ya está cerrada hoy.`
            : 'El monto contado no es válido.'
        )
        return
      }
      toast.success(`Caja (${input.currency}) cerrada y registrada.`)
      setIsClosingModalOpen(false)
      refetchClosings()
      refetch()
    } catch {
      toast.error('No se pudo cerrar la caja.')
    } finally {
      setIsClosing(false)
    }
  }

  const handleSaveTransaction = async (
    data: CashTransactionFormInput,
    options: { keepOpen: boolean }
  ) => {
    if (!empresaId) {
      toast.error('Todavía no hay una sesión activa.')
      return
    }
    try {
      await createCashTransaction(empresaId, data)
      toast.success('Movimiento guardado con éxito.')
      refetch()
      setFinanceTick(t => t + 1)
      if (!options.keepOpen) setIsModalOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar el movimiento.')
    }
  }

  function openEditModal(tx: CashTransaction) {
    setEditingTx(tx)
    setEditEntity(tx.entity ?? '')
    setEditVoucher(tx.linkedVoucher ?? '')
    setEditDesc(tx.description)
  }

  async function handleConfirmEdit() {
    if (!empresaId || !editingTx) return
    setIsSavingEdit(true)
    try {
      await updateCashTransaction(empresaId, editingTx.id, {
        entity: editEntity,
        linkedVoucher: editVoucher,
        description: editDesc,
      })
      toast.success('Movimiento actualizado.')
      setEditingTx(null)
      refetch()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo editar el movimiento.')
    } finally {
      setIsSavingEdit(false)
    }
  }

  function openVoidModal(tx: CashTransaction) {
    setVoidingTx(tx)
    setVoidReason('')
  }

  async function handleConfirmVoid() {
    if (!empresaId || !voidingTx) return
    if (!voidReason.trim()) {
      toast.error('Indicá el motivo de anulación.')
      return
    }
    setIsVoiding(true)
    try {
      await voidCashTransaction(empresaId, voidingTx.id, voidReason)
      toast.success('Movimiento anulado y auditado.')
      setVoidingTx(null)
      refetch()
      setFinanceTick(t => t + 1)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo anular el movimiento.')
    } finally {
      setIsVoiding(false)
    }
  }

  function openPayReceivableModal(rec: ReceivablePayable) {
    const pending = Math.max(0, rec.totalAmount - rec.paidAmount)
    const defaultAcc = accounts.find(a => a.currency === rec.currency && a.isDefault)
    setPayingRec(rec)
    setPayAmount(pending)
    setPayAccountId(defaultAcc?.id ?? accounts.find(a => a.currency === rec.currency)?.id ?? '')
    setPayNote('')
  }

  async function handleConfirmPayReceivable() {
    if (!empresaId || !payingRec) return
    setIsPaying(true)
    try {
      await registerReceivablePayment(empresaId, payingRec.id, payAmount, payAccountId || undefined, payNote)
      toast.success('Pago/cobro aplicado y registrado en Caja.')
      setPayingRec(null)
      refetch()
      setFinanceTick(t => t + 1)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo registrar el cobro/pago.')
    } finally {
      setIsPaying(false)
    }
  }

  return (
    <div className="cash-page page-enter">
      <header className="page-header">
        <div>
          <h2 className="page-header__title">Finanzas y Caja</h2>
          <p className="page-header__subtitle">
            Cuentas separadas en ARS y USD, conversiones explícitas, cuentas por cobrar y auditoría
          </p>
        </div>
        <div className="page-header__actions">
          <ExportButton
            fileNamePrefix="caja"
            columns={cashExportColumns}
            fetchRows={() => exportCashTransactions(filters)}
          />
          <button
            className="client-modal-btn client-modal-btn--outline"
            onClick={() => setIsClosingModalOpen(true)}
            disabled={allCurrenciesClosed || !aggregates}
          >
            Cierre de Caja
          </button>
          <button
            className="client-modal-btn client-modal-btn--primary"
            onClick={() => setIsModalOpen(true)}
            disabled={allCurrenciesClosed}
          >
            + Nuevo Movimiento
          </button>
        </div>
      </header>

      {closedCurrenciesToday.length > 0 && (
        <p className="cash-closing-banner" role="status">
          Cierre registrado hoy para: {closedCurrenciesToday.join(' y ')}.
        </p>
      )}

      {/* Sub-navegación del módulo financiero */}
      <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
        {(
          [
            ['ledger', 'Libro Diario'],
            ['accounts', `Cuentas y Conversiones (${accounts.length})`],
            ['receivables', `Por Cobrar / Pagar (${receivables.filter(r => r.status !== 'paid').length})`],
            ['closings', `Cierres (${closingsHistory.length})`],
          ] as Array<[FinanceTab, string]>
        ).map(([tabKey, label]) => (
          <button
            key={tabKey}
            type="button"
            className={`client-modal-btn ${activeTab === tabKey ? 'client-modal-btn--primary' : 'client-modal-btn--outline'}`}
            style={{ height: '2.25rem', padding: '0 0.9rem', fontSize: '0.8125rem' }}
            onClick={() => setActiveTab(tabKey)}
          >
            {label}
          </button>
        ))}
      </div>

      {!empresaId || isLoading ? (
        <LoadingState message="Cargando caja..." />
      ) : error ? (
        <ErrorState message="No se pudo cargar la caja." onRetry={refetch} />
      ) : (
        <>
          <CashKPIs aggregates={aggregates} />

          {activeTab === 'ledger' && (
            <div className="cash-page__table-container">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 'var(--space-3)',
                  flexWrap: 'wrap',
                }}
              >
                <h3 className="cash-page__table-title">Libro Diario (Movimientos Unificados)</h3>
                <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                  {(['', 'ARS', 'USD'] as const).map(cur => (
                    <button
                      key={cur || 'all'}
                      type="button"
                      className={`client-modal-btn ${currencyFilter === cur ? 'client-modal-btn--primary' : 'client-modal-btn--outline'}`}
                      style={{ height: '2rem', padding: '0 0.75rem', fontSize: '0.75rem' }}
                      onClick={() => setCurrencyFilter(cur)}
                    >
                      {cur === '' ? 'Todas' : cur}
                    </button>
                  ))}
                </div>
              </div>

              <ErrorBoundary
                fallbackTitle="No se pudo mostrar el libro diario."
                fallbackMessage="Intentá de nuevo o volvé al inicio."
              >
                <FetchingOverlay isFetching={isFetching}>
                  <CashTransactionsTable
                    transactions={transactions}
                    onEdit={openEditModal}
                    onVoid={openVoidModal}
                  />
                </FetchingOverlay>
                <Pagination
                  currentPage={page}
                  totalPages={totalPages}
                  totalItems={totalItems}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={setPageSize}
                />
              </ErrorBoundary>
            </div>
          )}

          {activeTab === 'accounts' && (
            <div className="cash-page__table-container" style={{ gap: 'var(--space-4)' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 'var(--space-2)',
                }}
              >
                <h3 className="cash-page__table-title">Cuentas de Caja, Banco y Billeteras</h3>
                <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="client-modal-btn client-modal-btn--outline"
                    style={{ height: '2.1rem', padding: '0 0.75rem', fontSize: '0.75rem' }}
                    onClick={() => setIsTransferOpen(true)}
                  >
                    <ArrowLeftRight size={14} /> Transferencia
                  </button>
                  <button
                    type="button"
                    className="client-modal-btn client-modal-btn--outline"
                    style={{ height: '2.1rem', padding: '0 0.75rem', fontSize: '0.75rem' }}
                    onClick={() => setIsConvertOpen(true)}
                  >
                    <RefreshCw size={14} /> Conversión ARS ↔ USD
                  </button>
                  <button
                    type="button"
                    className="client-modal-btn client-modal-btn--primary"
                    style={{ height: '2.1rem', padding: '0 0.75rem', fontSize: '0.75rem' }}
                    onClick={() => setIsNewAccountOpen(true)}
                  >
                    <Plus size={14} /> Nueva Cuenta
                  </button>
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(15rem, 1fr))',
                  gap: 'var(--space-3)',
                }}
              >
                {accounts.map(acc => (
                  <div
                    key={acc.id}
                    style={{
                      padding: 'var(--space-4)',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--color-bg-base)',
                      border: '0.0625rem solid var(--color-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Wallet size={14} /> {acc.name}
                      </span>
                      <Badge label={acc.currency} variant={acc.currency === 'USD' ? 'accent' : 'info'} />
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-tertiary)' }}>
                      {acc.kind === 'cash' ? 'Caja Efectivo' : acc.kind === 'bank' ? 'Banco' : 'Billetera Digital'}
                    </span>
                    <strong style={{ fontSize: '1.15rem', marginTop: '0.25rem' }}>
                      {formatCashAmount(acc.currentBalance, acc.currency)}
                    </strong>
                  </div>
                ))}
              </div>

              <h4 style={{ fontSize: 'var(--font-size-sm)', marginTop: 'var(--space-2)' }}>
                Historial de Conversiones Explícitas ARS ↔ USD ({conversions.length})
              </h4>
              {conversions.length === 0 ? (
                <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                  Todavía no hay conversiones registradas. ARS y USD nunca se suman automáticamente sin conversión.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {conversions.map(cv => (
                    <div
                      key={cv.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: 'var(--space-3)',
                        background: 'var(--color-bg-base)',
                        border: '0.0625rem solid var(--color-border)',
                        borderRadius: 'var(--radius-md)',
                        fontSize: 'var(--font-size-xs)',
                      }}
                    >
                      <div>
                        <strong>
                          {formatCashAmount(cv.originalAmount, cv.originalCurrency)} →{' '}
                          {formatCashAmount(cv.convertedAmount, cv.targetCurrency)}
                        </strong>{' '}
                        (TC {cv.exchangeRate})
                        {cv.notes ? ` · ${cv.notes}` : ''}
                      </div>
                      <span style={{ color: 'var(--color-text-tertiary)' }}>
                        {cv.date} · {cv.createdBy}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'receivables' && (
            <div className="cash-page__table-container" style={{ gap: 'var(--space-4)' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 'var(--space-2)',
                }}
              >
                <div>
                  <h3 className="cash-page__table-title">Cuentas por Cobrar y por Pagar</h3>
                  <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                    Pendiente por cobrar: {formatCashAmount(pendingReceivablesARS, 'ARS')} ·{' '}
                    {formatCashAmount(pendingReceivablesUSD, 'USD')}
                  </p>
                </div>
                <button
                  type="button"
                  className="client-modal-btn client-modal-btn--primary"
                  style={{ height: '2.1rem', padding: '0 0.75rem', fontSize: '0.75rem' }}
                  onClick={() => setIsNewReceivableOpen(true)}
                >
                  <Plus size={14} /> Nueva Cuenta por Cobrar / Pagar
                </button>
              </div>

              {receivables.length === 0 ? (
                <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-tertiary)' }}>
                  No hay cuotas o facturas pendientes registradas. Creá una cuenta por cobrar asociada a un contrato o proyecto.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                  {receivables.map(rec => {
                    const pending = Math.max(0, rec.totalAmount - rec.paidAmount)
                    return (
                      <div
                        key={rec.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: 'var(--space-3)',
                          background: 'var(--color-bg-base)',
                          border: '0.0625rem solid var(--color-border)',
                          borderRadius: 'var(--radius-md)',
                          gap: 'var(--space-3)',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                            <Badge
                              label={rec.kind === 'receivable' ? 'Por Cobrar' : 'Por Pagar'}
                              variant={rec.kind === 'receivable' ? 'info' : 'warning'}
                            />
                            <strong>{rec.entityName}</strong>
                            <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
                              Vence: {rec.dueDate}
                            </span>
                          </div>
                          <div style={{ fontSize: 'var(--font-size-xs)', marginTop: '0.25rem' }}>
                            {rec.concept} {rec.contractNumber ? `(${rec.contractNumber})` : ''}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                          <div style={{ textAlign: 'right', fontSize: 'var(--font-size-xs)' }}>
                            <div>
                              Total: <strong>{formatCashAmount(rec.totalAmount, rec.currency)}</strong>
                            </div>
                            <div style={{ color: pending > 0 ? 'var(--color-warning)' : 'var(--color-success)' }}>
                              Saldo: {formatCashAmount(pending, rec.currency)}
                            </div>
                          </div>
                          {rec.status !== 'paid' ? (
                            <button
                              type="button"
                              className="client-modal-btn client-modal-btn--primary"
                              style={{ height: '2rem', padding: '0 0.75rem', fontSize: '0.75rem' }}
                              onClick={() => openPayReceivableModal(rec)}
                            >
                              {rec.kind === 'receivable' ? 'Registrar Cobro' : 'Registrar Pago'}
                            </button>
                          ) : (
                            <Badge label="Saldado" variant="success" />
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'closings' && (
            <div className="cash-page__table-container">
              <h3 className="cash-page__table-title">Historial de Cierres</h3>
              {closingsHistory.length === 0 ? (
                <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-tertiary)' }}>
                  Todavía no se registraron cierres de caja.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {closingsHistory.map(c => {
                    const cur = c.currency ?? 'ARS'
                    return (
                      <div
                        key={c.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: 'var(--space-3)',
                          background: 'var(--color-bg-base)',
                          border: '0.0625rem solid var(--color-border)',
                          borderRadius: 'var(--radius-md)',
                          fontSize: 'var(--font-size-sm)',
                          gap: 'var(--space-3)',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <strong>{cur}</strong> · {new Date(c.closedAt).toLocaleString('es-AR')}
                          {c.notes && (
                            <span style={{ color: 'var(--color-text-tertiary)' }}> · {c.notes}</span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 'var(--space-4)' }}>
                          <span>Sistema: {formatCashAmount(c.systemBalance, cur)}</span>
                          <span>Contado: {formatCashAmount(c.countedAmount, cur)}</span>
                          <span
                            style={{
                              color:
                                c.difference === 0
                                  ? 'var(--color-success)'
                                  : c.difference > 0
                                    ? 'var(--color-info)'
                                    : 'var(--color-danger)',
                              fontWeight: 600,
                            }}
                          >
                            {c.difference === 0
                              ? 'Cuadrado'
                              : `Dif: ${formatCashAmount(c.difference, cur)}`}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <CashClosingModal
        isOpen={isClosingModalOpen}
        onClose={() => setIsClosingModalOpen(false)}
        balancesByCurrency={{
          ARS: aggregates?.byCurrency.ARS.currentBalance ?? 0,
          USD: aggregates?.byCurrency.USD.currentBalance ?? 0,
        }}
        closedCurrenciesToday={closedCurrenciesToday}
        isSaving={isClosing}
        onConfirm={input => void handleConfirmClosing(input)}
      />

      <NewTransactionModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveTransaction}
      />

      <NewAccountModal
        isOpen={isNewAccountOpen}
        onClose={() => setIsNewAccountOpen(false)}
        onCreate={input => {
          createCashAccount(input)
          toast.success('Cuenta creada.')
          setFinanceTick(t => t + 1)
        }}
      />

      <TransferModal
        isOpen={isTransferOpen}
        onClose={() => setIsTransferOpen(false)}
        accounts={accounts}
        onTransfer={input => {
          try {
            transferBetweenAccounts({ ...input, actorName })
            toast.success('Transferencia registrada en Libro Diario.')
            refetch()
            setFinanceTick(t => t + 1)
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'No se pudo transferir.')
          }
        }}
      />

      <ConversionModal
        isOpen={isConvertOpen}
        onClose={() => setIsConvertOpen(false)}
        accounts={accounts}
        onConvert={input => {
          try {
            convertCurrencyExplicitly({ ...input, actorName })
            toast.success('Conversión ARS ↔ USD registrada con trazabilidad.')
            refetch()
            setFinanceTick(t => t + 1)
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'No se pudo convertir.')
          }
        }}
      />

      <NewReceivableModal
        isOpen={isNewReceivableOpen}
        onClose={() => setIsNewReceivableOpen(false)}
        onCreate={input => {
          createReceivable(input)
          toast.success('Cuenta por cobrar/pagar creada.')
          setFinanceTick(t => t + 1)
        }}
      />

      <Modal
        isOpen={Boolean(payingRec)}
        onClose={() => setPayingRec(null)}
        title={payingRec?.kind === 'receivable' ? 'Registrar Cobro' : 'Registrar Pago'}
        size="sm"
        footer={
          <div className="client-modal-footer">
            <button
              type="button"
              className="client-modal-btn client-modal-btn--outline"
              onClick={() => setPayingRec(null)}
              disabled={isPaying}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="client-modal-btn client-modal-btn--primary"
              onClick={() => void handleConfirmPayReceivable()}
              disabled={isPaying || !(payAmount > 0)}
            >
              {isPaying ? 'Aplicando...' : 'Confirmar en Caja'}
            </button>
          </div>
        }
      >
        {payingRec && (
          <div className="client-form-col">
            <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
              {payingRec.entityName} — {payingRec.concept}
            </p>
            <div className="client-form-group">
              <label className="client-form-label">Monto ({payingRec.currency})</label>
              <input
                type="number"
                min={0.01}
                step="0.01"
                max={Math.max(0, payingRec.totalAmount - payingRec.paidAmount)}
                className="client-form-input"
                value={payAmount}
                onChange={e => setPayAmount(Number(e.target.value))}
              />
            </div>
            <div className="client-form-group">
              <label className="client-form-label">Cuenta ({payingRec.currency})</label>
              <select
                className="client-form-select"
                value={payAccountId}
                onChange={e => setPayAccountId(e.target.value)}
              >
                {accounts
                  .filter(a => a.currency === payingRec.currency)
                  .map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="client-form-group">
              <label className="client-form-label">Observación</label>
              <input
                type="text"
                className="client-form-input"
                placeholder="Ej: Pago parcial transferencia #123"
                value={payNote}
                onChange={e => setPayNote(e.target.value)}
              />
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(editingTx)}
        onClose={() => setEditingTx(null)}
        title="Editar Detalle del Movimiento"
        size="sm"
        footer={
          <div className="client-modal-footer">
            <button
              type="button"
              className="client-modal-btn client-modal-btn--outline"
              onClick={() => setEditingTx(null)}
              disabled={isSavingEdit}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="client-modal-btn client-modal-btn--primary"
              onClick={() => void handleConfirmEdit()}
              disabled={isSavingEdit}
            >
              {isSavingEdit ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        }
      >
        <div className="client-form-col">
          <div className="client-form-group">
            <label className="client-form-label">Entidad</label>
            <input
              type="text"
              className="client-form-input"
              value={editEntity}
              onChange={e => setEditEntity(e.target.value)}
            />
          </div>
          <div className="client-form-group">
            <label className="client-form-label">Comprobante</label>
            <input
              type="text"
              className="client-form-input"
              value={editVoucher}
              onChange={e => setEditVoucher(e.target.value)}
            />
          </div>
          <div className="client-form-group">
            <label className="client-form-label">Descripción</label>
            <textarea
              className="client-form-input client-form-input--textarea"
              value={editDesc}
              onChange={e => setEditDesc(e.target.value)}
            />
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(voidingTx)}
        onClose={() => setVoidingTx(null)}
        title="Anular Movimiento (con registro de auditoría)"
        size="sm"
        footer={
          <div className="client-modal-footer">
            <button
              type="button"
              className="client-modal-btn client-modal-btn--outline"
              onClick={() => setVoidingTx(null)}
              disabled={isVoiding}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="client-modal-btn client-modal-btn--primary"
              style={{ background: 'var(--color-danger)' }}
              onClick={() => void handleConfirmVoid()}
              disabled={isVoiding || !voidReason.trim()}
            >
              {isVoiding ? 'Anulando...' : 'Confirmar Anulación'}
            </button>
          </div>
        }
      >
        <div className="client-form-col">
          <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)' }}>
            El movimiento no se borra del libro diario: queda marcado como <strong>Anulado</strong> y
            se descuenta del saldo de{' '}
            <strong>{voidingTx ? resolveTxCurrency(voidingTx) : 'ARS'}</strong>.
          </p>
          <div className="client-form-group">
            <label className="client-form-label">
              Motivo de anulación <span className="text-danger">*</span>
            </label>
            <textarea
              className="client-form-input client-form-input--textarea"
              placeholder="Ej: Error de carga, pago duplicado o devolución..."
              value={voidReason}
              onChange={e => setVoidReason(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}

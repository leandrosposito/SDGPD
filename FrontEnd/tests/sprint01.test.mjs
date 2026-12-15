import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeAllCurrencySummaries,
  formatCashAmount,
} from '../src/modules/cash/api/cashCalculations.ts'
import { progressFromMilestones } from '../src/modules/projects/api/projectProgress.ts'
import { parseInnovBackupJson } from '../src/modules/settings/api/backupSchema.ts'
import { computeQuoteTotals } from '../src/modules/quotes/api/quoteCalculations.ts'
import { computeCashClosingDifference } from '../src/shared/utils/cashClosing.ts'

test('Caja: separa saldos ARS y USD sin mezclarlos y excluye movimientos anulados', () => {
  const summaries = computeAllCurrencySummaries([
    { id: '1', type: 'income', currency: 'ARS', amount: 150000, status: 'active' },
    { id: '2', type: 'expense', currency: 'ARS', amount: 40000, status: 'active' },
    { id: '3', type: 'income', currency: 'USD', amount: 1200, status: 'active' },
    { id: '4', type: 'expense', currency: 'USD', amount: 200, status: 'active' },
    { id: '5', type: 'income', currency: 'USD', amount: 5000, status: 'voided' },
  ])

  assert.equal(summaries.ARS.totalIncome, 150000)
  assert.equal(summaries.ARS.totalExpense, 40000)
  assert.equal(summaries.ARS.currentBalance, 110000)

  assert.equal(summaries.USD.totalIncome, 1200)
  assert.equal(summaries.USD.totalExpense, 200)
  assert.equal(summaries.USD.currentBalance, 1000)
})

test('Caja: formatCashAmount distingue USD y ARS', () => {
  assert.match(formatCashAmount(1200, 'USD'), /^USD\s+1\.200/)
  assert.match(formatCashAmount(15000, 'ARS'), /15\.000/)
})

test('Caja: computeCashClosingDifference detecta cuadrado, sobrante y faltante sin error de flotante', () => {
  assert.deepEqual(computeCashClosingDifference(1000.1 + 2000.2, 3000.3), {
    difference: 0,
    kind: 'balanced',
  })
  assert.deepEqual(computeCashClosingDifference(1000, 1250), {
    difference: 250,
    kind: 'surplus',
  })
  assert.deepEqual(computeCashClosingDifference(1000, 900), {
    difference: -100,
    kind: 'shortage',
  })
})

test('Proyectos: progressFromMilestones calcula el porcentaje y respeta fallback si no hay hitos', () => {
  assert.equal(progressFromMilestones([], 35), 35)
  assert.equal(
    progressFromMilestones([{ completed: true }, { completed: false }, { completed: true }], 0),
    67
  )
  assert.equal(progressFromMilestones([{ completed: true }, { completed: true }], 0), 100)
})

test('Backup: parseInnovBackupJson acepta v2 valido y rechaza archivos corruptos', () => {
  const validPayload = JSON.stringify({
    version: 2,
    exportedAt: '2026-12-09T10:00:00.000Z',
    company: 'INNOV Company',
    companyProfile: {
      tradeName: 'INNOV Company',
      legalName: 'INNOV Company',
    },
    clients: [{ id: 'cli-1', clientName: 'Cliente Uno' }],
    projects: [{ id: 'prj-1', code: 'PRJ-001', name: 'Web Open Source' }],
    contracts: [{ id: 'ctr-1', contractNumber: 'CTR-001', title: 'Contrato Base' }],
    cashTransactions: [{ id: 'ctx-1', type: 'income', amount: 500 }],
    cashClosings: [
      {
        id: 'cls-1',
        closedAt: '2026-12-09T20:00:00.000Z',
        systemBalance: 500,
        countedAmount: 500,
        difference: 0,
      },
    ],
  })

  const ok = parseInnovBackupJson(validPayload)
  assert.equal(ok.ok, true)

  const invalidJson = parseInnovBackupJson('{esto no es json')
  assert.equal(invalidJson.ok, false)

  const missingArrays = parseInnovBackupJson(JSON.stringify({ version: 2, company: 'INNOV' }))
  assert.equal(missingArrays.ok, false)
})

test('Presupuestos: computeQuoteTotals calcula subtotales, descuentos e impuestos', () => {
  const result = computeQuoteTotals(
    [
      {
        name: 'Desarrollo MVP',
        description: 'Backend + Frontend',
        quantity: 2,
        unit: 'sprint',
        unitPrice: 1000,
        discountPercent: 10,
      },
      {
        name: 'Deploy VPS',
        description: 'Docker + SSL',
        quantity: 1,
        unit: 'unidad',
        unitPrice: 200,
        discountPercent: 0,
      },
    ],
    21
  )

  assert.equal(result.subtotal, 2200)
  assert.equal(result.discountTotal, 200)
  assert.equal(result.taxAmount, 420)
  assert.equal(result.total, 2420)
})

test('Backup v3: acepta modulos extendidos (oportunidades, presupuestos, tareas, docs, cuentas)', () => {
  const v3Payload = JSON.stringify({
    version: 3,
    exportedAt: '2026-12-09T12:00:00.000Z',
    company: 'INNOV Company',
    clients: [{ id: 'cli-1', clientName: 'Acme' }],
    projects: [{ id: 'prj-1', code: 'PRJ-001', name: 'ERP' }],
    contracts: [{ id: 'ctr-1', contractNumber: 'CTR-001', title: 'Contrato' }],
    cashTransactions: [{ id: 'ctx-1', type: 'income', amount: 1500 }],
    opportunities: [{ id: 'opp-1', code: 'OPP-001' }],
    quotes: [{ id: 'qt-1', quoteNumber: 'PRE-001' }],
    tasks: [{ id: 'tsk-1', code: 'TSK-001' }],
    documents: [{ id: 'doc-1', code: 'DOC-001' }],
    cashAccounts: [{ id: 'acc-usd', name: 'Cuenta USD' }],
    receivables: [{ id: 'rec-1', totalAmount: 1000 }],
  })
  const parsed = parseInnovBackupJson(v3Payload)
  assert.equal(parsed.ok, true)
})

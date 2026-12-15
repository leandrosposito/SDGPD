import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeAllCurrencySummaries,
  formatCashAmount,
  resolveTxCurrency,
} from '../src/modules/cash/api/cashCalculations.ts'
import { computeCashClosingDifference, isValidCountedAmount } from '../src/shared/utils/cashClosing.ts'
import {
  CONNECTABLE_SERVICES,
  parseHttpServices,
  ServiceModesError,
} from '../src/shared/api/serviceModes.ts'

test('Finanzas: ARS y USD nunca se suman juntos y movimientos anulados no alteran saldos', () => {
  const summaries = computeAllCurrencySummaries([
    { id: '1', type: 'income', currency: 'ARS', amount: 500000, status: 'active' },
    { id: '2', type: 'expense', currency: 'ARS', amount: 120000, status: 'active' },
    { id: '3', type: 'income', currency: 'USD', amount: 2500, status: 'active' },
    { id: '4', type: 'expense', currency: 'USD', amount: 500, status: 'active' },
    { id: '5', type: 'income', currency: 'ARS', amount: 999999, status: 'voided' },
    { id: '6', type: 'expense', currency: 'USD', amount: 9999, status: 'voided' },
  ])

  assert.equal(summaries.ARS.currentBalance, 380000)
  assert.equal(summaries.USD.currentBalance, 2000)
  assert.equal(resolveTxCurrency({}), 'ARS')
  assert.equal(resolveTxCurrency({ currency: 'USD' }), 'USD')
})

test('Finanzas: conversion explicita USD -> ARS y ARS -> USD conserva precision de 2 decimales', () => {
  const usdToArs = Math.round(150 * 1150.5 * 100) / 100
  const arsToUsd = Math.round((230000 / 1150) * 100) / 100
  assert.equal(usdToArs, 172575)
  assert.equal(arsToUsd, 200)
  assert.match(formatCashAmount(usdToArs, 'ARS'), /172\.575/)
  assert.match(formatCashAmount(arsToUsd, 'USD'), /^USD\s+200/)
})

test('Finanzas: cierre de caja valida montos finitos no negativos y diferencia exacta', () => {
  assert.equal(isValidCountedAmount(0), true)
  assert.equal(isValidCountedAmount(-1), false)
  assert.equal(isValidCountedAmount(Number.NaN), false)
  assert.deepEqual(computeCashClosingDifference(10000, 10000), {
    difference: 0,
    kind: 'balanced',
  })
  assert.deepEqual(computeCashClosingDifference(10000, 10500), {
    difference: 500,
    kind: 'surplus',
  })
  assert.deepEqual(computeCashClosingDifference(10000, 9800), {
    difference: -200,
    kind: 'shortage',
  })
})

test('Configuracion HTTP: serviceModes exige auth cuando se habilita innov', () => {
  assert.throws(() => parseHttpServices('innov'), ServiceModesError)
  const valid = parseHttpServices('auth,session,innov')
  assert.equal(valid.has('innov'), true)
  assert.equal(valid.has('auth'), true)
})

test('Configuracion HTTP: produccion usa servicios del backend por defecto y conserva overrides explicitos', () => {
  assert.deepEqual(
    [...parseHttpServices(undefined, 'production')].sort(),
    [...CONNECTABLE_SERVICES].sort()
  )
  assert.equal(parseHttpServices(' ', 'production').size, CONNECTABLE_SERVICES.length)
  assert.deepEqual([...parseHttpServices('auth,session', 'production')], ['auth', 'session'])
  assert.equal(parseHttpServices(undefined, 'demo').size, 0)
  assert.equal(parseHttpServices(undefined).size, 0)
})

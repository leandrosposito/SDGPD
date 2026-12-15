import { describe, expect, it } from 'vitest'
import { computeOrderLine, computeOrderTotals, createOrderRequestSchema } from '../src/index.ts'

const ID1 = '01a213e3-ee3b-75eb-b5fc-cf377b42ec73'
const ID2 = '01a213e3-ee3b-75eb-b5fc-cf377b42ec74'

describe('cuenta de una línea de pedido (ADR-BE-006, sub-decisión 4)', () => {
  it('bruto, descuento, neto, IVA y total', () => {
    expect(computeOrderLine({ quantity: 3, unitPrice: 10_000, unitDiscount: 500, taxRateBp: 2100 })).toEqual({
      gross: 30_000,
      discount: 1_500,
      net: 28_500,
      tax: 5_985,
      total: 34_485,
    })
  })

  it('el IVA redondea half-up por línea', () => {
    // neto 25 × 21 % = 5,25 → 5; neto 50 × 21 % = 10,5 → 11
    expect(computeOrderLine({ quantity: 1, unitPrice: 25, unitDiscount: 0, taxRateBp: 2100 }).tax).toBe(5)
    expect(computeOrderLine({ quantity: 1, unitPrice: 50, unitDiscount: 0, taxRateBp: 2100 }).tax).toBe(11)
    expect(computeOrderLine({ quantity: 1, unitPrice: 50, unitDiscount: 0, taxRateBp: 0 }).tax).toBe(0)
  })

  it('no pierde precisión con importes grandes y rechaza lo inválido', () => {
    expect(computeOrderLine({ quantity: 1_000_000, unitPrice: 9_000_000_000, unitDiscount: 0, taxRateBp: 0 }).net).toBe(9_000_000_000_000_000)
    expect(() => computeOrderLine({ quantity: 1, unitPrice: 100, unitDiscount: 101, taxRateBp: 0 })).toThrow(RangeError)
    expect(() => computeOrderLine({ quantity: 1.5, unitPrice: 100, unitDiscount: 0, taxRateBp: 0 })).toThrow(RangeError)
    expect(() => computeOrderLine({ quantity: 1_000_000, unitPrice: 9_007_199_254, unitDiscount: 0, taxRateBp: 2100 })).toThrow(RangeError)
  })

  it('los totales son la suma de las líneas (no se recalcula el IVA sobre el neto total)', () => {
    const a = computeOrderLine({ quantity: 1, unitPrice: 50, unitDiscount: 0, taxRateBp: 2100 })
    const b = computeOrderLine({ quantity: 1, unitPrice: 50, unitDiscount: 0, taxRateBp: 2100 })
    expect(computeOrderTotals([a, b])).toEqual({ subtotal: 100, discount: 0, tax: 22, total: 122 })
  })
})

describe('alta de pedido', () => {
  const base = { clientId: ID1, branchId: ID1, paymentMethod: 'efectivo', lines: [{ productId: ID1, quantity: 2 }] }

  it('toma defaults y no admite precios, totales ni empresaId', () => {
    expect(createOrderRequestSchema.parse(base)).toMatchObject({ source: 'manual', notes: '', lines: [{ unitDiscount: 0 }] })
    for (const extra of [{ total: 1 }, { subtotal: 1 }, { empresaId: ID1 }]) {
      expect(createOrderRequestSchema.safeParse({ ...base, ...extra }).success).toBe(false)
    }
    expect(createOrderRequestSchema.safeParse({ ...base, lines: [{ productId: ID1, quantity: 1, unitPrice: 5 }] }).success).toBe(false)
  })

  it('exige líneas, cantidad entera positiva y productos sin repetir', () => {
    expect(createOrderRequestSchema.safeParse({ ...base, lines: [] }).success).toBe(false)
    expect(createOrderRequestSchema.safeParse({ ...base, lines: [{ productId: ID1, quantity: 0 }] }).success).toBe(false)
    expect(createOrderRequestSchema.safeParse({ ...base, lines: [{ productId: ID1, quantity: 1 }, { productId: ID1, quantity: 2 }] }).success).toBe(false)
    expect(createOrderRequestSchema.safeParse({ ...base, lines: [{ productId: ID1, quantity: 1 }, { productId: ID2, quantity: 2 }] }).success).toBe(true)
  })
})

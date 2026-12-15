import { describe, expect, it } from 'vitest'
import {
  createReplenishmentRequestSchema,
  createStockAdjustmentRequestSchema,
  inventoryMovementSchema,
  movementListQuerySchema,
  movementPageSchema,
  replenishmentListQuerySchema,
  setMinStockRequestSchema,
  stockAdjustmentListQuerySchema,
  stockItemSchema,
  stockListQuerySchema,
  stockLotListQuerySchema,
} from '../src/index.ts'

const BRANCH = '0192f000-0000-7000-8000-000000000c01'
const PRODUCT = '0192f000-0000-7000-8000-000000000a01'
const LOT = '0192f000-0000-7000-8000-000000000d01'
const line = { productId: PRODUCT, mode: 'increase', quantity: 10 }

describe('lectura de stock', () => {
  it('branchId es obligatorio en el listado (alcance sucursal) y la lista blanca es estricta', () => {
    expect(stockListQuerySchema.safeParse({}).success).toBe(false)
    const ok = stockListQuerySchema.parse({ branchId: BRANCH })
    expect(ok).toMatchObject({ page: 1, pageSize: 20, sortField: 'name', sortDirection: 'asc' })
    expect(stockListQuerySchema.safeParse({ branchId: BRANCH, sortField: 'cost' }).success).toBe(false)
    expect(stockListQuerySchema.safeParse({ branchId: BRANCH, empresaId: BRANCH }).success).toBe(false)
    expect(stockListQuerySchema.parse({ branchId: BRANCH, lowStockOnly: 'true', inStockOnly: 'false' })).toMatchObject({ lowStockOnly: true, inStockOnly: false })
    expect(stockListQuerySchema.safeParse({ branchId: BRANCH, lowStockOnly: 'si' }).success).toBe(false)
  })

  it('el renglón de stock no deja pasar campos de más', () => {
    const item = {
      productId: PRODUCT,
      sku: 'A',
      barcode: '',
      cost: { amount: 100, currency: 'ARS' },
      name: 'A',
      category: 'C',
      unitOfMeasure: 'u',
      productStatus: 'active',
      branchId: BRANCH,
      physical: 10,
      reserved: 2,
      available: 8,
      inReturnTransit: 0,
      quarantine: 0,
      minStock: 5,
      isLowStock: false,
      balanceVersion: null,
      openReplenishmentRequestId: null,
    }
    expect(stockItemSchema.safeParse(item).success).toBe(true)
    expect(stockItemSchema.safeParse({ ...item, empresaId: BRANCH }).success).toBe(false)
    expect(stockItemSchema.safeParse({ ...item, physical: -1 }).success).toBe(false)
  })

  it('los lotes se piden por sucursal y producto', () => {
    expect(stockLotListQuerySchema.safeParse({ branchId: BRANCH }).success).toBe(false)
    expect(stockLotListQuerySchema.parse({ branchId: BRANCH, productId: PRODUCT })).toMatchObject({ includeEmpty: false })
  })

  it('el mínimo lleva la versión del saldo o null si todavía no existe', () => {
    const base = { branchId: BRANCH, productId: PRODUCT, minStock: 5 }
    expect(setMinStockRequestSchema.safeParse({ ...base, version: null }).success).toBe(true)
    expect(setMinStockRequestSchema.safeParse({ ...base, version: 3 }).success).toBe(true)
    expect(setMinStockRequestSchema.safeParse(base).success).toBe(false)
    expect(setMinStockRequestSchema.safeParse({ ...base, minStock: -1, version: null }).success).toBe(false)
  })
})

describe('kardex', () => {
  it('se lista por cursor, el más nuevo primero, con branchId obligatorio', () => {
    expect(movementListQuerySchema.safeParse({}).success).toBe(false)
    const q = movementListQuerySchema.parse({ branchId: BRANCH })
    expect(q).toMatchObject({ limit: 50, sortField: 'occurredAt', sortDirection: 'desc' })
    expect(movementListQuerySchema.safeParse({ branchId: BRANCH, page: 2 }).success).toBe(false)
    expect(movementListQuerySchema.safeParse({ branchId: BRANCH, limit: 101 }).success).toBe(false)
    expect(movementListQuerySchema.safeParse({ branchId: BRANCH, kind: 'borrado' }).success).toBe(false)
    expect(movementListQuerySchema.safeParse({ branchId: BRANCH, from: '2026-11-25T00:00:00.000Z', cursor: 'abc' }).success).toBe(true)
    expect(movementListQuerySchema.safeParse({ branchId: BRANCH, from: 'ayer' }).success).toBe(false)
  })

  it('el movimiento y su página cursor', () => {
    const movement = {
      id: LOT,
      occurredAt: '2026-11-25T10:00:00.000Z',
      branchId: BRANCH,
      productId: PRODUCT,
      sku: 'A',
      productName: 'A',
      lotId: LOT,
      lotNumber: '',
      kind: 'adjustment',
      physicalDelta: -3,
      reservedDelta: 0,
      returnTransitDelta: 0,
      quarantineDelta: 0,
      physicalAfter: 7,
      source: { type: 'stock-adjustment', id: LOT },
      notes: '',
      userId: LOT,
      userName: 'Ana',
    }
    expect(inventoryMovementSchema.safeParse(movement).success).toBe(true)
    expect(inventoryMovementSchema.safeParse({ ...movement, kind: 'inventado' }).success).toBe(false)
    expect(movementPageSchema.safeParse({ items: [movement], nextCursor: null }).success).toBe(true)
    expect(movementPageSchema.safeParse({ items: [], nextCursor: '' }).success).toBe(false)
  })
})

describe('ajustes de stock', () => {
  const body = { branchId: BRANCH, reason: 'count-correction', lines: [line] }

  it('un ajuste lleva sucursal, motivo y de 1 a 50 líneas', () => {
    expect(createStockAdjustmentRequestSchema.parse(body)).toMatchObject({ notes: '' })
    expect(createStockAdjustmentRequestSchema.safeParse({ ...body, lines: [] }).success).toBe(false)
    expect(createStockAdjustmentRequestSchema.safeParse({ ...body, lines: Array.from({ length: 51 }, () => line) }).success).toBe(false)
    expect(createStockAdjustmentRequestSchema.safeParse({ ...body, reason: 'porque sí' }).success).toBe(false)
    expect(createStockAdjustmentRequestSchema.safeParse({ ...body, empresaId: BRANCH }).success).toBe(false)
    expect(createStockAdjustmentRequestSchema.safeParse({ reason: 'damage', lines: [line] }).success).toBe(false)
  })

  it('increase y decrease piden al menos 1; set acepta 0', () => {
    const withLine = (l: object) => createStockAdjustmentRequestSchema.safeParse({ ...body, lines: [l] }).success
    expect(withLine({ ...line, quantity: 0 })).toBe(false)
    expect(withLine({ ...line, mode: 'decrease', quantity: 0 })).toBe(false)
    expect(withLine({ ...line, mode: 'set', quantity: 0 })).toBe(true)
    expect(withLine({ ...line, quantity: 1.5 })).toBe(false)
    expect(withLine({ ...line, quantity: 10_000_001 })).toBe(false)
    expect(withLine({ ...line, quantity: -1 })).toBe(false)
  })

  it('lotId y lotNumber son excluyentes y el vencimiento va con lotNumber', () => {
    const withLine = (l: object) => createStockAdjustmentRequestSchema.safeParse({ ...body, lines: [{ ...line, ...l }] }).success
    expect(withLine({ lotId: LOT })).toBe(true)
    expect(withLine({ lotNumber: 'L-001', expirationDate: '2027-01-31' })).toBe(true)
    expect(withLine({ lotId: LOT, lotNumber: 'L-001' })).toBe(false)
    expect(withLine({ lotId: LOT, expirationDate: '2027-01-31' })).toBe(false)
    expect(withLine({ lotNumber: 'L-001', expirationDate: '2027-02-30' })).toBe(false)
  })

  it('el listado exige branchId y ordena por fecha descendente', () => {
    expect(stockAdjustmentListQuerySchema.safeParse({}).success).toBe(false)
    expect(stockAdjustmentListQuerySchema.parse({ branchId: BRANCH })).toMatchObject({ sortField: 'createdAt', sortDirection: 'desc' })
  })
})

describe('solicitudes de reposición', () => {
  it('el alta lleva sucursal y producto; las notas son opcionales', () => {
    expect(createReplenishmentRequestSchema.parse({ branchId: BRANCH, productId: PRODUCT })).toMatchObject({ notes: '' })
    expect(createReplenishmentRequestSchema.safeParse({ productId: PRODUCT }).success).toBe(false)
    expect(createReplenishmentRequestSchema.safeParse({ branchId: BRANCH, productId: PRODUCT, status: 'requested' }).success).toBe(false)
  })

  it('el listado exige branchId y filtra por estado', () => {
    expect(replenishmentListQuerySchema.safeParse({}).success).toBe(false)
    expect(replenishmentListQuerySchema.safeParse({ branchId: BRANCH, status: 'requested' }).success).toBe(true)
    expect(replenishmentListQuerySchema.safeParse({ branchId: BRANCH, status: 'otro' }).success).toBe(false)
  })
})

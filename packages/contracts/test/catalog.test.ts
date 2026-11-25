import { describe, expect, it } from 'vitest'
import {
  applyPriceList,
  clientListQuerySchema,
  clientSearchQuerySchema,
  createClientRequestSchema,
  createPriceListRequestSchema,
  createProductRequestSchema,
  DEFAULT_TAX_RATE_BP,
  productListQuerySchema,
  productSchema,
  productSearchQuerySchema,
  updateClientRequestSchema,
  updateProductRequestSchema,
} from '../src/index.ts'

const SUPPLIER = '0192f000-0000-7000-8000-000000000a01'
const LIST = '0192f000-0000-7000-8000-000000000b01'
const ars = (amount: number) => ({ amount, currency: 'ARS' })
const product = { sku: 'ACE-GIR-15', name: 'Aceite de girasol 1.5 L', category: 'Aceites', unitOfMeasure: 'Botella', supplierId: SUPPLIER, cost: ars(150_000), price: ars(210_000) }

describe('productos', () => {
  it('el alta completa los defaults: IVA 21 %, activo y textos vacíos', () => {
    const parsed = createProductRequestSchema.parse(product)
    expect(parsed).toMatchObject({ taxRateBp: DEFAULT_TAX_RATE_BP, status: 'active', barcode: '', description: '' })
    expect(DEFAULT_TAX_RATE_BP).toBe(2100)
  })

  it('el SKU se normaliza (trim y mayúsculas) y se valida', () => {
    expect(createProductRequestSchema.parse({ ...product, sku: '  ace-gir.15 ' }).sku).toBe('ACE-GIR.15')
    for (const sku of ['', '   ', 'con espacio', '-empieza-con-guion', 'ñandú']) {
      expect(createProductRequestSchema.safeParse({ ...product, sku }).success).toBe(false)
    }
  })

  it('costo y precio son Money: enteros, no negativos y de la misma moneda', () => {
    expect(createProductRequestSchema.safeParse({ ...product, price: { amount: 10.5, currency: 'ARS' } }).success).toBe(false)
    expect(createProductRequestSchema.safeParse({ ...product, cost: ars(-1) }).success).toBe(false)
    expect(createProductRequestSchema.safeParse({ ...product, price: { amount: 100, currency: 'USD' } }).success).toBe(false)
    expect(createProductRequestSchema.safeParse({ ...product, price: 2100 }).success).toBe(false)
  })

  it('la alícuota es un entero entre 0 y 10000 basis points', () => {
    expect(createProductRequestSchema.safeParse({ ...product, taxRateBp: 1050 }).success).toBe(true)
    expect(createProductRequestSchema.safeParse({ ...product, taxRateBp: 0 }).success).toBe(true)
    for (const taxRateBp of [-1, 10_001, 21.5]) expect(createProductRequestSchema.safeParse({ ...product, taxRateBp }).success).toBe(false)
  })

  it('no acepta empresaId ni campos desconocidos (ADR-BE-002)', () => {
    expect(createProductRequestSchema.safeParse({ ...product, empresaId: SUPPLIER }).success).toBe(false)
    expect(createProductRequestSchema.safeParse({ ...product, stock: 5 }).success).toBe(false)
  })

  it('la edición exige la versión y todos los campos', () => {
    const edit = { ...product, taxRateBp: 2100, barcode: '', description: '' }
    expect(updateProductRequestSchema.safeParse({ ...edit, version: 2 }).success).toBe(true)
    expect(updateProductRequestSchema.safeParse(edit).success).toBe(false)
    expect(updateProductRequestSchema.safeParse({ ...edit, version: 0 }).success).toBe(false)
  })

  it('el DTO de lectura no deja pasar campos de más', () => {
    const dto = { id: SUPPLIER, ...product, barcode: '', description: '', status: 'active', taxRateBp: 2100, version: 1, createdAt: '2026-11-25T10:00:00.000Z' }
    expect(productSchema.safeParse(dto).success).toBe(true)
    expect(productSchema.safeParse({ ...dto, empresaId: SUPPLIER }).success).toBe(false)
  })

  it('la query de listado tiene lista blanca de orden y de filtros', () => {
    expect(productListQuerySchema.parse({}).sortField).toBe('name')
    expect(productListQuerySchema.safeParse({ sortField: 'cost' }).success).toBe(false)
    expect(productListQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false)
    expect(productListQuerySchema.safeParse({ status: 'borrado' }).success).toBe(false)
    expect(productListQuerySchema.safeParse({ search: 'x'.repeat(101) }).success).toBe(false)
  })

  it('la búsqueda de selector está acotada: limit 20 por defecto y 50 como máximo (ADR-016)', () => {
    expect(productSearchQuerySchema.parse({}).limit).toBe(20)
    expect(productSearchQuerySchema.parse({ q: ' yerba ', status: 'active', limit: '50' })).toEqual({ q: 'yerba', status: 'active', limit: 50 })
    for (const limit of ['51', '0', '-1', 'x']) expect(productSearchQuerySchema.safeParse({ limit }).success).toBe(false)
    expect(productSearchQuerySchema.safeParse({ page: 2 }).success).toBe(false)
  })
})

describe('clientes', () => {
  const client = { clientName: 'Almacén Don Pepe', cuit: '30-71234567-8', priceListId: LIST }

  it('el alta exige razón social, CUIT y lista de precios, y completa el resto', () => {
    const parsed = createClientRequestSchema.parse(client)
    expect(parsed).toMatchObject({ tradeName: '', email: '', creditLimit: { amount: 0, currency: 'ARS' }, deliveryAddressSameAsFiscal: true })
    expect(createClientRequestSchema.safeParse({ clientName: 'X', cuit: '30712345678' }).success).toBe(false)
    expect(createClientRequestSchema.safeParse({ ...client, cuit: '123' }).success).toBe(false)
  })

  it('no lleva transactions ni saldos: son de la cuenta corriente (BE-9)', () => {
    expect(createClientRequestSchema.safeParse({ ...client, transactions: [] }).success).toBe(false)
    expect(createClientRequestSchema.safeParse({ ...client, currentBalance: 0 }).success).toBe(false)
    expect(createClientRequestSchema.safeParse({ ...client, empresaId: LIST }).success).toBe(false)
  })

  it('el límite de crédito es Money entero y no negativo', () => {
    expect(createClientRequestSchema.safeParse({ ...client, creditLimit: { amount: 500_000_00, currency: 'ARS' } }).success).toBe(true)
    expect(createClientRequestSchema.safeParse({ ...client, creditLimit: { amount: -1, currency: 'ARS' } }).success).toBe(false)
    expect(createClientRequestSchema.safeParse({ ...client, creditLimit: { amount: 1.5, currency: 'ARS' } }).success).toBe(false)
    expect(createClientRequestSchema.safeParse({ ...client, creditLimit: 5000 }).success).toBe(false)
  })

  it('el email puede estar vacío, se normaliza y se valida', () => {
    expect(createClientRequestSchema.parse({ ...client, email: ' Ventas@Pepe.COM ' }).email).toBe('ventas@pepe.com')
    expect(createClientRequestSchema.safeParse({ ...client, email: 'no-es-mail' }).success).toBe(false)
  })

  it('la edición es parcial pero exige la versión', () => {
    expect(updateClientRequestSchema.safeParse({ phone: '1', version: 3 }).success).toBe(true)
    expect(updateClientRequestSchema.safeParse({ phone: '1' }).success).toBe(false)
  })

  it('el filtro isActive viaja como texto y llega como booleano', () => {
    expect(clientListQuerySchema.parse({ isActive: 'false' }).isActive).toBe(false)
    expect(clientListQuerySchema.safeParse({ isActive: 'si' }).success).toBe(false)
    expect(clientListQuerySchema.safeParse({ sortField: 'creditLimit' }).success).toBe(false)
  })

  it('la búsqueda de selector está acotada (ADR-016)', () => {
    expect(clientSearchQuerySchema.parse({ q: 'pepe', isActive: 'true' })).toEqual({ q: 'pepe', isActive: true, limit: 20 })
    expect(clientSearchQuerySchema.safeParse({ limit: '51' }).success).toBe(false)
  })
})

describe('listas de precios', () => {
  it('es un porcentaje sobre el precio base en basis points, entre 1 y 100000', () => {
    expect(createPriceListRequestSchema.safeParse({ name: ' Mayorista ', percentBp: 9000 }).success).toBe(true)
    expect(createPriceListRequestSchema.parse({ name: ' Mayorista ', percentBp: 9000 }).name).toBe('Mayorista')
    for (const percentBp of [0, -5, 100_001, 90.5]) expect(createPriceListRequestSchema.safeParse({ name: 'X', percentBp }).success).toBe(false)
    expect(createPriceListRequestSchema.safeParse({ name: '', percentBp: 9000 }).success).toBe(false)
  })

  it('applyPriceList: 100 % no cambia el precio y las listas de hoy dan el 90 % y el 80 %', () => {
    expect(applyPriceList(210_000, 10_000)).toBe(210_000)
    expect(applyPriceList(210_000, 9_000)).toBe(189_000)
    expect(applyPriceList(210_000, 8_000)).toBe(168_000)
  })

  it('applyPriceList redondea half-up a centavo', () => {
    expect(applyPriceList(5, 9_000)).toBe(5) // 4,5 -> 5
    expect(applyPriceList(15, 9_000)).toBe(14) // 13,5 -> 14
    expect(applyPriceList(1, 4_999)).toBe(0) // 0,4999 -> 0
    expect(applyPriceList(1, 5_000)).toBe(1) // 0,5 -> 1
    expect(applyPriceList(0, 9_000)).toBe(0)
  })

  it('applyPriceList no pierde precisión con importes grandes y rechaza entradas inválidas', () => {
    expect(applyPriceList(9_007_199_254_740, 10_000)).toBe(9_007_199_254_740)
    expect(() => applyPriceList(-1, 9_000)).toThrow(RangeError)
    expect(() => applyPriceList(10.5, 9_000)).toThrow(RangeError)
    expect(() => applyPriceList(100, -1)).toThrow(RangeError)
    expect(() => applyPriceList(Number.MAX_SAFE_INTEGER, 100_000)).toThrow(RangeError)
  })
})

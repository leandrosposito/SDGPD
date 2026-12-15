// BE-4: stock, lotes, kardex, ajustes y solicitudes de reposición, de punta a punta contra sdgpd_test (AppModule real).
import {
  errorBodySchema,
  movementPageSchema,
  purchaseSuggestionPageSchema,
  productSchema,
  replenishmentPageSchema,
  replenishmentRequestSchema,
  stockAdjustmentPageSchema,
  stockAdjustmentSchema,
  stockItemSchema,
  stockLotListSchema,
  stockPageSchema,
  supplierSchema,
} from '@sdgpd/contracts'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type AuthApp,
  createAuthApp,
  createFixtureCompany,
  type FixtureCompany,
  get,
  loginOk,
  removeFixtureCompany,
  send,
} from '../support/auth-app.ts'
import { INSUFFICIENT_PRIVILEGE, pgCode } from '../support/db.ts'

let app: AuthApp
let A: FixtureCompany
let B: FixtureCompany
let adminA: string
let adminB: string
let limitedA: string
let prodA: string
let prodA2: string
let prodB: string

const code = (res: { body: unknown }): string => errorBodySchema.parse(res.body).code
const ars = (amount: number) => ({ amount, currency: 'ARS' })

async function createProduct(token: string, supplierId: string, sku: string): Promise<string> {
  const res = await send(app, 'post', '/products', token, { sku, name: `Producto ${sku}`, category: 'Almacén', unitOfMeasure: 'Unidad', supplierId, cost: ars(100), price: ars(150) })
  return productSchema.parse(res.body).id
}

beforeAll(async () => {
  app = await createAuthApp()
  A = await createFixtureCompany(app.database, 'sa')
  B = await createFixtureCompany(app.database, 'sb')
  adminA = (await loginOk(app, A.admin.email)).accessToken
  adminB = (await loginOk(app, B.admin.email)).accessToken
  limitedA = (await loginOk(app, A.limited.email)).accessToken
  const supA = supplierSchema.parse((await send(app, 'post', '/suppliers', adminA, { name: 'Prov SA', cuit: '30-70000001-1' })).body).id
  const supB = supplierSchema.parse((await send(app, 'post', '/suppliers', adminB, { name: 'Prov SB', cuit: '30-70000001-1' })).body).id
  prodA = await createProduct(adminA, supA, 'STK-1')
  prodA2 = await createProduct(adminA, supA, 'STK-2')
  prodB = await createProduct(adminB, supB, 'STK-B')
})

afterAll(async () => {
  try {
    await removeFixtureCompany(app.database, A)
    await removeFixtureCompany(app.database, B)
  } finally {
    await app?.app.close()
  }
})

const [branch0, branch1] = [() => A.branchIds[0], () => A.branchIds[1]]
const adjust = (token: string, branchId: string, lines: object[], extra: object = {}) =>
  send(app, 'post', '/stock/adjustments', token, { branchId, reason: 'count-correction', lines, ...extra })

async function stockOf(productId: string, branchId = branch0()) {
  const res = await get(app, `/stock?branchId=${branchId}&search=${productId === prodA ? 'STK-1' : 'STK-2'}`, adminA)
  return stockPageSchema.parse(res.body).items[0]
}

describe('ajustes de stock', () => {
  it('sumar sin lote crea el lote técnico, mueve el saldo y deja el kardex', async () => {
    const res = await adjust(adminA, branch0(), [{ productId: prodA, mode: 'increase', quantity: 100 }])
    expect(res.status).toBe(201)
    const adjustment = stockAdjustmentSchema.parse(res.body)
    expect(adjustment.lines[0]).toMatchObject({ lotNumber: '', mode: 'increase', delta: 100, quantityBefore: 0, quantityAfter: 100 })

    const item = await stockOf(prodA)
    expect(item).toMatchObject({ physical: 100, reserved: 0, available: 100, balanceVersion: 2 })

    const lots = stockLotListSchema.parse((await get(app, `/stock/lots?branchId=${branch0()}&productId=${prodA}`, adminA)).body)
    expect(lots.items).toHaveLength(1)
    expect(lots.items[0]).toMatchObject({ isUnlabeled: true, quantity: 100, expirationDate: null })

    const kardex = movementPageSchema.parse((await get(app, `/stock/movements?branchId=${branch0()}&productId=${prodA}`, adminA)).body)
    expect(kardex.items[0]).toMatchObject({ kind: 'adjustment', physicalDelta: 100, physicalAfter: 100, lotNumber: '', source: { type: 'stock-adjustment', id: adjustment.id } })
  })

  it('un lote con número y vencimiento se crea al sumar; FEFO lo ordena antes que el sin vencimiento', async () => {
    const res = await adjust(adminA, branch0(), [{ productId: prodA, mode: 'increase', quantity: 20, lotNumber: 'L-001', expirationDate: '2027-01-31' }])
    expect(res.status).toBe(201)
    const lots = stockLotListSchema.parse((await get(app, `/stock/lots?branchId=${branch0()}&productId=${prodA}`, adminA)).body)
    expect(lots.items.map(l => l.lotNumber)).toEqual(['L-001', ''])
    expect((await stockOf(prodA))?.physical).toBe(120)
  })

  it('decrease y set sobre un lote existente; set a 0 vacía el lote', async () => {
    const lots = stockLotListSchema.parse((await get(app, `/stock/lots?branchId=${branch0()}&productId=${prodA}`, adminA)).body)
    const lot = lots.items.find(l => l.lotNumber === 'L-001')
    expect(lot).toBeDefined()
    const dec = await adjust(adminA, branch0(), [{ productId: prodA, mode: 'decrease', quantity: 5, lotId: lot?.id }], { reason: 'damage' })
    expect(stockAdjustmentSchema.parse(dec.body).lines[0]).toMatchObject({ delta: -5, quantityAfter: 15 })
    const set = await adjust(adminA, branch0(), [{ productId: prodA, mode: 'set', quantity: 0, lotId: lot?.id }])
    expect(stockAdjustmentSchema.parse(set.body).lines[0]).toMatchObject({ delta: -15, quantityAfter: 0 })
    expect((await stockOf(prodA))?.physical).toBe(100)
    const visible = stockLotListSchema.parse((await get(app, `/stock/lots?branchId=${branch0()}&productId=${prodA}`, adminA)).body)
    expect(visible.items.map(l => l.lotNumber)).toEqual([''])
    const all = stockLotListSchema.parse((await get(app, `/stock/lots?branchId=${branch0()}&productId=${prodA}&includeEmpty=true`, adminA)).body)
    expect(all.items).toHaveLength(2)
  })

  it('rechaza lo que dejaría stock negativo, lo que no cambia nada y los lotes inexistentes o ajenos', async () => {
    const neg = await adjust(adminA, branch0(), [{ productId: prodA, mode: 'decrease', quantity: 101 }])
    expect(neg.status).toBe(422)
    expect(code(neg)).toBe('negative-stock')
    const same = await adjust(adminA, branch0(), [{ productId: prodA, mode: 'set', quantity: 100 }])
    expect(code(same)).toBe('adjustment-no-change')
    const missing = await adjust(adminA, branch0(), [{ productId: prodA, mode: 'decrease', quantity: 1, lotNumber: 'NOPE' }])
    expect(code(missing)).toBe('lot-not-found')
    // El lote técnico de la sucursal 0 no es un lote de la sucursal 1.
    const lots = stockLotListSchema.parse((await get(app, `/stock/lots?branchId=${branch0()}&productId=${prodA}`, adminA)).body)
    const foreign = await adjust(adminA, branch1(), [{ productId: prodA, mode: 'increase', quantity: 1, lotId: lots.items[0]?.id }])
    expect(code(foreign)).toBe('invalid-lot')
    const noProduct = await adjust(adminA, branch0(), [{ productId: prodB, mode: 'increase', quantity: 1 }])
    expect(code(noProduct)).toBe('invalid-product')
  })

  it('un ajuste de varias líneas es todo o nada', async () => {
    const res = await adjust(adminA, branch0(), [
      { productId: prodA2, mode: 'increase', quantity: 10 },
      { productId: prodA, mode: 'decrease', quantity: 1000 },
    ])
    expect(res.status).toBe(422)
    expect((await stockOf(prodA2))?.physical).toBe(0)
  })

  it('el listado de ajustes lleva sus líneas y filtra por producto y motivo', async () => {
    const all = stockAdjustmentPageSchema.parse((await get(app, `/stock/adjustments?branchId=${branch0()}`, adminA)).body)
    expect(all.total).toBe(4)
    expect(all.items[0]?.lines.length).toBeGreaterThan(0)
    const damage = stockAdjustmentPageSchema.parse((await get(app, `/stock/adjustments?branchId=${branch0()}&reason=damage`, adminA)).body)
    expect(damage.total).toBe(1)
    const other = stockAdjustmentPageSchema.parse((await get(app, `/stock/adjustments?branchId=${branch0()}&productId=${prodA2}`, adminA)).body)
    expect(other.total).toBe(0)
  })

  it('el kardex pagina con cursor, el más nuevo primero, sin repetir ni saltear', async () => {
    const first = movementPageSchema.parse((await get(app, `/stock/movements?branchId=${branch0()}&limit=2`, adminA)).body)
    expect(first.items).toHaveLength(2)
    expect(first.nextCursor).not.toBeNull()
    const second = movementPageSchema.parse((await get(app, `/stock/movements?branchId=${branch0()}&limit=2&cursor=${first.nextCursor}`, adminA)).body)
    const all = movementPageSchema.parse((await get(app, `/stock/movements?branchId=${branch0()}&limit=50`, adminA)).body)
    expect([...first.items, ...second.items].map(m => m.id)).toEqual(all.items.slice(0, 4).map(m => m.id))
    expect(all.items.map(m => m.occurredAt)).toEqual([...all.items.map(m => m.occurredAt)].sort().reverse())
    expect((await get(app, `/stock/movements?branchId=${branch0()}&cursor=xxx`, adminA)).status).toBe(400)
  })

  it('la conciliación: el físico del saldo es la suma de los lotes y la suma del kardex', async () => {
    const rows = await app.database.withTenant(A.empresaId, async tx => {
      const r = await tx.execute<{ balance: number; lots: number; kardex: number }>(sql`
        select (select physical from stock_balances where product_id = ${prodA} and branch_id = ${branch0()}) as balance,
               (select sum(quantity)::int from product_lots where product_id = ${prodA} and branch_id = ${branch0()}) as lots,
               (select sum(physical_delta)::int from inventory_movements where product_id = ${prodA} and branch_id = ${branch0()}) as kardex`)
      return r.rows[0]
    })
    expect(rows).toEqual({ balance: 100, lots: 100, kardex: 100 })
  })

  it('el kardex es append-only: el rol de aplicación no puede modificarlo ni borrarlo', async () => {
    for (const statement of [sql`update inventory_movements set notes = 'x'`, sql`delete from inventory_movements`]) {
      const err = await app.database.withTenant(A.empresaId, tx => tx.execute(statement)).catch((e: unknown) => e)
      expect(pgCode(err)).toBe(INSUFFICIENT_PRIVILEGE)
    }
  })
})

describe('saldos y stock mínimo', () => {
  it('lista un renglón por producto, también los sin saldo, con sus filtros', async () => {
    const page = stockPageSchema.parse((await get(app, `/stock?branchId=${branch0()}`, adminA)).body)
    expect(page.total).toBe(2)
    expect(page.items.find(i => i.productId === prodA2)).toMatchObject({ physical: 0, balanceVersion: null })
    const inStock = stockPageSchema.parse((await get(app, `/stock?branchId=${branch0()}&inStockOnly=true`, adminA)).body)
    expect(inStock.items.map(i => i.productId)).toEqual([prodA])
    const byPhysical = stockPageSchema.parse((await get(app, `/stock?branchId=${branch0()}&sortField=physical&sortDirection=desc`, adminA)).body)
    expect(byPhysical.items[0]?.productId).toBe(prodA)
    // La sucursal 1 no tiene movimientos: todo en cero.
    expect(stockPageSchema.parse((await get(app, `/stock?branchId=${branch1()}&inStockOnly=true`, adminA)).body).total).toBe(0)
  })

  it('fija el mínimo (creando la fila si no existe), con versión, y marca el stock bajo', async () => {
    const created = await send(app, 'put', '/stock/min-stock', adminA, { branchId: branch0(), productId: prodA2, minStock: 5, version: null })
    expect(created.status).toBe(200)
    expect(stockItemSchema.parse(created.body)).toMatchObject({ minStock: 5, physical: 0, isLowStock: true, balanceVersion: 1 })
    const again = await send(app, 'put', '/stock/min-stock', adminA, { branchId: branch0(), productId: prodA2, minStock: 8, version: null })
    expect(again.status).toBe(409)
    expect(code(again)).toBe('version-conflict')
    const ok = await send(app, 'put', '/stock/min-stock', adminA, { branchId: branch0(), productId: prodA2, minStock: 8, version: 1 })
    expect(stockItemSchema.parse(ok.body)).toMatchObject({ minStock: 8, balanceVersion: 2 })
    const stale = await send(app, 'put', '/stock/min-stock', adminA, { branchId: branch0(), productId: prodA2, minStock: 9, version: 1 })
    expect(stale.status).toBe(409)
    const low = stockPageSchema.parse((await get(app, `/stock?branchId=${branch0()}&lowStockOnly=true`, adminA)).body)
    expect(low.items.map(i => i.productId)).toEqual([prodA2])
  })
})

describe('agregados, búsqueda en el kardex y sugerencias de compra', () => {
  it('el listado trae los agregados de la sucursal (físico × costo por moneda) y no cambian con lowStockOnly', async () => {
    const page = stockPageSchema.parse((await get(app, `/stock?branchId=${branch0()}&lowStockOnly=true`, adminA)).body)
    expect(page.aggregates).toEqual({ totalProducts: 2, lowStockCount: 1, outOfStockCount: 1, valueByCurrency: [{ currency: 'ARS', amount: 100 * 100 }] })
    expect(page.items[0]).toMatchObject({ barcode: '', cost: { amount: 100, currency: 'ARS' } })
    const filtered = stockPageSchema.parse((await get(app, `/stock?branchId=${branch0()}&search=STK-2`, adminA)).body)
    expect(filtered.aggregates).toMatchObject({ totalProducts: 1, valueByCurrency: [{ currency: 'ARS', amount: 0 }] })
  })

  it('el kardex filtra por texto en SKU o nombre', async () => {
    const hit = movementPageSchema.parse((await get(app, `/stock/movements?branchId=${branch0()}&search=stk-1`, adminA)).body)
    expect(hit.items.length).toBeGreaterThan(0)
    const miss = movementPageSchema.parse((await get(app, `/stock/movements?branchId=${branch0()}&search=zzz`, adminA)).body)
    expect(miss.items).toEqual([])
  })

  it('sugiere comprar lo que está bajo el mínimo: 2 × mínimo − disponible, con su costo', async () => {
    const page = purchaseSuggestionPageSchema.parse((await get(app, `/stock/purchase-suggestions?branchId=${branch0()}`, adminA)).body)
    expect(page.items).toHaveLength(1)
    expect(page.items[0]).toMatchObject({ productId: prodA2, currentStock: 0, minStock: 8, suggestedQuantity: 16, unitCost: { amount: 100, currency: 'ARS' }, estimatedCost: { amount: 1600, currency: 'ARS' } })
    expect(purchaseSuggestionPageSchema.parse((await get(app, `/stock/purchase-suggestions?branchId=${branch1()}`, adminA)).body).items).toEqual([])
  })
})

describe('solicitudes de reposición', () => {
  let requestId = ''

  it('nace requested, es única por producto y sucursal y aparece en el saldo', async () => {
    const res = await send(app, 'post', '/replenishment-requests', adminA, { branchId: branch0(), productId: prodA2, notes: 'urgente' })
    expect(res.status).toBe(201)
    const request = replenishmentRequestSchema.parse(res.body)
    requestId = request.id
    expect(request).toMatchObject({ status: 'requested', closedAt: null, sku: 'STK-2', notes: 'urgente', requestedBy: A.admin.id })
    const dup = await send(app, 'post', '/replenishment-requests', adminA, { branchId: branch0(), productId: prodA2 })
    expect(code(dup)).toBe('replenishment-already-requested')
    expect((await stockOf(prodA2))?.openReplenishmentRequestId).toBe(requestId)
    // En otra sucursal sí se puede.
    expect((await send(app, 'post', '/replenishment-requests', adminA, { branchId: branch1(), productId: prodA2 })).status).toBe(201)
  })

  it('se lista por sucursal y se cancela una vez, con versión', async () => {
    const list = replenishmentPageSchema.parse((await get(app, `/replenishment-requests?branchId=${branch0()}&status=requested`, adminA)).body)
    expect(list.total).toBe(1)
    const stale = await send(app, 'post', `/replenishment-requests/${requestId}/cancel`, adminA, { version: 99 })
    expect(stale.status).toBe(409)
    const cancelled = await send(app, 'post', `/replenishment-requests/${requestId}/cancel`, adminA, { version: 1 })
    expect(replenishmentRequestSchema.parse(cancelled.body)).toMatchObject({ status: 'cancelled', version: 2 })
    expect(replenishmentRequestSchema.parse(cancelled.body).closedAt).not.toBeNull()
    const twice = await send(app, 'post', `/replenishment-requests/${requestId}/cancel`, adminA, { version: 2 })
    expect(code(twice)).toBe('replenishment-not-open')
    expect((await stockOf(prodA2))?.openReplenishmentRequestId).toBeNull()
    // Cancelada, se puede pedir de nuevo.
    expect((await send(app, 'post', '/replenishment-requests', adminA, { branchId: branch0(), productId: prodA2 })).status).toBe(201)
  })
})

describe('permisos, sucursal y aislamiento', () => {
  it('sin inventory.crear/editar es 403; con ver alcanza para leer', async () => {
    expect((await get(app, `/stock?branchId=${branch0()}`, limitedA)).status).toBe(200)
    expect((await adjust(limitedA, branch0(), [{ productId: prodA, mode: 'increase', quantity: 1 }])).status).toBe(403)
    expect((await send(app, 'put', '/stock/min-stock', limitedA, { branchId: branch0(), productId: prodA, minStock: 1, version: null })).status).toBe(403)
    expect((await send(app, 'post', '/replenishment-requests', limitedA, { branchId: branch0(), productId: prodA })).status).toBe(403)
  })

  it('una sucursal no habilitada para el usuario es 403 branch-not-enabled, y la de otra empresa también', async () => {
    const other = await get(app, `/stock?branchId=${branch1()}`, limitedA)
    expect(other.status).toBe(403)
    expect(code(other)).toBe('branch-not-enabled')
    const foreign = await get(app, `/stock/movements?branchId=${B.branchIds[0]}`, adminA)
    expect(code(foreign)).toBe('branch-not-enabled')
  })

  it('la otra empresa no ve productos, saldos ni movimientos de A', async () => {
    const page = stockPageSchema.parse((await get(app, `/stock?branchId=${B.branchIds[0]}`, adminB)).body)
    expect(page.items.map(i => i.productId)).toEqual([prodB])
    expect(movementPageSchema.parse((await get(app, `/stock/movements?branchId=${B.branchIds[0]}`, adminB)).body).items).toEqual([])
    const bAdjust = await send(app, 'post', '/stock/adjustments', adminB, { branchId: B.branchIds[0], reason: 'found', lines: [{ productId: prodA, mode: 'increase', quantity: 1 }] })
    expect(code(bAdjust)).toBe('invalid-product')
  })

  it('un branchId o un campo fuera de la lista blanca es 400', async () => {
    expect((await get(app, '/stock', adminA)).status).toBe(400)
    expect((await get(app, `/stock?branchId=${branch0()}&sortField=nope`, adminA)).status).toBe(400)
  })
})

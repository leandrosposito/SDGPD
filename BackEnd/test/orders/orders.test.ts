// BE-5: pedidos de punta a punta contra sdgpd_test (AppModule real): precio por lista, importes del
// servidor, snapshot, numeración, reserva de stock y cancelación.
import {
  clientSchema,
  errorBodySchema,
  orderPageSchema,
  orderSchema,
  priceListSchema,
  productSchema,
  stockPageSchema,
  supplierSchema,
} from '@sdgpd/contracts'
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

let app: AuthApp
let A: FixtureCompany
let B: FixtureCompany
let adminA: string
let adminB: string
let limitedA: string
let mayoristaId: string
let clientId: string
let clientAltId: string
let prodX: string
let prodY: string
let prodUsd: string
let prodB: string

const code = (res: { body: unknown }): string => errorBodySchema.parse(res.body).code
const money = (amount: number, currency = 'ARS') => ({ amount, currency })
const branch0 = () => A.branchIds[0]
const branch1 = () => A.branchIds[1]

async function newProduct(token: string, supplierId: string, sku: string, price: number, extra: object = {}): Promise<string> {
  const res = await send(app, 'post', '/products', token, { sku, name: `Prod ${sku}`, category: 'Almacén', unitOfMeasure: 'Unidad', supplierId, cost: money(price / 2), price: money(price), ...extra })
  return productSchema.parse(res.body).id
}
const stock = async (productId: string, sku: string) => {
  const page = stockPageSchema.parse((await get(app, `/stock?branchId=${branch0()}&search=${sku}`, adminA)).body)
  return page.items.find(i => i.productId === productId)
}
const order = (lines: object[], extra: object = {}) => ({ clientId, branchId: branch0(), paymentMethod: 'efectivo', lines, ...extra })
const place = (body: object, token = adminA) => send(app, 'post', '/orders', token, body)

beforeAll(async () => {
  app = await createAuthApp()
  A = await createFixtureCompany(app.database, 'oa')
  B = await createFixtureCompany(app.database, 'ob')
  adminA = (await loginOk(app, A.admin.email)).accessToken
  adminB = (await loginOk(app, B.admin.email)).accessToken
  limitedA = (await loginOk(app, A.limited.email)).accessToken
  mayoristaId = priceListSchema.parse((await send(app, 'post', '/price-lists', adminA, { name: 'Mayorista', percentBp: 9000 })).body).id
  const supA = supplierSchema.parse((await send(app, 'post', '/suppliers', adminA, { name: 'Prov OA', cuit: '30-70000002-1' })).body).id
  const supB = supplierSchema.parse((await send(app, 'post', '/suppliers', adminB, { name: 'Prov OB', cuit: '30-70000002-1' })).body).id
  prodX = await newProduct(adminA, supA, 'ORD-X', 1000)
  prodY = await newProduct(adminA, supA, 'ORD-Y', 500, { taxRateBp: 1050 })
  prodUsd = await newProduct(adminA, supA, 'ORD-USD', 100, { cost: money(50, 'USD'), price: money(100, 'USD') })
  prodB = await newProduct(adminB, supB, 'ORD-B', 100)
  const cliente = (extra: object) => ({ clientName: 'Almacén Don Pepe', cuit: '30-12345678-9', address: 'Fiscal 100', zone: 'Norte', sellerName: 'Ana', ivaCondition: 'Responsable Inscripto', priceListId: mayoristaId, ...extra })
  clientId = clientSchema.parse((await send(app, 'post', '/clients', adminA, cliente({}))).body).id
  clientAltId = clientSchema.parse((await send(app, 'post', '/clients', adminA, cliente({ clientName: 'Otro', deliveryAddressSameAsFiscal: false, deliveryAddress: 'Entrega 200', deliveryReferences: 'portón verde' }))).body).id
  // Stock inicial: 100 de X y 10 de Y en la sucursal 0.
  const adj = await send(app, 'post', '/stock/adjustments', adminA, {
    branchId: branch0(),
    reason: 'found',
    lines: [
      { productId: prodX, mode: 'increase', quantity: 100 },
      { productId: prodY, mode: 'increase', quantity: 10 },
    ],
  })
  expect(adj.status).toBe(201)
}, 300_000)

afterAll(async () => {
  try {
    await removeFixtureCompany(app.database, A)
    await removeFixtureCompany(app.database, B)
  } finally {
    await app?.app.close()
  }
})

describe('alta de pedido', () => {
  let first = ''

  it('resuelve el precio con la lista del cliente, calcula todo en el servidor y congela el snapshot', async () => {
    const res = await place(order([{ productId: prodX, quantity: 3, unitDiscount: 50 }, { productId: prodY, quantity: 2 }]))
    expect(res.status).toBe(201)
    const o = orderSchema.parse(res.body)
    first = o.id
    expect(o).toMatchObject({
      orderNumber: 'PED-000001',
      commercialStatus: 'confirmed',
      status: 'pending',
      currency: 'ARS',
      priceListName: 'Mayorista',
      clientName: 'Almacén Don Pepe',
      clientCuit: '30-12345678-9',
      clientIvaCondition: 'Responsable Inscripto',
      deliveryAddress: 'Fiscal 100',
      sellerName: 'Ana',
      version: 1,
    })
    // X: precio 1000 × 90 % = 900; 3 u., descuento 50 → bruto 2700, desc 150, neto 2550, IVA 21 % = 535,5 → 536, total 3086.
    expect(o.lines[0]).toMatchObject({ sku: 'ORD-X', unitPrice: 900, unitDiscount: 50, taxRateBp: 2100, gross: 2700, discount: 150, net: 2550, tax: 536, total: 3086, deliveredQuantity: 0 })
    // Y: 500 × 90 % = 450; 2 u. → neto 900, IVA 10,5 % = 94,5 → 95, total 995.
    expect(o.lines[1]).toMatchObject({ unitPrice: 450, net: 900, tax: 95, total: 995 })
    expect(o).toMatchObject({ subtotal: 3600, discount: 150, tax: 631, total: 4081 })
    expect(o.history).toHaveLength(1)
    expect(o.history[0]).toMatchObject({ status: 'pending', userId: A.admin.id })
  })

  it('reserva el stock de la sucursal de origen y deja el movimiento en el kardex', async () => {
    expect(await stock(prodX, 'ORD-X')).toMatchObject({ physical: 100, reserved: 3, available: 97 })
    expect(await stock(prodY, 'ORD-Y')).toMatchObject({ physical: 10, reserved: 2, available: 8 })
    const kardex = await get(app, `/stock/movements?branchId=${branch0()}&productId=${prodX}&kind=reservation`, adminA)
    expect(kardex.body).toMatchObject({ items: [{ kind: 'reservation', reservedDelta: 3, physicalDelta: 0, physicalAfter: 100, source: { type: 'order', id: first } }] })
  })

  it('el pedido no cambia aunque cambien el producto o el cliente (snapshot)', async () => {
    const product = productSchema.parse((await get(app, `/products/${prodX}`, adminA)).body)
    await send(app, 'put', `/products/${prodX}`, adminA, { sku: 'ORD-X2', barcode: '', name: 'Renombrado', description: '', category: 'Almacén', unitOfMeasure: 'Unidad', supplierId: product.supplierId, cost: money(10), price: money(9999), taxRateBp: 0, version: product.version })
    const o = orderSchema.parse((await get(app, `/orders/${first}`, adminA)).body)
    expect(o.lines[0]).toMatchObject({ sku: 'ORD-X', name: 'Prod ORD-X', unitPrice: 900, taxRateBp: 2100 })
  })

  it('numera correlativo; un rechazo no consume número y no deja nada (todo o nada)', async () => {
    const tooMuch = await place(order([{ productId: prodY, quantity: 1 }, { productId: prodX, quantity: 98 }]))
    expect(tooMuch.status).toBe(422)
    expect(code(tooMuch)).toBe('insufficient-stock')
    // La línea de Y (que sí alcanzaba) también se deshizo.
    expect(await stock(prodY, 'ORD-Y')).toMatchObject({ reserved: 2 })
    const next = orderSchema.parse((await place(order([{ productId: prodY, quantity: 1 }], { notes: 'segundo' }))).body)
    expect(next.orderNumber).toBe('PED-000002')
    expect(next.notes).toBe('segundo')
  })

  it('la dirección de entrega: la del cliente si no usa la fiscal; si viene en el pedido, esa', async () => {
    const alt = orderSchema.parse((await place(order([{ productId: prodY, quantity: 1 }], { clientId: clientAltId }))).body)
    expect(alt).toMatchObject({ deliveryAddress: 'Entrega 200', deliveryReferences: 'portón verde' })
    const explicit = orderSchema.parse((await place(order([{ productId: prodY, quantity: 1 }], { deliveryAddress: 'Otra 5', deliveryReferences: 'fondo' }))).body)
    expect(explicit).toMatchObject({ deliveryAddress: 'Otra 5', deliveryReferences: 'fondo' })
  })

  it('una lista explícita pisa la del cliente', async () => {
    const lists = await send(app, 'post', '/price-lists', adminA, { name: 'Minorista', percentBp: 10000 })
    const o = orderSchema.parse((await place(order([{ productId: prodY, quantity: 1 }], { priceListId: priceListSchema.parse(lists.body).id }))).body)
    expect(o.lines[0]?.unitPrice).toBe(500)
  })

  it('rechaza cliente, lista o productos inválidos, descuentos mayores al precio y monedas mezcladas', async () => {
    const bad = async (body: object) => code(await place(body))
    expect(await bad(order([{ productId: prodY, quantity: 1 }], { clientId: '01a213e3-ee3b-75eb-b5fc-cf377b42ec73' }))).toBe('invalid-client')
    expect(await bad(order([{ productId: prodY, quantity: 1 }], { priceListId: '01a213e3-ee3b-75eb-b5fc-cf377b42ec73' }))).toBe('invalid-price-list')
    expect(await bad(order([{ productId: prodB, quantity: 1 }]))).toBe('invalid-product')
    expect(await bad(order([{ productId: prodY, quantity: 1, unitDiscount: 451 }]))).toBe('invalid-discount')
    expect(await bad(order([{ productId: prodY, quantity: 1 }, { productId: prodUsd, quantity: 1 }]))).toBe('currency-mismatch')
    const inactive = productSchema.parse((await get(app, `/products/${prodY}`, adminA)).body)
    await send(app, 'post', `/products/${prodY}/deactivate`, adminA, { version: inactive.version })
    expect(await bad(order([{ productId: prodY, quantity: 1 }]))).toBe('inactive-product')
    await send(app, 'post', `/products/${prodY}/activate`, adminA, { version: inactive.version + 1 })
    const cli = clientSchema.parse((await get(app, `/clients/${clientAltId}`, adminA)).body)
    await send(app, 'post', `/clients/${clientAltId}/deactivate`, adminA, { version: cli.version })
    expect(await bad(order([{ productId: prodY, quantity: 1 }], { clientId: clientAltId }))).toBe('inactive-client')
  })

  it('el cliente no manda precios ni totales (400)', async () => {
    expect((await place(order([{ productId: prodY, quantity: 1, unitPrice: 1 }]))).status).toBe(400)
    expect((await place(order([{ productId: prodY, quantity: 1 }], { total: 1 }))).status).toBe(400)
    expect((await place(order([]))).status).toBe(400)
  })
})

describe('listado y detalle', () => {
  it('lista a nivel empresa con filtros, y el detalle trae líneas e historial', async () => {
    const all = orderPageSchema.parse((await get(app, '/orders', adminA)).body)
    expect(all.total).toBeGreaterThanOrEqual(4)
    expect(all.items[0]?.lineCount).toBeGreaterThan(0)
    const byNumber = orderPageSchema.parse((await get(app, '/orders?search=PED-000001', adminA)).body)
    expect(byNumber.items.map(o => o.orderNumber)).toEqual(['PED-000001'])
    const byClient = orderPageSchema.parse((await get(app, `/orders?clientId=${clientAltId}`, adminA)).body)
    expect(byClient.total).toBe(1)
    expect(orderPageSchema.parse((await get(app, `/orders?branchId=${branch1()}`, adminA)).body).total).toBe(0)
    expect(orderPageSchema.parse((await get(app, '/orders?sortField=total&sortDirection=asc', adminA)).body).items[0]?.total).toBeLessThanOrEqual(all.items[0]?.total ?? 0)
    expect((await get(app, '/orders?sortField=nope', adminA)).status).toBe(400)
  })

  it('trae las tarjetas (hoy, pendientes, facturación por moneda), que no cambian con el estado y sí con la sucursal', async () => {
    const page = orderPageSchema.parse((await get(app, '/orders?pageSize=100', adminA)).body)
    const items = page.items
    expect(page.aggregates).toMatchObject({ todayCount: items.length, pendingCount: items.length, preparingCount: 0, dispatchedCount: 0 })
    expect(page.aggregates?.todayRevenueByCurrency).toEqual([{ currency: 'ARS', amount: items.reduce((n, o) => n + o.total, 0) }])
    const filtered = orderPageSchema.parse((await get(app, '/orders?commercialStatus=cancelled', adminA)).body)
    expect(filtered.total).toBe(0)
    expect(filtered.aggregates).toEqual(page.aggregates)
    const other = orderPageSchema.parse((await get(app, `/orders?branchId=${branch1()}`, adminA)).body)
    expect(other.aggregates).toEqual({ todayCount: 0, pendingCount: 0, preparingCount: 0, dispatchedCount: 0, todayRevenueByCurrency: [] })
  })

  it('los filtros de fecha usan la zona de la empresa', async () => {
    const today = orderPageSchema.parse((await get(app, '/orders', adminA)).body).items[0]?.date ?? ''
    expect(orderPageSchema.parse((await get(app, `/orders?from=${today}&to=${today}`, adminA)).body).total).toBeGreaterThanOrEqual(4)
    expect(orderPageSchema.parse((await get(app, '/orders?to=2020-01-01', adminA)).body).total).toBe(0)
  })

  it('la otra empresa no ve los pedidos de A', async () => {
    expect(orderPageSchema.parse((await get(app, '/orders', adminB)).body).total).toBe(0)
    const one = orderPageSchema.parse((await get(app, '/orders?search=PED-000001', adminA)).body).items[0]
    expect((await get(app, `/orders/${one?.id}`, adminB)).status).toBe(404)
    const cross = await send(app, 'post', '/orders', adminB, { clientId, branchId: B.branchIds[0], paymentMethod: 'efectivo', lines: [{ productId: prodB, quantity: 1 }] })
    expect(code(cross)).toBe('invalid-client')
  })
})

describe('cancelación', () => {
  it('libera la reserva, deja historial y no se puede repetir', async () => {
    const o = orderSchema.parse((await place(order([{ productId: prodX, quantity: 10 }]))).body)
    const before = await stock(prodX, 'ORD-X')
    expect(before?.reserved).toBe(13)
    const stale = await send(app, 'post', `/orders/${o.id}/cancel`, adminA, { version: 9 })
    expect(stale.status).toBe(409)
    const cancelled = await send(app, 'post', `/orders/${o.id}/cancel`, adminA, { version: o.version })
    expect(cancelled.status).toBe(201)
    const c = orderSchema.parse(cancelled.body)
    expect(c).toMatchObject({ commercialStatus: 'cancelled', status: 'cancelled', version: 2 })
    expect(c.history.map(h => h.status)).toEqual(['pending', 'cancelled'])
    expect(await stock(prodX, 'ORD-X')).toMatchObject({ reserved: 3, available: 97 })
    const again = await send(app, 'post', `/orders/${o.id}/cancel`, adminA, { version: 2 })
    expect(code(again)).toBe('order-already-cancelled')
    const released = await get(app, `/stock/movements?branchId=${branch0()}&productId=${prodX}&kind=reservation-release`, adminA)
    expect(released.body).toMatchObject({ items: [{ reservedDelta: -10, source: { type: 'order', id: o.id } }] })
  })

  it('un pedido cancelado deja de reservar y se puede volver a pedir ese stock', async () => {
    const o = orderSchema.parse((await place(order([{ productId: prodX, quantity: 97 }]))).body)
    expect((await stock(prodX, 'ORD-X'))?.available).toBe(0)
    await send(app, 'post', `/orders/${o.id}/cancel`, adminA, { version: 1 })
    expect((await stock(prodX, 'ORD-X'))?.available).toBe(97)
  })
})

describe('permisos y sucursal', () => {
  it('sin orders.crear / orders.anular es 403', async () => {
    expect((await place(order([{ productId: prodX, quantity: 1 }]), limitedA)).status).toBe(403)
    expect((await get(app, '/orders', limitedA)).status).toBe(403)
  })

  it('la sucursal de origen tiene que estar habilitada para el usuario', async () => {
    const res = await place(order([{ productId: prodX, quantity: 1 }], { branchId: B.branchIds[0] }))
    expect(res.status).toBe(403)
    expect(code(res)).toBe('branch-not-enabled')
  })
})

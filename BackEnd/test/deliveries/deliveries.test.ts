// BE-6: entregas con líneas, despacho (FEFO), remitos, rechazo y devolución, de punta a punta contra
// sdgpd_test (AppModule real). Cada escenario usa su propio pedido, así que no dependen entre sí.
import {
  clientSchema,
  deliveryNotePageSchema,
  deliveryNoteSchema,
  deliveryPageSchema,
  deliverySchema,
  errorBodySchema,
  movementPageSchema,
  orderPageSchema,
  orderSchema,
  priceListSchema,
  productSchema,
  stockPageSchema,
  supplierSchema,
} from '@sdgpd/contracts'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MOTIVOS } from '../../src/masters/default-motivos.ts'
import { newId } from '../../src/db/ids.ts'
import { motivos } from '../../src/db/schema/index.ts'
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

// Cada escenario encadena varios comandos de decenas de consultas contra una base remota.
vi.setConfig({ testTimeout: 240_000, hookTimeout: 300_000 })

let app: AuthApp
let A: FixtureCompany
let B: FixtureCompany
let admin: string
let adminB: string
let limited: string
let clientId: string
let prodX: string
let prodY: string

const money = (amount: number) => ({ amount, currency: 'ARS' })
const code = (res: { body: unknown }): string => errorBodySchema.parse(res.body).code
const b0 = () => A.branchIds[0]
const b1 = () => A.branchIds[1]

let supplierSeq = 0
async function product(sku: string, price: number): Promise<string> {
  const cuit = `30-7000000${++supplierSeq}-1`
  const supplier = supplierSchema.parse((await send(app, 'post', '/suppliers', admin, { name: `Prov ${sku}`, cuit })).body)
  return productSchema.parse((await send(app, 'post', '/products', admin, { sku, name: `Prod ${sku}`, category: 'Almacén', unitOfMeasure: 'Unidad', supplierId: supplier.id, cost: money(price / 2), price: money(price) })).body).id
}
const adjust = (branchId: string, lines: object[]) => send(app, 'post', '/stock/adjustments', admin, { branchId, reason: 'found', lines })

/** El saldo del producto en la sucursal. */
async function bal(productId: string, branchId: string, sku: string) {
  const page = stockPageSchema.parse((await get(app, `/stock?branchId=${branchId}&search=${sku}`, admin)).body)
  const item = page.items.find(i => i.productId === productId)
  if (item === undefined) throw new Error(`sin saldo de ${sku}`)
  return item
}

/** Un pedido nuevo en la sucursal 0. */
async function placeOrder(lines: { productId: string; quantity: number }[], branchId = b0()) {
  const res = await send(app, 'post', '/orders', admin, { clientId, branchId, paymentMethod: 'efectivo', lines })
  expect(res.status).toBe(201)
  return orderSchema.parse(res.body)
}
const createDelivery = (orderId: string, extra: object = {}) => send(app, 'post', '/deliveries', admin, { orderId, branchId: b0(), date: '2026-12-01', ...extra })
const cmd = (id: string, action: string, body: object) => send(app, 'post', `/deliveries/${id}/${action}`, admin, body)
async function delivery(id: string) {
  return deliverySchema.parse((await get(app, `/deliveries/${id}`, admin)).body)
}
async function order(id: string) {
  return orderSchema.parse((await get(app, `/orders/${id}`, admin)).body)
}

beforeAll(async () => {
  app = await createAuthApp()
  A = await createFixtureCompany(app.database, 'da')
  B = await createFixtureCompany(app.database, 'db')
  admin = (await loginOk(app, A.admin.email)).accessToken
  adminB = (await loginOk(app, B.admin.email)).accessToken
  limited = (await loginOk(app, A.limited.email)).accessToken
  await app.database.withTenant(A.empresaId, async tx => {
    for (const m of DEFAULT_MOTIVOS) await tx.insert(motivos).values({ id: newId(), empresaId: A.empresaId, ...m })
  })
  const list = priceListSchema.parse((await send(app, 'post', '/price-lists', admin, { name: 'Minorista', percentBp: 10000 })).body)
  clientId = clientSchema.parse((await send(app, 'post', '/clients', admin, { clientName: 'Cliente Entregas', cuit: '30-12345678-9', address: 'Calle 1', priceListId: list.id })).body).id
  prodX = await product('DLV-X', 1000)
  prodY = await product('DLV-Y', 500)
  // X: sucursal 0 con un lote que vence primero (10) y el sin lote (90); sucursal 1 con 20. Y: sucursal 0 con 50.
  const lines0 = [
    { productId: prodX, mode: 'increase', quantity: 10, lotNumber: 'L-VENCE', expirationDate: '2027-01-31' },
    { productId: prodX, mode: 'increase', quantity: 90 },
    { productId: prodY, mode: 'increase', quantity: 50 },
  ]
  expect((await adjust(b0(), lines0)).status).toBe(201)
  expect((await adjust(b1(), [{ productId: prodX, mode: 'increase', quantity: 20 }])).status).toBe(201)
}, 300_000)

afterAll(async () => {
  try {
    await removeFixtureCompany(app.database, A)
    await removeFixtureCompany(app.database, B)
  } finally {
    await app?.app.close()
  }
})

describe('crear, validar y cancelar', () => {
  it('nace CREADO con lo pendiente de despachar por defecto y deja la reserva en la sucursal', async () => {
    const o = await placeOrder([{ productId: prodX, quantity: 30 }, { productId: prodY, quantity: 5 }])
    expect(o.lines.map(l => [l.pendingToDispatch, l.pendingToDeliver])).toEqual([[30, 30], [5, 5]])
    const res = await createDelivery(o.id, { estimatedWindow: '09:00 - 11:00', priority: 'high' })
    expect(res.status).toBe(201)
    const d = deliverySchema.parse(res.body)
    expect(d).toMatchObject({ status: 'CREADO', orderNumber: o.orderNumber, branchId: b0(), clientName: 'Cliente Entregas', priority: 'high', deliveryNoteId: null, version: 1 })
    expect(d.lines.map(l => [l.sku, l.dispatchedQuantity])).toEqual([['DLV-X', 30], ['DLV-Y', 5]])
    expect(d.history).toHaveLength(1)
    expect(d.allowedTransitions.find(t => t.transition === 'EN_TRANSITO')).toMatchObject({ allowed: true, reasonCode: null })
    expect(d.allowedTransitions.find(t => t.transition === 'FINALIZADO')).toMatchObject({ allowed: false, reasonCode: 'not-dispatched' })
    const after = await order(o.id)
    expect(after.status).toBe('preparing')
    expect(after.lines.map(l => [l.pendingToDispatch, l.pendingToDeliver])).toEqual([[0, 30], [0, 5]])
    expect(await bal(prodX, b0(), 'DLV-X')).toMatchObject({ physical: 100, reserved: 30 })
  })

  it('rechaza la sobreentrega, las líneas ajenas y el pedido cancelado o inexistente', async () => {
    const o = await placeOrder([{ productId: prodY, quantity: 4 }])
    const line = o.lines[0]?.id ?? ''
    expect(code(await createDelivery(o.id, { lines: [{ orderLineId: line, quantity: 5 }] }))).toBe('over-delivery')
    expect(code(await createDelivery(o.id, { lines: [{ orderLineId: newId(), quantity: 1 }] }))).toBe('invalid-line')
    expect(code(await createDelivery(newId()))).toBe('invalid-order')
    // Parcial: 3 de 4; lo que queda (1) se puede despachar y 2 más no.
    expect((await createDelivery(o.id, { lines: [{ orderLineId: line, quantity: 3 }] })).status).toBe(201)
    expect(code(await createDelivery(o.id, { lines: [{ orderLineId: line, quantity: 2 }] }))).toBe('over-delivery')
    expect((await order(o.id)).lines[0]).toMatchObject({ pendingToDispatch: 1, pendingToDeliver: 4 })
    expect((await createDelivery(o.id)).status).toBe(201)
    expect(code(await createDelivery(o.id))).toBe('over-delivery')
  })

  it('cancelar una entrega CREADO libera su pendiente de despachar y no mueve el stock', async () => {
    const o = await placeOrder([{ productId: prodY, quantity: 2 }])
    const d = deliverySchema.parse((await createDelivery(o.id)).body)
    const reservedBefore = (await bal(prodY, b0(), 'DLV-Y')).reserved
    const res = await cmd(d.id, 'cancel', { version: d.version })
    expect(deliverySchema.parse(res.body)).toMatchObject({ status: 'CANCELADO', version: 2 })
    expect((await order(o.id)).lines[0]?.pendingToDispatch).toBe(2)
    expect((await bal(prodY, b0(), 'DLV-Y')).reserved).toBe(reservedBefore)
    expect(code(await cmd(d.id, 'cancel', { version: 2 }))).toBe('invalid-transition')
    expect(code(await cmd(d.id, 'dispatch', { version: 2 }))).toBe('invalid-transition')
  })

  it('reprogramar cambia la fecha, deja el historial y vuelve a CREADO; el motivo OTRO exige texto', async () => {
    const o = await placeOrder([{ productId: prodY, quantity: 1 }])
    const d = deliverySchema.parse((await createDelivery(o.id)).body)
    expect(code(await cmd(d.id, 'reprogram', { version: 1, newDate: '2026-12-05', motivoCode: 'OTRO' }))).toBe('invalid-motivo')
    expect(code(await cmd(d.id, 'reprogram', { version: 1, newDate: '2026-12-05', motivoCode: 'NO_EXISTE' }))).toBe('invalid-motivo')
    const res = await cmd(d.id, 'reprogram', { version: 1, newDate: '2026-12-05', motivoCode: 'CLIMA' })
    const r = deliverySchema.parse(res.body)
    expect(r).toMatchObject({ status: 'CREADO', date: '2026-12-05', version: 2 })
    expect(r.history.map(h => [h.from, h.to])).toEqual([[null, 'CREADO'], ['CREADO', 'REPROGRAMADO'], ['REPROGRAMADO', 'CREADO']])
    expect(r.history[1]).toMatchObject({ motivoCode: 'CLIMA', previousDate: '2026-12-01', newDate: '2026-12-05' })
  })
})

describe('reserva en otra sucursal (traslado)', () => {
  it('crear la entrega desde la sucursal 1 traslada la reserva; si no alcanza el disponible, 422 y no queda nada', async () => {
    const o = await placeOrder([{ productId: prodX, quantity: 8 }])
    const before0 = (await bal(prodX, b0(), 'DLV-X')).reserved
    const before1 = (await bal(prodX, b1(), 'DLV-X')).reserved
    const d = deliverySchema.parse((await createDelivery(o.id, { branchId: b1() })).body)
    expect(d.branchId).toBe(b1())
    expect((await bal(prodX, b0(), 'DLV-X')).reserved).toBe(before0 - 8)
    expect((await bal(prodX, b1(), 'DLV-X')).reserved).toBe(before1 + 8)
    // La sucursal 1 tiene 20 y 8 ya están reservados: 13 no entran.
    const big = await placeOrder([{ productId: prodX, quantity: 13 }])
    const fail = await createDelivery(big.id, { branchId: b1() })
    expect(fail.status).toBe(422)
    expect(code(fail)).toBe('insufficient-stock')
    expect((await bal(prodX, b1(), 'DLV-X')).reserved).toBe(before1 + 8)
    expect((await order(big.id)).lines[0]?.pendingToDispatch).toBe(13)
    // Despachar baja el físico y la reserva de la sucursal 1.
    await cmd(d.id, 'dispatch', { version: 1 })
    expect(await bal(prodX, b1(), 'DLV-X')).toMatchObject({ physical: 12, reserved: before1 })
  })
})

describe('despacho y remito', () => {
  let orderId = ''
  let deliveryId = ''
  let noteId = ''

  it('despachar baja físico y reserva por lote FEFO y deja un movimiento por lote', async () => {
    const o = await placeOrder([{ productId: prodX, quantity: 15 }])
    orderId = o.id
    const d = deliverySchema.parse((await createDelivery(o.id)).body)
    deliveryId = d.id
    const before = await bal(prodX, b0(), 'DLV-X')
    const res = await cmd(d.id, 'dispatch', { version: d.version })
    expect(deliverySchema.parse(res.body)).toMatchObject({ status: 'EN_TRANSITO', version: 2 })
    expect(await bal(prodX, b0(), 'DLV-X')).toMatchObject({ physical: before.physical - 15, reserved: before.reserved - 15 })
    const lots = await get(app, `/stock/lots?branchId=${b0()}&productId=${prodX}`, admin)
    // El lote que vence primero se vació y ya no aparece; queda el sin lote.
    expect((lots.body as { items: { lotNumber: string }[] }).items.map(l => l.lotNumber)).toEqual([''])
    const kardex = movementPageSchema.parse((await get(app, `/stock/movements?branchId=${b0()}&productId=${prodX}&kind=dispatch`, admin)).body)
    expect(kardex.items.map(m => [m.lotNumber, m.physicalDelta, m.reservedDelta]).sort()).toEqual([
      ['', -5, -5],
      ['L-VENCE', -10, -10],
    ])
    expect((await order(o.id)).status).toBe('dispatched')
    expect(code(await cmd(d.id, 'dispatch', { version: 2 }))).toBe('invalid-transition')
    expect(code(await cmd(d.id, 'cancel', { version: 2 }))).toBe('invalid-transition')
  })

  it('registrar: valida líneas, sumas, motivo y evidencia (A6)', async () => {
    const line = (await order(orderId)).lines[0]?.id ?? ''
    const reg = (body: object) => cmd(deliveryId, 'register', { version: 2, ...body })
    expect(code(await reg({ lines: [{ orderLineId: newId(), deliveredQuantity: 15, rejectedQuantity: 0 }] }))).toBe('invalid-line')
    expect(code(await reg({ lines: [{ orderLineId: line, deliveredQuantity: 10, rejectedQuantity: 3 }] }))).toBe('over-delivery')
    expect(code(await reg({ lines: [{ orderLineId: line, deliveredQuantity: 10, rejectedQuantity: 5 }] }))).toBe('invalid-motivo')
    expect(code(await reg({ lines: [{ orderLineId: line, deliveredQuantity: 10, rejectedQuantity: 5, motivoCode: 'OTRO' }] }))).toBe('invalid-motivo')
    expect(code(await reg({ lines: [{ orderLineId: line, deliveredQuantity: 10, rejectedQuantity: 5, motivoCode: 'MERCADERIA_DANADA' }] }))).toBe('evidence-required')
    // Nada de lo rechazado dejó rastro.
    expect((await order(orderId)).lines[0]?.deliveredQuantity).toBe(0)
    expect((await bal(prodX, b0(), 'DLV-X')).inReturnTransit).toBe(0)
  })

  it('registrar con rechazo: crea el remito, suma lo entregado y deja lo rechazado en tránsito de retorno', async () => {
    const line = (await order(orderId)).lines[0]?.id ?? ''
    const evidence = [newId()]
    const res = await cmd(deliveryId, 'register', {
      version: 2,
      lines: [{ orderLineId: line, deliveredQuantity: 10, rejectedQuantity: 5, motivoCode: 'MERCADERIA_DANADA' }],
      evidenceIds: evidence,
    })
    expect(res.status).toBe(201)
    const d = deliverySchema.parse(res.body)
    expect(d).toMatchObject({ status: 'FINALIZADO', version: 3 })
    noteId = d.deliveryNoteId ?? ''
    expect(noteId).not.toBe('')
    const note = deliveryNoteSchema.parse((await get(app, `/delivery-notes/${noteId}`, admin)).body)
    expect(note).toMatchObject({ deliveryId, orderId, evidenceIds: evidence, isTotalRejection: false, createdBy: A.admin.id })
    expect(note.noteNumber).toMatch(/^REM-\d{6}$/)
    expect(note.lines[0]).toMatchObject({ offeredQuantity: 15, deliveredQuantity: 10, rejectedQuantity: 5, motivoCode: 'MERCADERIA_DANADA', inReturnTransitQuantity: 5, pendingReturnQuantity: 5 })
    const o = await order(orderId)
    // Lo rechazado vuelve a quedar pendiente (ADR-BE-008, sub-decisión 2).
    expect(o.lines[0]).toMatchObject({ deliveredQuantity: 10, pendingToDeliver: 5, pendingToDispatch: 5 })
    expect(o.status).toBe('dispatched')
    expect((await bal(prodX, b0(), 'DLV-X')).inReturnTransit).toBe(5)
    expect(code(await cmd(deliveryId, 'register', { version: 3, lines: [{ orderLineId: line, deliveredQuantity: 15, rejectedQuantity: 0 }] }))).toBe('invalid-transition')
    const byOrder = deliveryNotePageSchema.parse((await get(app, `/delivery-notes?orderId=${orderId}`, admin)).body)
    expect(byOrder.items.map(n => n.id)).toEqual([noteId])
    expect(deliveryPageSchema.parse((await get(app, `/deliveries?orderId=${orderId}&status=FINALIZADO`, admin)).body).total).toBe(1)
  })

  it('confirmar la devolución en partes: stock, cuarentena y faltante; más que el pendiente es over-return', async () => {
    const note = deliveryNoteSchema.parse((await get(app, `/delivery-notes/${noteId}`, admin)).body)
    const noteLineId = note.lines[0]?.id ?? ''
    const before = await bal(prodX, b0(), 'DLV-X')
    const confirm = (lines: object[]) => send(app, 'post', `/delivery-notes/${noteId}/confirm-return`, admin, { lines })
    expect(code(await confirm([{ noteLineId, receivedQuantity: 6, destination: 'stock' }]))).toBe('over-return')
    expect(code(await confirm([{ noteLineId: newId(), receivedQuantity: 1, destination: 'stock' }]))).toBe('invalid-line')
    const first = deliveryNoteSchema.parse((await confirm([{ noteLineId, receivedQuantity: 3, destination: 'stock', missingQuantity: 1 }])).body)
    expect(first.lines[0]?.pendingReturnQuantity).toBe(1)
    expect(await bal(prodX, b0(), 'DLV-X')).toMatchObject({ physical: before.physical + 3, inReturnTransit: 1, quarantine: 0 })
    const second = deliveryNoteSchema.parse((await confirm([{ noteLineId, receivedQuantity: 1, destination: 'quarantine' }])).body)
    expect(second.lines[0]?.pendingReturnQuantity).toBe(0)
    expect(await bal(prodX, b0(), 'DLV-X')).toMatchObject({ physical: before.physical + 3, inReturnTransit: 0, quarantine: 1 })
    expect(code(await confirm([{ noteLineId, receivedQuantity: 1, destination: 'stock' }]))).toBe('over-return')
    // Conciliación: el físico es la suma de los lotes.
    const lots = await get(app, `/stock/lots?branchId=${b0()}&productId=${prodX}&includeEmpty=true`, admin)
    const total = (lots.body as { items: { quantity: number }[] }).items.reduce((n, l) => n + l.quantity, 0)
    expect(total).toBe((await bal(prodX, b0(), 'DLV-X')).physical)
  })

  it('se puede volver a despachar lo rechazado: pide reserva nueva y completa el pedido', async () => {
    const o = await order(orderId)
    const second = deliverySchema.parse((await createDelivery(orderId)).body)
    expect(second.lines[0]?.dispatchedQuantity).toBe(5)
    await cmd(second.id, 'dispatch', { version: 1 })
    const line = o.lines[0]?.id ?? ''
    const res = await cmd(second.id, 'register', { version: 2, lines: [{ orderLineId: line, deliveredQuantity: 5, rejectedQuantity: 0 }] })
    expect(res.status).toBe(201)
    const done = await order(orderId)
    expect(done).toMatchObject({ status: 'delivered' })
    expect(done.lines[0]).toMatchObject({ deliveredQuantity: 15, pendingToDeliver: 0, pendingToDispatch: 0 })
    // Entregado por completo: inmutable.
    expect(code(await send(app, 'post', `/orders/${orderId}/cancel`, admin, { version: done.version }))).toBe('order-locked')
    expect(code(await createDelivery(orderId))).toBe('order-locked')
  })

  it('un rechazo total sin logística inversa no deja tránsito de retorno', async () => {
    const o = await placeOrder([{ productId: prodY, quantity: 2 }])
    const d = deliverySchema.parse((await createDelivery(o.id)).body)
    await cmd(d.id, 'dispatch', { version: 1 })
    const before = await bal(prodY, b0(), 'DLV-Y')
    const res = await cmd(d.id, 'register', { version: 2, lines: [{ orderLineId: o.lines[0]?.id, deliveredQuantity: 0, rejectedQuantity: 2, motivoCode: 'ERROR_CARGA_YA_RESUELTO' }] })
    expect(res.status).toBe(201)
    const note = deliveryNoteSchema.parse((await get(app, `/delivery-notes/${deliverySchema.parse(res.body).deliveryNoteId}`, admin)).body)
    expect(note).toMatchObject({ isTotalRejection: true })
    expect(note.lines[0]).toMatchObject({ inReturnTransitQuantity: 0, pendingReturnQuantity: 0 })
    expect((await bal(prodY, b0(), 'DLV-Y')).inReturnTransit).toBe(before.inReturnTransit)
  })
})

describe('cancelar el pedido con entregas', () => {
  it('cancela las entregas CREADO y libera la reserva donde esté; lo despachado sigue su curso', async () => {
    const o = await placeOrder([{ productId: prodY, quantity: 6 }])
    const line = o.lines[0]?.id ?? ''
    const sent = deliverySchema.parse((await createDelivery(o.id, { lines: [{ orderLineId: line, quantity: 2 }] })).body)
    await cmd(sent.id, 'dispatch', { version: 1 })
    const open = deliverySchema.parse((await createDelivery(o.id, { lines: [{ orderLineId: line, quantity: 3 }] })).body)
    const before = await bal(prodY, b0(), 'DLV-Y')
    const res = await send(app, 'post', `/orders/${o.id}/cancel`, admin, { version: o.version })
    expect(res.status).toBe(201)
    expect(orderSchema.parse(res.body).status).toBe('cancelled')
    expect((await delivery(open.id)).status).toBe('CANCELADO')
    expect((await delivery(sent.id)).status).toBe('EN_TRANSITO')
    // Quedaban 4 reservadas (6 − 2 despachadas): se liberaron todas.
    expect((await bal(prodY, b0(), 'DLV-Y')).reserved).toBe(before.reserved - 4)
    // La entrega que ya salió se puede registrar igual.
    const reg = await cmd(sent.id, 'register', { version: 2, lines: [{ orderLineId: line, deliveredQuantity: 2, rejectedQuantity: 0 }] })
    expect(reg.status).toBe(201)
  })
})

describe('permisos, sucursal y aislamiento', () => {
  it('sin logistics.crear / editar es 403; el listado exige logistics.ver', async () => {
    expect((await get(app, '/deliveries', limited)).status).toBe(403)
    expect((await send(app, 'post', '/deliveries', limited, { orderId: newId(), branchId: b0(), date: '2026-12-01' })).status).toBe(403)
    expect((await send(app, 'post', `/deliveries/${newId()}/dispatch`, limited, { version: 1 })).status).toBe(403)
  })

  it('el listado filtra por sucursal, estado y texto, y la otra empresa no ve nada', async () => {
    const all = deliveryPageSchema.parse((await get(app, '/deliveries', admin)).body)
    expect(all.total).toBeGreaterThan(5)
    const agg = all.aggregates
    expect(agg?.totalCount).toBe(all.total)
    expect((agg?.createdCount ?? 0) + (agg?.inTransitCount ?? 0) + (agg?.finalizedCount ?? 0) + (agg?.cancelledCount ?? 0)).toBe(all.total)
    // Los contadores no cambian al filtrar por estado.
    const cancelled = deliveryPageSchema.parse((await get(app, '/deliveries?status=CANCELADO', admin)).body)
    expect(cancelled.aggregates).toEqual(agg)
    expect(cancelled.total).toBe(agg?.cancelledCount)
    expect(deliveryPageSchema.parse((await get(app, `/deliveries?branchId=${b1()}`, admin)).body).items.every(d => d.branchId === b1())).toBe(true)
    expect(deliveryPageSchema.parse((await get(app, '/deliveries?search=Entregas&status=CANCELADO', admin)).body).items.every(d => d.status === 'CANCELADO')).toBe(true)
    expect(deliveryPageSchema.parse((await get(app, '/deliveries', adminB)).body).total).toBe(0)
    const one = all.items[0]
    expect((await get(app, `/deliveries/${one?.id}`, adminB)).status).toBe(404)
    expect((await get(app, '/deliveries?sortField=nope', admin)).status).toBe(400)
  })

  it('las tarjetas de Pedidos cuentan los estados derivados igual que el listado', async () => {
    const page = orderPageSchema.parse((await get(app, '/orders?pageSize=100', admin)).body)
    const count = (status: string) => page.items.filter(o => o.status === status).length
    expect(page.aggregates).toMatchObject({ pendingCount: count('pending'), preparingCount: count('preparing'), dispatchedCount: count('dispatched') })
    expect(count('preparing') + count('dispatched') + count('delivered') + count('cancelled')).toBeGreaterThan(0)
  })

  it('la sucursal de despacho tiene que estar habilitada para el usuario', async () => {
    const res = await send(app, 'post', '/deliveries', admin, { orderId: newId(), branchId: B.branchIds[0], date: '2026-12-01' })
    expect(res.status).toBe(403)
    expect(code(res)).toBe('branch-not-enabled')
  })
})

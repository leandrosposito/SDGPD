// BE-7: archivos (URLs firmadas), viajes, paradas, asignación, salida a la calle, POD, "no visitada" y
// posición, de punta a punta contra sdgpd_test (AppModule real).
import {
  clientSchema,
  createUploadResponseSchema,
  deliverySchema,
  deliveryNoteSchema,
  errorBodySchema,
  fileSchema,
  orderSchema,
  podSchema,
  priceListSchema,
  productSchema,
  registerPodResponseSchema,
  stockPageSchema,
  supplierSchema,
  assignDeliveriesResponseSchema,
  markStopNotVisitedResponseSchema,
  tripPageSchema,
  tripPositionResultSchema,
  tripPositionSchema,
  tripRouteSchema,
  tripSchema,
  type Trip,
} from '@sdgpd/contracts'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { FileUrlSigner } from '../../src/files/storage.ts'
import { newId } from '../../src/db/ids.ts'
import { DEFAULT_MOTIVOS } from '../../src/masters/default-motivos.ts'
import { motivos } from '../../src/db/schema/index.ts'
import { testConfig } from '../support/db.ts'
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

vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 })

let app: AuthApp
let A: FixtureCompany
let B: FixtureCompany
let admin: string
let adminB: string
let limited: string
let clientId: string
let prodX: string
let vehicleId: string
let driverId: string
let png: Buffer

const money = (amount: number) => ({ amount, currency: 'ARS' })
const code = (res: { body: unknown }): string => errorBodySchema.parse(res.body).code
const b0 = () => A.branchIds[0]
const b1 = () => A.branchIds[1]

async function placeOrder(quantity: number, branchId = b0()) {
  const res = await send(app, 'post', '/orders', admin, { clientId, branchId, paymentMethod: 'efectivo', lines: [{ productId: prodX, quantity }] })
  expect(res.status).toBe(201)
  return orderSchema.parse(res.body)
}
/** Un pedido con su entrega CREADO (la sucursal por defecto es la 0). */
async function makeDelivery(quantity: number, branchId = b0()) {
  const order = await placeOrder(quantity, branchId)
  const res = await send(app, 'post', '/deliveries', admin, { orderId: order.id, branchId, date: '2026-12-01' })
  expect(res.status).toBe(201)
  return { order, delivery: deliverySchema.parse(res.body) }
}
const createTrip = async (stops: number, extra: object = {}) =>
  tripSchema.parse(
    (await send(app, 'post', '/trips', admin, { branchId: b0(), vehicleId, driverId, date: '2026-12-01', stops: Array.from({ length: stops }, (_, i) => ({ clientName: `Cliente ${i + 1}`, address: `Calle ${i + 1}` })), ...extra })).body,
  )
const trip = async (id: string): Promise<Trip> => tripSchema.parse((await get(app, `/trips/${id}`, admin)).body)
const assign = (tripId: string, stopId: string, version: number, selection: object, force?: object) =>
  send(app, 'post', `/trips/${tripId}/stops/${stopId}/assign`, admin, { version, selection, ...(force === undefined ? {} : { force }) })
const transition = (t: Trip, to: string) => send(app, 'post', `/trips/${t.id}/transition`, admin, { version: t.version, to })
async function stockX() {
  const page = stockPageSchema.parse((await get(app, `/stock?branchId=${b0()}&search=TRP-X`, admin)).body)
  const item = page.items.find(i => i.productId === prodX)
  if (item === undefined) throw new Error('sin saldo')
  return item
}
async function upload(kind: 'evidence' | 'pod-signature' | 'pod-image') {
  const res = await send(app, 'post', '/uploads', admin, { kind, contentType: 'image/png', sizeBytes: png.length, fileName: 'f.png' })
  expect(res.status).toBe(201)
  const created = createUploadResponseSchema.parse(res.body)
  const put = await request(app.app.getHttpServer()).put(created.upload.url).set('Content-Type', 'image/png').send(png)
  expect(put.status).toBe(200)
  return created.file.id
}

beforeAll(async () => {
  app = await createAuthApp()
  A = await createFixtureCompany(app.database, 'ta')
  B = await createFixtureCompany(app.database, 'tb')
  admin = (await loginOk(app, A.admin.email)).accessToken
  adminB = (await loginOk(app, B.admin.email)).accessToken
  limited = (await loginOk(app, A.limited.email)).accessToken
  // Un PNG mínimo válido (1×1).
  png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
  await app.database.withTenant(A.empresaId, async tx => {
    for (const m of DEFAULT_MOTIVOS) await tx.insert(motivos).values({ id: newId(), empresaId: A.empresaId, ...m })
  })
  const list = priceListSchema.parse((await send(app, 'post', '/price-lists', admin, { name: 'Minorista', percentBp: 10000 })).body)
  clientId = clientSchema.parse((await send(app, 'post', '/clients', admin, { clientName: 'Cliente Viajes', cuit: '30-12345678-9', address: 'Calle 1', priceListId: list.id })).body).id
  const supplier = supplierSchema.parse((await send(app, 'post', '/suppliers', admin, { name: 'Prov TRP', cuit: '30-70000004-1' })).body)
  prodX = productSchema.parse((await send(app, 'post', '/products', admin, { sku: 'TRP-X', name: 'Prod TRP-X', category: 'Almacén', unitOfMeasure: 'Unidad', supplierId: supplier.id, cost: money(500), price: money(1000) })).body).id
  expect((await send(app, 'post', '/stock/adjustments', admin, { branchId: b0(), reason: 'found', lines: [{ productId: prodX, mode: 'increase', quantity: 500 }] })).status).toBe(201)
  expect((await send(app, 'post', '/stock/adjustments', admin, { branchId: b1(), reason: 'found', lines: [{ productId: prodX, mode: 'increase', quantity: 50 }] })).status).toBe(201)
  vehicleId = ((await send(app, 'post', '/vehicles', admin, { patente: 'AB123CD', tipo: 'Furgón', capacidad: { bultos: 10, pesoKg: 1000, volumenM3: 10, refrigerado: false, zonasHabilitadas: [] } })).body as { id: string }).id
  driverId = ((await send(app, 'post', '/drivers', admin, { nombre: 'Chofer Uno', licencia: 'B1' })).body as { id: string }).id
}, 300_000)

afterAll(async () => {
  try {
    await removeFixtureCompany(app.database, A)
    await removeFixtureCompany(app.database, B)
  } finally {
    await app?.app.close()
  }
})

describe('archivos y URLs firmadas', () => {
  it('declarar, subir con la URL firmada y bajar con la URL firmada de descarga', async () => {
    const res = await send(app, 'post', '/uploads', admin, { kind: 'evidence', contentType: 'image/png', sizeBytes: png.length, fileName: 'foto.png' })
    const created = createUploadResponseSchema.parse(res.body)
    expect(created.file).toMatchObject({ status: 'pending', downloadUrl: null, kind: 'evidence' })
    expect(created.upload).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'image/png' } })
    const server = app.app.getHttpServer()
    // Sin subir todavía no hay descarga.
    expect(fileSchema.parse((await get(app, `/uploads/${created.file.id}`, admin)).body).downloadUrl).toBeNull()
    // Content-Type distinto del declarado, tamaño distinto y firma adulterada.
    expect((await request(server).put(created.upload.url).set('Content-Type', 'image/jpeg').send(png)).status).toBe(422)
    await expect(request(server).put(created.upload.url).set('Content-Type', 'image/png').send(Buffer.concat([png, png]))).rejects.toMatchObject({
      code: 'ECONNRESET',
    })
    expect((await request(server).put(created.upload.url.replace(/s=[^&]+/, 's=xxxx')).set('Content-Type', 'image/png').send(png)).status).toBe(403)
    const ok = await request(server).put(created.upload.url).set('Content-Type', 'image/png').send(png)
    expect(ok.status).toBe(200)
    expect((await request(server).put(created.upload.url).set('Content-Type', 'image/png').send(png)).status).toBe(422)
    const meta = fileSchema.parse((await get(app, `/uploads/${created.file.id}`, admin)).body)
    expect(meta).toMatchObject({ status: 'uploaded', sizeBytes: png.length })
    const down = await request(server).get(meta.downloadUrl ?? '').buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = []
      r.on('data', (c: Buffer) => chunks.push(c))
      r.on('end', () => cb(null, Buffer.concat(chunks)))
    })
    expect(down.status).toBe(200)
    expect(down.headers['content-type']).toBe('image/png')
    expect((down.body as Buffer).equals(png)).toBe(true)
    // La URL de subida no sirve para bajar.
    expect((await request(server).get(created.upload.url)).status).toBe(403)
  })

  it('una URL vencida, de otro archivo o de otra empresa no sirve; los archivos no se ven entre empresas', async () => {
    const created = createUploadResponseSchema.parse((await send(app, 'post', '/uploads', admin, { kind: 'pod-image', contentType: 'image/png', sizeBytes: png.length, fileName: 'x.png' })).body)
    const signer = new FileUrlSigner(testConfig().files.signingKey)
    const expired = signer.sign(A.empresaId, created.file.id, 'put', new Date(Date.now() - 60_000))
    expect((await request(app.app.getHttpServer()).put(expired).set('Content-Type', 'image/png').send(png)).status).toBe(403)
    const otherFile = signer.sign(A.empresaId, newId(), 'put', new Date(Date.now() + 60_000)).replace(/\/files\/[^/]+\//, `/files/${created.file.id}/`)
    expect((await request(app.app.getHttpServer()).put(otherFile).set('Content-Type', 'image/png').send(png)).status).toBe(403)
    expect((await get(app, `/uploads/${created.file.id}`, adminB)).status).toBe(404)
    expect((await send(app, 'post', '/uploads', admin, { kind: 'evidence', contentType: 'application/pdf', sizeBytes: 10, fileName: 'x.pdf' })).status).toBe(400)
    expect((await send(app, 'post', '/uploads', limited, { kind: 'evidence', contentType: 'image/png', sizeBytes: 10, fileName: 'x.png' })).status).toBe(403)
  })
})

describe('viaje: alta, asignación, capacidad y estados', () => {
  it('nace Planificado con sus paradas y numeración VIA; vehículo o chofer inválidos son 422', async () => {
    const t = await createTrip(2)
    expect(t).toMatchObject({ status: 'Planificado', tripNumber: 'VIA-000001', usedBultos: 0, capacityBultos: 10, overloaded: false, version: 1 })
    expect(t.stops.map(s => [s.order, s.status])).toEqual([[1, 'Pendiente'], [2, 'Pendiente']])
    expect(t.allowedTransitions.find(a => a.transition === 'Despachado')).toMatchObject({ allowed: true })
    expect(t.allowedTransitions.find(a => a.transition === 'Rendido')).toMatchObject({ allowed: false, reasonCode: 'not-in-progress' })
    expect(code(await send(app, 'post', '/trips', admin, { branchId: b0(), vehicleId: newId(), driverId, date: '2026-12-01', stops: [] }))).toBe('invalid-vehicle')
    expect(code(await send(app, 'post', '/trips', admin, { branchId: b0(), vehicleId, driverId: newId(), date: '2026-12-01', stops: [] }))).toBe('invalid-driver')
    expect(tripPageSchema.parse((await get(app, '/trips?status=Planificado', admin)).body).items[0]).toMatchObject({ stopCount: expect.any(Number) as number })
  })

  it('asigna por lista; capacidad por bultos con override con motivo; conflictos y entregas inválidas', async () => {
    const t = await createTrip(2)
    const d1 = await makeDelivery(6)
    const d2 = await makeDelivery(6)
    const [s1, s2] = t.stops
    expect(s1 && s2).toBeTruthy()
    const first = assignDeliveriesResponseSchema.parse((await assign(t.id, s1?.id ?? '', t.version, { mode: 'list', deliveryIds: [d1.delivery.id] })).body)
    expect(first.assignedIds).toEqual([d1.delivery.id])
    expect(first.trip).toMatchObject({ usedBultos: 6, overloaded: false, version: 2 })
    // Versión vieja: 409.
    expect((await assign(t.id, s1?.id ?? '', 1, { mode: 'list', deliveryIds: [d2.delivery.id] })).status).toBe(409)
    // No entra (6 + 6 > 10): 422, y con override sin motivo tampoco.
    const noFit = await assign(t.id, s2?.id ?? '', 2, { mode: 'list', deliveryIds: [d2.delivery.id] })
    expect(code(noFit)).toBe('exceeds-capacity')
    expect(code(await assign(t.id, s2?.id ?? '', 2, { mode: 'list', deliveryIds: [d2.delivery.id] }, { reason: '' }))).toBe('validation-error')
    const forced = assignDeliveriesResponseSchema.parse((await assign(t.id, s2?.id ?? '', 2, { mode: 'list', deliveryIds: [d2.delivery.id] }, { reason: 'Va un poco apretado' })).body)
    expect(forced.trip).toMatchObject({ usedBultos: 12, overloaded: true })
    expect(forced.trip.overrides).toEqual([expect.objectContaining({ reason: 'Va un poco apretado', deltaBultos: 2, userId: A.admin.id })])
    expect((await delivery(d1.delivery.id)).tripId).toBe(t.id)

    // Otro viaje: la entrega ya asignada vuelve como conflicto, la libre se asigna.
    const other = await createTrip(1)
    const d3 = await makeDelivery(1)
    const res = assignDeliveriesResponseSchema.parse(
      (await assign(other.id, other.stops[0]?.id ?? '', other.version, { mode: 'list', deliveryIds: [d1.delivery.id, d3.delivery.id] })).body,
    )
    expect(res.assignedIds).toEqual([d3.delivery.id])
    expect(res.conflicts).toEqual([{ deliveryId: d1.delivery.id, assignedToTripId: t.id }])
    // Entrega de otra sucursal o inexistente: 422 invalid-delivery.
    const elsewhere = await makeDelivery(1, b1())
    expect(code(await assign(other.id, other.stops[0]?.id ?? '', res.trip.version, { mode: 'list', deliveryIds: [elsewhere.delivery.id] }))).toBe('invalid-delivery')
    expect(code(await assign(other.id, other.stops[0]?.id ?? '', res.trip.version, { mode: 'list', deliveryIds: [newId()] }))).toBe('invalid-delivery')
  })

  it('el modo filtro resuelve las entregas CREADO de la sucursal, sin las excluidas', async () => {
    const t = await createTrip(1)
    const a = await makeDelivery(1)
    const b = await makeDelivery(1)
    const res = assignDeliveriesResponseSchema.parse(
      (await assign(t.id, t.stops[0]?.id ?? '', t.version, { mode: 'filter', filters: { date: '2026-12-01', search: 'Viajes' }, excludedIds: [b.delivery.id] })).body,
    )
    expect(res.assignedIds).toContain(a.delivery.id)
    expect(res.assignedIds).not.toContain(b.delivery.id)
    expect(res.trip.usedBultos).toBeGreaterThanOrEqual(1)
  })

  it('desasignar, reordenar y cancelar el viaje (suelta las entregas)', async () => {
    const t = await createTrip(2)
    const d = await makeDelivery(2)
    const [s1, s2] = t.stops
    const assigned = assignDeliveriesResponseSchema.parse((await assign(t.id, s1?.id ?? '', t.version, { mode: 'list', deliveryIds: [d.delivery.id] })).body)
    expect(code(await send(app, 'post', `/trips/${t.id}/stops/${s2?.id}/unassign`, admin, { version: assigned.trip.version, deliveryIds: [d.delivery.id] }))).toBe('delivery-not-in-stop')
    const reordered = tripSchema.parse((await send(app, 'put', `/trips/${t.id}/stops/order`, admin, { version: assigned.trip.version, stopIds: [s2?.id, s1?.id] })).body)
    expect(reordered.stops.map(s => s.id)).toEqual([s2?.id, s1?.id])
    expect(code(await send(app, 'put', `/trips/${t.id}/stops/order`, admin, { version: reordered.version, stopIds: [s1?.id] }))).toBe('stops-mismatch')
    const unassigned = tripSchema.parse((await send(app, 'post', `/trips/${t.id}/stops/${s1?.id}/unassign`, admin, { version: reordered.version, deliveryIds: [d.delivery.id] })).body)
    expect(unassigned.usedBultos).toBe(0)
    expect((await delivery(d.delivery.id)).tripId).toBeNull()
    await assign(t.id, s1?.id ?? '', unassigned.version, { mode: 'list', deliveryIds: [d.delivery.id] })
    const cancelled = tripSchema.parse((await transition(await trip(t.id), 'Cancelado')).body)
    expect(cancelled.status).toBe('Cancelado')
    expect((await delivery(d.delivery.id)).tripId).toBeNull()
    expect(code(await transition(cancelled, 'Despachado'))).toBe('invalid-transition')
  })
})

async function delivery(id: string) {
  return deliverySchema.parse((await get(app, `/deliveries/${id}`, admin)).body)
}

describe('salir a la calle, POD, no visitada, posición y rendición', () => {
  it('Despachado no mueve stock; EnTransito despacha todas las entregas; la posición y el recorrido', async () => {
    const t = await createTrip(2)
    const d1 = await makeDelivery(3)
    const d2 = await makeDelivery(2)
    const [s1, s2] = t.stops
    let current = assignDeliveriesResponseSchema.parse((await assign(t.id, s1?.id ?? '', t.version, { mode: 'list', deliveryIds: [d1.delivery.id] })).body).trip
    current = assignDeliveriesResponseSchema.parse((await assign(t.id, s2?.id ?? '', current.version, { mode: 'list', deliveryIds: [d2.delivery.id] })).body).trip
    expect(code(await transition(current, 'EnTransito'))).toBe('invalid-transition')
    const before = await stockX()
    current = tripSchema.parse((await transition(current, 'Despachado')).body)
    expect((await stockX()).physical).toBe(before.physical)
    expect((await delivery(d1.delivery.id)).status).toBe('CREADO')
    // Sin salir, no hay posición.
    expect(code(await send(app, 'post', `/trips/${t.id}/position`, admin, { lat: -31.4, lng: -64.18, deviceAt: new Date().toISOString() }))).toBe('trip-not-in-progress')
    current = tripSchema.parse((await transition(current, 'EnTransito')).body)
    expect((await stockX()).physical).toBe(before.physical - 5)
    expect((await delivery(d1.delivery.id)).status).toBe('EN_TRANSITO')
    expect((await delivery(d2.delivery.id)).status).toBe('EN_TRANSITO')
    expect(current.allowedTransitions.find(a => a.transition === 'Cancelado')).toMatchObject({ allowed: false, reasonCode: 'already-departed' })

    expect(tripPositionResultSchema.parse((await get(app, `/trips/${t.id}/position`, admin)).body).position).toBeNull()
    for (const [i, lat] of [-31.4, -31.41, -31.42].entries()) {
      const res = await send(app, 'post', `/trips/${t.id}/position`, admin, { lat, lng: -64.18, accuracy: 5, deviceAt: new Date(Date.now() + i * 1000).toISOString() })
      expect(res.status).toBe(201)
      expect(tripPositionSchema.parse(res.body)).toMatchObject({ lat, accuracy: 5 })
    }
    expect(tripPositionResultSchema.parse((await get(app, `/trips/${t.id}/position`, admin)).body).position).toMatchObject({ lat: -31.42 })
    const route = tripRouteSchema.parse((await get(app, `/trips/${t.id}/route`, admin)).body)
    expect(route).toMatchObject({ totalPoints: 3, simplified: false })
    expect(route.points.map(p => p.lat)).toEqual([-31.4, -31.41, -31.42])
    expect((await send(app, 'post', `/trips/${t.id}/position`, admin, { lat: 100, lng: 0, deviceAt: new Date().toISOString() })).status).toBe(400)

    // Rendir con paradas pendientes: no.
    expect(code(await transition(current, 'Rendido'))).toBe('stops-pending')

    // POD de la parada 1: archivos inexistentes, lo entregado y la parada Visitada.
    const sig = await upload('pod-signature')
    const photo = await upload('pod-image')
    const line = d1.order.lines[0]?.id ?? ''
    const podBody = (extra: object = {}) => ({
      deliveryId: d1.delivery.id,
      deliveryVersion: 2,
      receiver: { name: 'Juan Pérez', document: '30111222' },
      signatureFileId: sig,
      imageFileIds: [photo],
      location: { lat: -31.4, lng: -64.18, accuracy: 8 },
      notes: 'Todo OK',
      deviceAt: new Date().toISOString(),
      lines: [{ orderLineId: line, deliveredQuantity: 3, rejectedQuantity: 0 }],
      ...extra,
    })
    expect(code(await send(app, 'post', `/trips/${t.id}/stops/${s1?.id}/pod`, admin, podBody({ signatureFileId: newId() })))).toBe('invalid-file')
    expect(code(await send(app, 'post', `/trips/${t.id}/stops/${s2?.id}/pod`, admin, podBody()))).toBe('delivery-not-in-stop')
    const res = await send(app, 'post', `/trips/${t.id}/stops/${s1?.id}/pod`, admin, podBody())
    expect(res.status).toBe(201)
    const pod = registerPodResponseSchema.parse(res.body)
    expect(pod.pod).toMatchObject({ receiverName: 'Juan Pérez', signatureFileId: sig, imageFileIds: [photo], location: { lat: -31.4, lng: -64.18, accuracy: 8 }, createdBy: A.admin.id })
    expect(pod.delivery).toMatchObject({ status: 'FINALIZADO', tripId: t.id })
    expect(pod.delivery.deliveryNoteId).not.toBeNull()
    expect(pod.trip.stops.find(s => s.id === s1?.id)?.status).toBe('Visitada')
    expect(podSchema.parse((await get(app, `/deliveries/${d1.delivery.id}/pod`, admin)).body).id).toBe(pod.pod.id)
    expect((await get(app, `/deliveries/${d2.delivery.id}/pod`, admin)).status).toBe(404)
    expect(code(await send(app, 'post', `/trips/${t.id}/stops/${s1?.id}/pod`, admin, podBody({ deliveryVersion: 3 })))).toBe('pod-already-registered')
    expect((await delivery(d1.delivery.id)).history.map(h => h.to)).toEqual(['CREADO', 'EN_TRANSITO', 'FINALIZADO'])

    // Parada 2 no visitada con el viaje en la calle: cierra con rechazo total y la mercadería vuelve.
    const afterPod = await trip(t.id)
    expect(code(await send(app, 'post', `/trips/${t.id}/stops/${s2?.id}/not-visited`, admin, { version: afterPod.version, motivoCode: 'OTRO', newDate: '2026-12-05' }))).toBe('invalid-motivo')
    expect(code(await send(app, 'post', `/trips/${t.id}/stops/${s2?.id}/not-visited`, admin, { version: afterPod.version, motivoCode: 'NEGOCIO_CERRADO', newDate: '2026-12-05' }))).toBe('evidence-required')
    const evidence = await upload('evidence')
    const nv = await send(app, 'post', `/trips/${t.id}/stops/${s2?.id}/not-visited`, admin, { version: afterPod.version, motivoCode: 'NEGOCIO_CERRADO', newDate: '2026-12-05', evidenceIds: [evidence] })
    expect(nv.status).toBe(201)
    const outcome = markStopNotVisitedResponseSchema.parse(nv.body)
    expect(outcome.outcomes).toEqual([{ deliveryId: d2.delivery.id, outcome: 'closed-with-return' }])
    expect(outcome.trip.stops.find(s => s.id === s2?.id)?.status).toBe('NoVisitada')
    const closed = await delivery(d2.delivery.id)
    expect(closed.status).toBe('FINALIZADO')
    const note = deliveryNoteSchema.parse((await get(app, `/delivery-notes/${closed.deliveryNoteId}`, admin)).body)
    expect(note).toMatchObject({ isTotalRejection: true, evidenceIds: [evidence] })
    expect(note.lines[0]).toMatchObject({ motivoCode: 'NEGOCIO_CERRADO', rejectedQuantity: 2, inReturnTransitQuantity: 2 })
    expect((await stockX()).inReturnTransit).toBe(2)
    // El pedido recupera el pendiente para despachar de nuevo.
    expect((await orderOf(d2.order.id)).lines[0]).toMatchObject({ pendingToDispatch: 2, pendingToDeliver: 2 })
    expect(code(await send(app, 'post', `/trips/${t.id}/stops/${s2?.id}/not-visited`, admin, { version: outcome.trip.version, motivoCode: 'CLIENTE_AUSENTE', newDate: '2026-12-05' }))).toBe('stop-not-pending')

    // Todas las paradas resueltas: se rinde.
    const rendered = tripSchema.parse((await transition(outcome.trip, 'Rendido')).body)
    expect(rendered.status).toBe('Rendido')
    expect(code(await send(app, 'post', `/trips/${t.id}/position`, admin, { lat: 0, lng: 0, deviceAt: new Date().toISOString() }))).toBe('trip-not-in-progress')
  })

  it('no visitada con el viaje Despachado: las entregas se reprograman y salen del viaje', async () => {
    const t = await createTrip(1)
    const d = await makeDelivery(2)
    let current = assignDeliveriesResponseSchema.parse((await assign(t.id, t.stops[0]?.id ?? '', t.version, { mode: 'list', deliveryIds: [d.delivery.id] })).body).trip
    // Planificado: todavía no hay visita posible.
    expect(code(await send(app, 'post', `/trips/${t.id}/stops/${t.stops[0]?.id}/not-visited`, admin, { version: current.version, motivoCode: 'CLIENTE_AUSENTE', newDate: '2026-12-05' }))).toBe('trip-not-in-progress')
    current = tripSchema.parse((await transition(current, 'Despachado')).body)
    const reservedBefore = (await stockX()).reserved
    const res = await send(app, 'post', `/trips/${t.id}/stops/${t.stops[0]?.id}/not-visited`, admin, { version: current.version, motivoCode: 'CLIENTE_AUSENTE', newDate: '2026-12-05' })
    expect(res.status).toBe(201)
    const out = markStopNotVisitedResponseSchema.parse(res.body)
    expect(out.outcomes).toEqual([{ deliveryId: d.delivery.id, outcome: 'reprogrammed' }])
    expect(out.trip.stops[0]).toMatchObject({ status: 'NoVisitada', deliveryIds: [] })
    const reprogrammed = await delivery(d.delivery.id)
    expect(reprogrammed).toMatchObject({ status: 'CREADO', date: '2026-12-05', tripId: null })
    expect(reprogrammed.history.at(-1)).toMatchObject({ from: 'REPROGRAMADO', to: 'CREADO', motivoCode: 'CLIENTE_AUSENTE', previousDate: '2026-12-01', newDate: '2026-12-05' })
    expect((await stockX()).reserved).toBe(reservedBefore)
    // Sin paradas pendientes, el viaje (que no salió) todavía se puede cancelar.
    expect(tripSchema.parse((await transition(out.trip, 'Cancelado')).body).status).toBe('Cancelado')
  })
})

async function orderOf(id: string) {
  return orderSchema.parse((await get(app, `/orders/${id}`, admin)).body)
}

describe('permisos y aislamiento', () => {
  it('sin logistics.editar es 403 y la otra empresa no ve los viajes de A', async () => {
    const t = await createTrip(1)
    expect((await get(app, '/trips', limited)).status).toBe(403)
    expect((await send(app, 'post', `/trips/${t.id}/transition`, limited, { version: 1, to: 'Despachado' })).status).toBe(403)
    expect((await get(app, `/trips/${t.id}`, adminB)).status).toBe(404)
    expect(tripPageSchema.parse((await get(app, '/trips', adminB)).body).total).toBe(0)
    const res = await send(app, 'post', '/trips', admin, { branchId: B.branchIds[0], vehicleId, driverId, date: '2026-12-01', stops: [] })
    expect(res.status).toBe(403)
    expect(code(res)).toBe('branch-not-enabled')
  })
})

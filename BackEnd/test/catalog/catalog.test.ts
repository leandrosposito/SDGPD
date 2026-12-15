// BE-3: productos, clientes y listas de precios, de punta a punta contra sdgpd_test (AppModule real).
import {
  applyPriceList,
  clientPageSchema,
  clientSchema,
  clientSearchResultSchema,
  errorBodySchema,
  priceListListSchema,
  priceListSchema,
  productPageSchema,
  productSchema,
  productSearchResultSchema,
  supplierSchema,
} from '@sdgpd/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_PRICE_LISTS } from '../../src/catalog/default-price-lists.ts'
import { newId } from '../../src/db/ids.ts'
import { priceLists } from '../../src/db/schema/index.ts'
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
let supplierA: string
let supplierB: string
let minoristaA: string

beforeAll(async () => {
  app = await createAuthApp()
  A = await createFixtureCompany(app.database, 'ca')
  B = await createFixtureCompany(app.database, 'cb')
  adminA = (await loginOk(app, A.admin.email)).accessToken
  adminB = (await loginOk(app, B.admin.email)).accessToken
  limitedA = (await loginOk(app, A.limited.email)).accessToken
  // Las 3 listas iniciales de la empresa A (lo que hace db:seed-dev).
  await app.database.withTenant(A.empresaId, async tx => {
    for (const l of DEFAULT_PRICE_LISTS) await tx.insert(priceLists).values({ id: newId(), empresaId: A.empresaId, ...l })
  })
  supplierA = supplierSchema.parse((await send(app, 'post', '/suppliers', adminA, { name: 'Prov A', cuit: '30-70000000-1' })).body).id
  supplierB = supplierSchema.parse((await send(app, 'post', '/suppliers', adminB, { name: 'Prov B', cuit: '30-70000000-1' })).body).id
  const lists = priceListListSchema.parse((await get(app, '/price-lists', adminA)).body)
  minoristaA = lists.items.find(l => l.name === 'Minorista')?.id ?? ''
})

afterAll(async () => {
  try {
    await removeFixtureCompany(app.database, A)
    await removeFixtureCompany(app.database, B)
  } finally {
    await app?.app.close()
  }
})

const code = (res: { body: unknown }): string => errorBodySchema.parse(res.body).code
const ars = (amount: number) => ({ amount, currency: 'ARS' })
const aceite = (supplierId: string, extra: object = {}) => ({
  sku: 'ACE-GIR-15',
  name: 'Aceite de girasol 1.5 L',
  category: 'Aceites',
  unitOfMeasure: 'Botella',
  supplierId,
  cost: ars(150_000),
  price: ars(210_000),
  ...extra,
})

describe('listas de precios', () => {
  it('las 3 listas iniciales se leen por nombre, como porcentaje del precio base', async () => {
    const lists = priceListListSchema.parse((await get(app, '/price-lists', adminA)).body)
    expect(lists.items.map(l => [l.name, l.percentBp])).toEqual([
      ['Distribuidor', 8000],
      ['Mayorista', 9000],
      ['Minorista', 10000],
    ])
    expect(priceListListSchema.parse((await get(app, '/price-lists', adminB)).body).items).toEqual([])
  })

  it('alta, edición con versión y nombre único por empresa sin distinguir mayúsculas', async () => {
    const created = await send(app, 'post', '/price-lists', adminA, { name: 'Gremio', percentBp: 8500 })
    expect(created.status).toBe(201)
    const list = priceListSchema.parse(created.body)
    expect(list).toMatchObject({ name: 'Gremio', percentBp: 8500, version: 1 })

    const dup = await send(app, 'post', '/price-lists', adminA, { name: 'gremio', percentBp: 9999 })
    expect(dup.status).toBe(422)
    expect(code(dup)).toBe('price-list-name-duplicado')
    expect((await send(app, 'post', '/price-lists', adminB, { name: 'Gremio', percentBp: 8500 })).status).toBe(201)

    const edited = await send(app, 'put', `/price-lists/${list.id}`, adminA, { name: 'Gremio', percentBp: 8400, version: 1 })
    expect(priceListSchema.parse(edited.body)).toMatchObject({ percentBp: 8400, version: 2 })
    expect(code(await send(app, 'put', `/price-lists/${list.id}`, adminA, { name: 'Gremio', percentBp: 8300, version: 1 }))).toBe('version-conflict')
    const clash = await send(app, 'put', `/price-lists/${list.id}`, adminA, { name: 'MAYORISTA', percentBp: 8400, version: 2 })
    expect(code(clash)).toBe('price-list-name-duplicado')
  })

  it('rechaza porcentajes fuera de rango, aísla por empresa y exige permiso', async () => {
    expect((await send(app, 'post', '/price-lists', adminA, { name: 'Mala', percentBp: 0 })).status).toBe(400)
    expect((await send(app, 'post', '/price-lists', adminA, { name: 'Mala', percentBp: 90.5 })).status).toBe(400)
    expect((await get(app, `/price-lists/${minoristaA}`, adminB)).status).toBe(404)
    expect((await send(app, 'put', `/price-lists/${minoristaA}`, adminB, { name: 'X', percentBp: 5000, version: 1 })).status).toBe(404)
    // `limited` tiene inventory.ver: lee, pero no crea ni edita.
    expect((await get(app, '/price-lists', limitedA)).status).toBe(200)
    expect((await send(app, 'post', '/price-lists', limitedA, { name: 'Otra', percentBp: 9000 })).status).toBe(403)
  })
})

describe('productos', () => {
  it('alta con IVA 21 % por defecto, Money en costo y precio, y edición con versión', async () => {
    const created = await send(app, 'post', '/products', adminA, aceite(supplierA))
    expect(created.status).toBe(201)
    const product = productSchema.parse(created.body)
    expect(product).toMatchObject({
      sku: 'ACE-GIR-15',
      status: 'active',
      taxRateBp: 2100,
      cost: ars(150_000),
      price: ars(210_000),
      barcode: '',
      version: 1,
    })

    const edited = await send(app, 'put', `/products/${product.id}`, adminA, { ...aceite(supplierA), price: ars(230_000), taxRateBp: 1050, barcode: '7790000000017', description: '', version: 1 })
    expect(edited.status).toBe(200)
    expect(productSchema.parse(edited.body)).toMatchObject({ price: ars(230_000), taxRateBp: 1050, barcode: '7790000000017', version: 2 })
    expect(code(await send(app, 'put', `/products/${product.id}`, adminA, { ...aceite(supplierA), barcode: '', description: '', taxRateBp: 2100, version: 1 }))).toBe('version-conflict')
  })

  it('el SKU es único por empresa (normalizado), repetible entre empresas, y editable', async () => {
    const dup = await send(app, 'post', '/products', adminA, aceite(supplierA, { sku: ' ace-gir-15 ' }))
    expect(dup.status).toBe(422)
    expect(code(dup)).toBe('sku-duplicado')
    expect((await send(app, 'post', '/products', adminB, aceite(supplierB))).status).toBe(201)

    const other = productSchema.parse((await send(app, 'post', '/products', adminA, aceite(supplierA, { sku: 'YER-MAT-1K', name: 'Yerba mate' }))).body)
    const body = { ...aceite(supplierA, { sku: 'ACE-GIR-15', name: 'Yerba mate' }), barcode: '', description: '', taxRateBp: 2100, version: other.version }
    expect(code(await send(app, 'put', `/products/${other.id}`, adminA, body))).toBe('sku-duplicado')
    const renamed = await send(app, 'put', `/products/${other.id}`, adminA, { ...body, sku: 'YER-MAT-2K' })
    expect(productSchema.parse(renamed.body).sku).toBe('YER-MAT-2K')
  })

  it('el proveedor tiene que ser de la empresa (invalid-supplier) y se valida el body', async () => {
    const foreign = await send(app, 'post', '/products', adminA, aceite(supplierB, { sku: 'AJENO-1' }))
    expect(foreign.status).toBe(422)
    expect(code(foreign)).toBe('invalid-supplier')
    expect(code(await send(app, 'post', '/products', adminA, aceite(newId(), { sku: 'AJENO-2' })))).toBe('invalid-supplier')
    expect((await send(app, 'post', '/products', adminA, aceite(supplierA, { sku: 'N-1', price: { amount: 10.5, currency: 'ARS' } }))).status).toBe(400)
    expect((await send(app, 'post', '/products', adminA, aceite(supplierA, { sku: 'N-2', taxRateBp: 21 * 100 + 0.5 }))).status).toBe(400)
    expect((await send(app, 'post', '/products', adminA, aceite(supplierA, { sku: 'N-3', empresaId: A.empresaId }))).status).toBe(400)
  })

  it('desactiva y reactiva con la versión leída', async () => {
    const p = productSchema.parse((await send(app, 'post', '/products', adminA, aceite(supplierA, { sku: 'TOGGLE-1' }))).body)
    const off = await send(app, 'post', `/products/${p.id}/deactivate`, adminA, { version: p.version })
    expect(productSchema.parse(off.body)).toMatchObject({ status: 'inactive', version: 2 })
    expect(code(await send(app, 'post', `/products/${p.id}/deactivate`, adminA, { version: 1 }))).toBe('version-conflict')
    expect(productSchema.parse((await send(app, 'post', `/products/${p.id}/activate`, adminA, { version: 2 })).body).status).toBe('active')
  })

  it('lista con búsqueda (el texto no es un patrón), filtros y orden; solo ve su empresa', async () => {
    await send(app, 'post', '/products', adminA, aceite(supplierA, { sku: 'PCT-100', name: 'Cloro 100% puro', category: 'Limpieza' }))
    const found = productPageSchema.parse((await get(app, '/products?search=100%25', adminA)).body)
    expect(found.items.map(p => p.sku)).toEqual(['PCT-100'])
    expect(productPageSchema.parse((await get(app, '/products?search=%25', adminA)).body).items.map(p => p.sku)).toEqual(['PCT-100'])
    expect(productPageSchema.parse((await get(app, '/products?category=Limpieza', adminA)).body).total).toBe(1)
    const bySku = productPageSchema.parse((await get(app, '/products?sortField=sku&sortDirection=desc&pageSize=100', adminA)).body)
    expect(bySku.items.map(p => p.sku)).toEqual([...bySku.items.map(p => p.sku)].sort().reverse())
    const inB = productPageSchema.parse((await get(app, '/products?pageSize=100', adminB)).body)
    expect(inB.items.map(p => p.sku)).toEqual(['ACE-GIR-15'])
    expect(code(await get(app, '/products?sortField=cost', adminA))).toBe('invalid-query')
    expect(code(await get(app, '/products?pageSize=101', adminA))).toBe('invalid-query')
  })

  it('GET /products/search está acotado (limit máx. 50) y filtra por estado (ADR-016)', async () => {
    for (let i = 0; i < 3; i++) await send(app, 'post', '/products', adminA, aceite(supplierA, { sku: `SRCH-${i}`, name: `Busqueda ${i}`, status: i === 2 ? 'inactive' : 'active' }))
    const all = productSearchResultSchema.parse((await get(app, '/products/search?q=busqueda', adminA)).body)
    expect(all.items.map(p => p.name)).toEqual(['Busqueda 0', 'Busqueda 1', 'Busqueda 2'])
    const active = productSearchResultSchema.parse((await get(app, '/products/search?q=busqueda&status=active', adminA)).body)
    expect(active.items.map(p => p.name)).toEqual(['Busqueda 0', 'Busqueda 1'])
    expect(productSearchResultSchema.parse((await get(app, '/products/search?q=busqueda&limit=1', adminA)).body).items).toHaveLength(1)
    expect(code(await get(app, '/products/search?limit=51', adminA))).toBe('invalid-query')
    expect(productSearchResultSchema.parse((await get(app, '/products/search?q=busqueda', adminB)).body).items).toEqual([])
  })

  it('un producto de otra empresa no existe (404) y sin permiso es 403', async () => {
    const inA = productPageSchema.parse((await get(app, '/products?pageSize=1', adminA)).body).items[0]
    expect((await get(app, `/products/${inA?.id}`, adminB)).status).toBe(404)
    expect((await send(app, 'post', `/products/${inA?.id}/deactivate`, adminB, { version: 1 })).status).toBe(404)
    expect((await get(app, '/products', limitedA)).status).toBe(200)
    expect((await send(app, 'post', '/products', limitedA, aceite(supplierA, { sku: 'LIM-1' }))).status).toBe(403)
    expect((await get(app, '/products/no-es-un-uuid', adminA)).status).toBe(400)
  })
})

describe('clientes', () => {
  const cliente = (extra: object = {}) => ({ clientName: 'Almacén Don Pepe', cuit: '30-71234567-8', priceListId: minoristaA, ...extra })

  it('alta con defaults, límite de crédito como Money y edición parcial con versión', async () => {
    const created = await send(app, 'post', '/clients', adminA, cliente({ creditLimit: ars(500_000_00), zone: 'Norte' }))
    expect(created.status).toBe(201)
    const c = clientSchema.parse(created.body)
    expect(c).toMatchObject({
      clientName: 'Almacén Don Pepe',
      creditLimit: ars(500_000_00),
      priceListId: minoristaA,
      isActive: true,
      deliveryAddressSameAsFiscal: true,
      email: '',
      version: 1,
    })
    expect(Object.keys(c)).not.toContain('transactions')

    const edited = await send(app, 'put', `/clients/${c.id}`, adminA, { phone: '351 555-0000', creditLimit: ars(0), version: 1 })
    expect(clientSchema.parse(edited.body)).toMatchObject({ phone: '351 555-0000', creditLimit: ars(0), zone: 'Norte', version: 2 })
    expect(code(await send(app, 'put', `/clients/${c.id}`, adminA, { phone: 'otro', version: 1 }))).toBe('version-conflict')
  })

  it('la lista de precios tiene que ser de la empresa (invalid-price-list)', async () => {
    const lists = priceListListSchema.parse((await get(app, '/price-lists', adminB)).body)
    const res = await send(app, 'post', '/clients', adminB, cliente())
    expect(res.status).toBe(422)
    expect(code(res)).toBe('invalid-price-list')
    // B solo tiene su propia lista ('Gremio', del test anterior): ninguna de las 3 de A.
    expect(lists.items.map(l => l.name)).toEqual(['Gremio'])
    const c = clientSchema.parse((await send(app, 'post', '/clients', adminA, cliente({ clientName: 'Otro' }))).body)
    expect(code(await send(app, 'put', `/clients/${c.id}`, adminA, { priceListId: newId(), version: 1 }))).toBe('invalid-price-list')
  })

  it('valida el body: CUIT, crédito negativo o con decimales, transactions y empresaId', async () => {
    expect((await send(app, 'post', '/clients', adminA, cliente({ cuit: '123' }))).status).toBe(400)
    expect((await send(app, 'post', '/clients', adminA, cliente({ creditLimit: ars(-1) }))).status).toBe(400)
    expect((await send(app, 'post', '/clients', adminA, cliente({ creditLimit: ars(10.5) }))).status).toBe(400)
    expect((await send(app, 'post', '/clients', adminA, cliente({ transactions: [] }))).status).toBe(400)
    expect((await send(app, 'post', '/clients', adminA, cliente({ empresaId: A.empresaId }))).status).toBe(400)
  })

  it('desactiva y reactiva; GET /clients/:id no filtra por estado', async () => {
    const c = clientSchema.parse((await send(app, 'post', '/clients', adminA, cliente({ clientName: 'Cerrado SA' }))).body)
    const off = await send(app, 'post', `/clients/${c.id}/deactivate`, adminA, { version: c.version })
    expect(clientSchema.parse(off.body)).toMatchObject({ isActive: false, version: 2 })
    expect(clientSchema.parse((await get(app, `/clients/${c.id}`, adminA)).body).isActive).toBe(false)
    expect(clientSchema.parse((await send(app, 'post', `/clients/${c.id}/activate`, adminA, { version: 2 })).body).isActive).toBe(true)
  })

  it('lista con búsqueda por nombre, fantasía o CUIT, filtros y orden; solo ve su empresa', async () => {
    await send(app, 'post', '/clients', adminA, cliente({ clientName: 'Ferretería 50%', cuit: '20-11111111-1', tradeName: 'El Tornillo', zone: 'Sur' }))
    expect(clientPageSchema.parse((await get(app, '/clients?search=tornillo', adminA)).body).items.map(c => c.clientName)).toEqual(['Ferretería 50%'])
    expect(clientPageSchema.parse((await get(app, '/clients?search=20-11111111', adminA)).body).total).toBe(1)
    expect(clientPageSchema.parse((await get(app, '/clients?search=50%25', adminA)).body).total).toBe(1)
    expect(clientPageSchema.parse((await get(app, '/clients?zone=Sur', adminA)).body).total).toBe(1)
    expect(clientPageSchema.parse((await get(app, '/clients?isActive=false', adminA)).body).items.every(c => !c.isActive)).toBe(true)
    expect(clientPageSchema.parse((await get(app, '/clients', adminB)).body).total).toBe(0)
    expect(code(await get(app, '/clients?sortField=creditLimit', adminA))).toBe('invalid-query')
  })

  it('GET /clients/search está acotado (limit máx. 50) y filtra por isActive (ADR-016)', async () => {
    const found = clientSearchResultSchema.parse((await get(app, '/clients/search?q=pepe&isActive=true', adminA)).body)
    expect(found.items.length).toBeGreaterThan(0)
    expect(found.items.every(c => c.isActive)).toBe(true)
    expect(clientSearchResultSchema.parse((await get(app, '/clients/search?limit=1', adminA)).body).items).toHaveLength(1)
    expect(code(await get(app, '/clients/search?limit=51', adminA))).toBe('invalid-query')
    expect(clientSearchResultSchema.parse((await get(app, '/clients/search?q=pepe', adminB)).body).items).toEqual([])
  })

  it('un cliente de otra empresa no existe (404) y sin clients.ver es 403', async () => {
    const inA = clientPageSchema.parse((await get(app, '/clients?pageSize=1', adminA)).body).items[0]
    expect((await get(app, `/clients/${inA?.id}`, adminB)).status).toBe(404)
    expect((await send(app, 'put', `/clients/${inA?.id}`, adminB, { phone: 'x', version: 1 })).status).toBe(404)
    expect((await get(app, '/clients', limitedA)).status).toBe(403)
    expect((await send(app, 'post', '/clients', limitedA, cliente())).status).toBe(403)
  })
})

describe('precio con lista', () => {
  it('el precio de un producto en una lista sale de applyPriceList sobre el precio base (centavos enteros)', async () => {
    const mayorista = priceListListSchema.parse((await get(app, '/price-lists', adminA)).body).items.find(l => l.name === 'Mayorista')
    const p = productPageSchema.parse((await get(app, '/products?search=ACE-GIR-15', adminA)).body).items[0]
    expect(p).toBeDefined()
    expect(Number.isInteger(applyPriceList(p?.price.amount ?? 0, mayorista?.percentBp ?? 0))).toBe(true)
  })
})

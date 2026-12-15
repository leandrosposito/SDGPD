// Suite funcional de aislamiento entre empresas (ADR-BE-002). Dos empresas, A y B, con una fila
// en cada tabla; con el tenant de A, ninguna operación alcanza las filas de B. Cada tabla con RLS
// necesita un caso en ISOLATION_CASES: el primer test compara contra el catálogo y falla si falta alguno.
// Corre como sdgpd_app_test a través de Database.withTenant, el mismo camino que la aplicación.
import { createHash } from 'node:crypto'
import { eq, type SQL, sql } from 'drizzle-orm'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Database, type TenantTx } from '../../src/db/database.ts'
import { newId } from '../../src/db/ids.ts'
import {
  auditLog,
  branches,
  clients,
  companies,
  deliveries,
  deliveryHistory,
  deliveryLines,
  deliveryNoteLines,
  deliveryNotes,
  documentCounters,
  drivers,
  files,
  idempotencyKeys,
  inventoryMovements,
  loginAttempts,
  motivos,
  orderHistory,
  orderLines,
  pods,
  orders,
  priceLists,
  productLots,
  products,
  refreshTokens,
  replenishmentRequests,
  returnReceiptLines,
  returnReceipts,
  rolePermissions,
  roles,
  stockAdjustmentLines,
  stockAdjustments,
  stockBalances,
  stockReservations,
  suppliers,
  tripOverrides,
  tripPositions,
  tripStopDeliveries,
  tripStops,
  trips,
  userBranches,
  users,
  vehicles,
} from '../../src/db/schema/index.ts'
import { INSUFFICIENT_PRIVILEGE, pgCode, rawTestClient, testConfig } from '../support/db.ts'
import { testPasswordHash } from '../support/tenants.ts'

type Tenant = {
  companyId: string
  branchId: string
  roleId: string
  permissionId: string
  userId: string
  userBranchId: string
  refreshTokenId: string
  idempotencyKey: string
  auditId: string
  label: string
  /** Una fila de cada tabla de BE-2 a BE-5 (ids por tenant). */
  b: Record<BKey, string>
}

const B_KEYS = ['supplier', 'vehicle', 'driver', 'motivo', 'priceList', 'product', 'client', 'balance', 'lot', 'movement', 'adjustment', 'adjustmentLine', 'replenishment', 'order', 'orderLine', 'orderHistory', 'delivery', 'deliveryLine', 'deliveryHistory', 'note', 'noteLine', 'receipt', 'receiptLine', 'reservation', 'file', 'trip', 'stop', 'assignment', 'override', 'position', 'pod'] as const
type BKey = (typeof B_KEYS)[number]

type IsolationCase = {
  /** Columna que lleva el tenant (empresa_id; en companies, el propio id). */
  tenantColumn: string
  /** Condición que identifica LA fila de prueba del tenant en esta tabla. */
  match: (t: Tenant) => SQL
  /** SET que el test intenta aplicar a la fila de B. */
  mutation: SQL
  /** Expresión que se lee (como B) para comprobar que su fila no cambió. */
  probe: SQL
  /** Inserta una fila NUEVA de esta tabla con el empresa_id dado. */
  insertWith: (tx: TenantTx, empresaId: string) => Promise<unknown>
  /** Append-only: el rol no tiene UPDATE ni DELETE, así que esas operaciones fallan por permisos. */
  appendOnly?: true
}

/** Desde BE-1a, user_id tiene FK a users: la fila de prueba de cada tenant usa su usuario real. */
const auditRow = (empresaId: string, userId: string, id = newId()) => ({
  id,
  empresaId,
  userId,
  action: 'create' as const,
  entity: 'isolation-probe',
  entityId: newId(),
  before: null,
  after: { probe: true },
  requestId: newId(),
})

const ISOLATION_CASES: Record<string, IsolationCase> = {
  companies: {
    tenantColumn: 'id',
    match: t => sql`id = ${t.companyId}`,
    mutation: sql`name = 'modificada por A'`,
    probe: sql`name`,
    insertWith: (tx, empresaId) =>
      tx.insert(companies).values({ id: empresaId, name: 'intrusa', timezone: 'America/Argentina/Cordoba' }),
  },
  branches: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.branchId}`,
    mutation: sql`name = 'modificada por A'`,
    probe: sql`name`,
    insertWith: (tx, empresaId) =>
      tx.insert(branches).values({
        id: newId(),
        empresaId,
        name: 'intrusa',
        code: `X-${newId().slice(-6)}`,
        city: 'x',
        address: 'x',
      }),
  },
  idempotency_keys: {
    tenantColumn: 'empresa_id',
    match: t => sql`key = ${t.idempotencyKey}`,
    mutation: sql`payload_hash = 'modificada por A'`,
    probe: sql`payload_hash`,
    insertWith: (tx, empresaId) =>
      tx.insert(idempotencyKeys).values({
        empresaId,
        userId: newId(),
        operation: 'POST /intrusa',
        key: newId(),
        payloadHash: 'x',
        expiresAt: sql`now() + interval '1 hour'`,
      }),
  },
  audit_log: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.auditId}`,
    mutation: sql`entity = 'modificada por A'`,
    probe: sql`entity`,
    insertWith: (tx, empresaId) => tx.insert(auditLog).values(auditRow(empresaId, newId())),
    appendOnly: true,
  },
  document_counters: {
    tenantColumn: 'empresa_id',
    match: t => sql`empresa_id = ${t.companyId} and series = 'PED'`,
    mutation: sql`last_value = last_value + 1000`,
    probe: sql`last_value`,
    insertWith: (tx, empresaId) => tx.insert(documentCounters).values({ empresaId, series: 'REM', lastValue: 1 }),
  },
  // Identidad (BE-1a). Las FK de los insertWith apuntan a filas inexistentes a propósito: RLS rechaza
  // antes (WITH CHECK se evalúa antes que la FK, que es un trigger AFTER).
  roles: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.roleId}`,
    mutation: sql`name = 'modificada por A'`,
    probe: sql`name`,
    insertWith: (tx, empresaId) => tx.insert(roles).values({ id: newId(), empresaId, name: `intruso ${newId()}` }),
  },
  role_permissions: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.permissionId}`,
    mutation: sql`action = 'forzar'`,
    probe: sql`action`,
    insertWith: (tx, empresaId) =>
      tx.insert(rolePermissions).values({ id: newId(), empresaId, roleId: newId(), module: 'orders', action: 'ver' }),
  },
  users: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.userId}`,
    mutation: sql`full_name = 'modificada por A'`,
    probe: sql`full_name`,
    insertWith: (tx, empresaId) =>
      tx.insert(users).values({
        id: newId(),
        empresaId,
        email: `intruso-${newId()}@sdgpd.test`,
        fullName: 'intruso',
        passwordHash: '$argon2id$intruso',
        roleId: newId(),
      }),
  },
  user_branches: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.userBranchId}`,
    mutation: sql`branch_id = branch_id`,
    probe: sql`branch_id`,
    insertWith: (tx, empresaId) => tx.insert(userBranches).values({ id: newId(), empresaId, userId: newId(), branchId: newId() }),
  },
  refresh_tokens: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.refreshTokenId}`,
    mutation: sql`revoked_at = now()`,
    probe: sql`revoked_at`,
    insertWith: (tx, empresaId) =>
      tx.insert(refreshTokens).values({
        id: newId(),
        empresaId,
        userId: newId(),
        familyId: newId(),
        tokenHash: '0'.repeat(64),
        expiresAt: sql`now() + interval '1 day'`,
      }),
  },
  login_attempts: {
    tenantColumn: 'empresa_id',
    match: t => sql`user_id = ${t.userId}`,
    mutation: sql`failed_count = failed_count + 100`,
    probe: sql`failed_count`,
    insertWith: (tx, empresaId) =>
      tx.insert(loginAttempts).values({ empresaId, userId: newId(), failedCount: 1, windowStartedAt: sql`now()` }),
  },
  // BE-2 a BE-5. Las FK de los insertWith apuntan a filas inexistentes a proposito: RLS rechaza antes.
  suppliers: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.supplier}`,
    mutation: sql`name = 'modificada por A'`,
    probe: sql`name`,
    insertWith: (tx, empresaId) =>
      tx.insert(suppliers).values({ id: newId(), empresaId, name: 'intruso', cuit: '30-00000000-0', cuitDigits: '30000000000' }),
  },
  vehicles: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.vehicle}`,
    mutation: sql`tipo = 'modificada por A'`,
    probe: sql`tipo`,
    insertWith: (tx, empresaId) =>
      tx.insert(vehicles).values({ id: newId(), empresaId, patente: `X${newId().slice(-6)}`, tipo: 'x', bultos: 1, pesoKg: 1, volumenM3: 1, refrigerado: false, zonasHabilitadas: [] }),
  },
  drivers: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.driver}`,
    mutation: sql`nombre = 'modificada por A'`,
    probe: sql`nombre`,
    insertWith: (tx, empresaId) =>
      tx.insert(drivers).values({ id: newId(), empresaId, nombre: 'intruso', licencia: 'x' }),
  },
  motivos: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.motivo}`,
    mutation: sql`descripcion = 'modificada por A'`,
    probe: sql`descripcion`,
    insertWith: (tx, empresaId) =>
      tx.insert(motivos).values({ id: newId(), empresaId, codigo: 'X', tipo: 'rechazo', descripcion: 'intruso' }),
  },
  price_lists: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.priceList}`,
    mutation: sql`name = 'modificada por A'`,
    probe: sql`name`,
    insertWith: (tx, empresaId) =>
      tx.insert(priceLists).values({ id: newId(), empresaId, name: `intrusa ${newId()}`, percentBp: 10000 }),
  },
  products: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.product}`,
    mutation: sql`name = 'modificada por A'`,
    probe: sql`name`,
    insertWith: (tx, empresaId) =>
      tx.insert(products).values({ id: newId(), empresaId, sku: `X-${newId()}`, name: 'intruso', category: 'x', unitOfMeasure: 'x', supplierId: newId(), costCents: 1, priceCents: 1 }),
  },
  clients: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.client}`,
    mutation: sql`client_name = 'modificada por A'`,
    probe: sql`client_name`,
    insertWith: (tx, empresaId) =>
      tx.insert(clients).values({ id: newId(), empresaId, clientName: 'intruso', cuit: '30-00000000-0', priceListId: newId() }),
  },
  stock_balances: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.balance}`,
    mutation: sql`min_stock = min_stock + 1000`,
    probe: sql`min_stock`,
    insertWith: (tx, empresaId) =>
      tx.insert(stockBalances).values({ id: newId(), empresaId, branchId: newId(), productId: newId() }),
  },
  product_lots: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.lot}`,
    mutation: sql`quantity = quantity + 1000`,
    probe: sql`quantity`,
    insertWith: (tx, empresaId) =>
      tx.insert(productLots).values({ id: newId(), empresaId, branchId: newId(), productId: newId(), lotNumber: 'X', isUnlabeled: false }),
  },
  inventory_movements: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.movement}`,
    mutation: sql`notes = 'modificada por A'`,
    probe: sql`notes`,
    insertWith: (tx, empresaId) =>
      tx.insert(inventoryMovements).values({ id: newId(), empresaId, branchId: newId(), productId: newId(), kind: 'adjustment', physicalAfter: 0, sourceType: 'stock-adjustment', userId: newId() }),
    appendOnly: true,
  },
  stock_adjustments: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.adjustment}`,
    mutation: sql`notes = 'modificada por A'`,
    probe: sql`notes`,
    insertWith: (tx, empresaId) =>
      tx.insert(stockAdjustments).values({ id: newId(), empresaId, branchId: newId(), reason: 'other', userId: newId() }),
  },
  stock_adjustment_lines: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.adjustmentLine}`,
    mutation: sql`quantity = quantity + 1`,
    probe: sql`quantity`,
    insertWith: (tx, empresaId) =>
      tx.insert(stockAdjustmentLines).values({ id: newId(), empresaId, adjustmentId: newId(), lineNo: 1, productId: newId(), lotId: newId(), mode: 'increase', quantity: 1, delta: 1, quantityBefore: 0, quantityAfter: 1 }),
  },
  replenishment_requests: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.replenishment}`,
    mutation: sql`notes = 'modificada por A'`,
    probe: sql`notes`,
    insertWith: (tx, empresaId) =>
      tx.insert(replenishmentRequests).values({ id: newId(), empresaId, branchId: newId(), productId: newId(), requestedBy: newId() }),
  },
  orders: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.order}`,
    mutation: sql`notes = 'modificada por A'`,
    probe: sql`notes`,
    insertWith: (tx, empresaId) =>
      tx.insert(orders).values({ id: newId(), empresaId, orderNumber: `PED-${newId()}`, branchId: newId(), clientId: newId(), priceListId: newId(), priceListName: 'x', clientName: 'x', clientCuit: 'x', paymentMethod: 'efectivo', currency: 'ARS', subtotalCents: 0, discountCents: 0, taxCents: 0, totalCents: 0, createdBy: newId() }),
  },
  order_lines: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.orderLine}`,
    mutation: sql`quantity = quantity + 1`,
    probe: sql`quantity`,
    insertWith: (tx, empresaId) =>
      tx.insert(orderLines).values({ id: newId(), empresaId, orderId: newId(), lineNo: 1, productId: newId(), sku: 'x', name: 'x', quantity: 1, unitPriceCents: 1, taxRateBp: 0, grossCents: 1, discountCents: 0, netCents: 1, taxCents: 0, totalCents: 1 }),
  },
  order_history: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.orderHistory}`,
    mutation: sql`description = 'modificada por A'`,
    probe: sql`description`,
    insertWith: (tx, empresaId) =>
      tx.insert(orderHistory).values({ id: newId(), empresaId, orderId: newId(), status: 'pending', description: 'x', userId: newId() }),
  },
  deliveries: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.delivery}`,
    mutation: sql`estimated_window = 'modificada por A'`,
    probe: sql`estimated_window`,
    insertWith: (tx, empresaId) =>
      tx.insert(deliveries).values({ id: newId(), empresaId, orderId: newId(), branchId: newId(), deliveryDate: '2026-01-01', createdBy: newId() }),
  },
  delivery_lines: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.deliveryLine}`,
    mutation: sql`dispatched_quantity = dispatched_quantity + 1`,
    probe: sql`dispatched_quantity`,
    insertWith: (tx, empresaId) =>
      tx.insert(deliveryLines).values({ id: newId(), empresaId, deliveryId: newId(), orderLineId: newId(), dispatchedQuantity: 1 }),
  },
  delivery_history: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.deliveryHistory}`,
    mutation: sql`motivo_text = 'modificada por A'`,
    probe: sql`motivo_text`,
    insertWith: (tx, empresaId) =>
      tx.insert(deliveryHistory).values({ id: newId(), empresaId, deliveryId: newId(), toStatus: 'CREADO', userId: newId() }),
  },
  delivery_notes: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.note}`,
    mutation: sql`note_number = 'modificada por A'`,
    probe: sql`note_number`,
    insertWith: (tx, empresaId) =>
      tx.insert(deliveryNotes).values({ id: newId(), empresaId, noteNumber: `REM-${newId()}`, deliveryId: newId(), orderId: newId(), branchId: newId(), evidenceIds: [], createdBy: newId() }),
  },
  delivery_note_lines: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.noteLine}`,
    mutation: sql`motivo_text = 'modificada por A'`,
    probe: sql`motivo_text`,
    insertWith: (tx, empresaId) =>
      tx.insert(deliveryNoteLines).values({ id: newId(), empresaId, noteId: newId(), orderLineId: newId(), offeredQuantity: 1, deliveredQuantity: 1, rejectedQuantity: 0 }),
  },
  return_receipts: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.receipt}`,
    mutation: sql`notes = 'modificada por A'`,
    probe: sql`notes`,
    insertWith: (tx, empresaId) =>
      tx.insert(returnReceipts).values({ id: newId(), empresaId, noteId: newId(), branchId: newId(), createdBy: newId() }),
  },
  return_receipt_lines: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.receiptLine}`,
    mutation: sql`received_quantity = received_quantity + 1`,
    probe: sql`received_quantity`,
    insertWith: (tx, empresaId) =>
      tx.insert(returnReceiptLines).values({ id: newId(), empresaId, receiptId: newId(), noteLineId: newId(), receivedQuantity: 1, destination: 'stock' }),
  },
  stock_reservations: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.reservation}`,
    mutation: sql`quantity = quantity + 1`,
    probe: sql`quantity`,
    insertWith: (tx, empresaId) =>
      tx.insert(stockReservations).values({ id: newId(), empresaId, orderLineId: newId(), branchId: newId(), quantity: 1 }),
  },
  files: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.file}`,
    mutation: sql`file_name = 'modificada por A'`,
    probe: sql`file_name`,
    insertWith: (tx, empresaId) =>
      tx.insert(files).values({ id: newId(), empresaId, kind: 'evidence', contentType: 'image/png', sizeBytes: 1, fileName: 'x', storageKey: `x/${newId()}`, createdBy: newId() }),
  },
  trips: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.trip}`,
    mutation: sql`trip_number = 'modificada por A'`,
    probe: sql`trip_number`,
    insertWith: (tx, empresaId) =>
      tx.insert(trips).values({ id: newId(), empresaId, tripNumber: `VIA-${newId()}`, branchId: newId(), vehicleId: newId(), driverId: newId(), tripDate: '2026-01-01', createdBy: newId() }),
  },
  trip_stops: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.stop}`,
    mutation: sql`client_name = 'modificada por A'`,
    probe: sql`client_name`,
    insertWith: (tx, empresaId) =>
      tx.insert(tripStops).values({ id: newId(), empresaId, tripId: newId(), stopOrder: 1, clientName: 'x', address: 'x' }),
  },
  trip_stop_deliveries: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.assignment}`,
    mutation: sql`trip_id = trip_id`,
    probe: sql`trip_id`,
    insertWith: (tx, empresaId) =>
      tx.insert(tripStopDeliveries).values({ id: newId(), empresaId, tripId: newId(), stopId: newId(), deliveryId: newId() }),
  },
  trip_overrides: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.override}`,
    mutation: sql`reason = 'modificada por A'`,
    probe: sql`reason`,
    insertWith: (tx, empresaId) =>
      tx.insert(tripOverrides).values({ id: newId(), empresaId, tripId: newId(), userId: newId(), reason: 'x', deltaBultos: 1 }),
  },
  trip_positions: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.position}`,
    mutation: sql`lat = lat + 1`,
    probe: sql`lat`,
    insertWith: (tx, empresaId) =>
      tx.insert(tripPositions).values({ id: newId(), empresaId, tripId: newId(), lat: 0, lng: 0, deviceAt: '2026-01-01T00:00:00Z' }),
  },
  pods: {
    tenantColumn: 'empresa_id',
    match: t => sql`id = ${t.b.pod}`,
    mutation: sql`notes = 'modificada por A'`,
    probe: sql`notes`,
    insertWith: (tx, empresaId) =>
      tx.insert(pods).values({ id: newId(), empresaId, deliveryId: newId(), stopId: newId(), receiverName: 'x', imageFileIds: [], deviceAt: '2026-01-01T00:00:00Z', createdBy: newId() }),
  },
}

const runId = newId()
let db: Database
let raw: pg.Client
let A: Tenant
let B: Tenant

async function createTenant(label: string): Promise<Tenant> {
  const tenant: Tenant = {
    companyId: newId(),
    branchId: newId(),
    roleId: newId(),
    permissionId: newId(),
    userId: newId(),
    userBranchId: newId(),
    refreshTokenId: newId(),
    idempotencyKey: newId(),
    auditId: newId(),
    label,
    b: Object.fromEntries(B_KEYS.map(k => [k, newId()])) as Tenant['b'],
  }
  const passwordHash = await testPasswordHash()
  await db.withTenant(tenant.companyId, async tx => {
    await tx
      .insert(companies)
      .values({ id: tenant.companyId, name: `test ${label} ${runId}`, timezone: 'America/Argentina/Cordoba' })
    await tx.insert(branches).values({
      id: tenant.branchId,
      empresaId: tenant.companyId,
      name: `sucursal ${label}`,
      code: `S-${label}`,
      city: 'Córdoba',
      address: 'Calle 1',
    })
    await tx.insert(roles).values({ id: tenant.roleId, empresaId: tenant.companyId, name: `rol ${label}` })
    await tx
      .insert(rolePermissions)
      .values({ id: tenant.permissionId, empresaId: tenant.companyId, roleId: tenant.roleId, module: 'orders', action: 'ver' })
    await tx.insert(users).values({
      id: tenant.userId,
      empresaId: tenant.companyId,
      email: `isolation-${label}-${tenant.userId}@sdgpd.test`.toLowerCase(),
      fullName: `usuario ${label}`,
      passwordHash,
      roleId: tenant.roleId,
    })
    await tx
      .insert(userBranches)
      .values({ id: tenant.userBranchId, empresaId: tenant.companyId, userId: tenant.userId, branchId: tenant.branchId })
    await tx.insert(refreshTokens).values({
      id: tenant.refreshTokenId,
      empresaId: tenant.companyId,
      userId: tenant.userId,
      familyId: newId(),
      tokenHash: createHash('sha256').update(tenant.refreshTokenId).digest('hex'),
      expiresAt: sql`now() + interval '1 day'`,
    })
    await tx
      .insert(loginAttempts)
      .values({ empresaId: tenant.companyId, userId: tenant.userId, failedCount: 1, windowStartedAt: sql`now()` })
    await tx.insert(idempotencyKeys).values({
      empresaId: tenant.companyId,
      userId: tenant.userId,
      operation: 'POST /probe',
      key: tenant.idempotencyKey,
      payloadHash: `hash ${label}`,
      responseStatus: 201,
      responseBody: {},
      expiresAt: sql`now() + interval '1 hour'`,
    })
    await tx.insert(auditLog).values(auditRow(tenant.companyId, tenant.userId, tenant.auditId))
    await tx.insert(documentCounters).values({ empresaId: tenant.companyId, series: 'PED', lastValue: 5 })
    // BE-2 a BE-5: una fila de cada tabla (respetando las FK compuestas).
    const e = tenant.companyId
    const b = tenant.b
    await tx.insert(suppliers).values({ id: b.supplier, empresaId: e, name: `prov ${label}`, cuit: '30-11111111-1', cuitDigits: '30111111111' })
    await tx.insert(vehicles).values({ id: b.vehicle, empresaId: e, patente: `V${label}${runId.slice(-5)}`, tipo: 'camion', bultos: 1, pesoKg: 1, volumenM3: 1, refrigerado: false, zonasHabilitadas: [] })
    await tx.insert(drivers).values({ id: b.driver, empresaId: e, nombre: `chofer ${label}`, licencia: 'x' })
    await tx.insert(motivos).values({ id: b.motivo, empresaId: e, codigo: 'M', tipo: 'rechazo', descripcion: `motivo ${label}` })
    await tx.insert(priceLists).values({ id: b.priceList, empresaId: e, name: `lista ${label}`, percentBp: 10000 })
    await tx.insert(products).values({ id: b.product, empresaId: e, sku: `P-${label}`, name: `producto ${label}`, category: 'x', unitOfMeasure: 'u', supplierId: b.supplier, costCents: 1, priceCents: 2 })
    await tx.insert(clients).values({ id: b.client, empresaId: e, clientName: `cliente ${label}`, cuit: '30-22222222-2', priceListId: b.priceList })
    await tx.insert(stockBalances).values({ id: b.balance, empresaId: e, branchId: tenant.branchId, productId: b.product })
    await tx.insert(productLots).values({ id: b.lot, empresaId: e, branchId: tenant.branchId, productId: b.product, lotNumber: '', isUnlabeled: true })
    // lotId nulo: el kardex es append-only y deja fijados a su producto y su sucursal; el lote, no.
    await tx.insert(inventoryMovements).values({ id: b.movement, empresaId: e, branchId: tenant.branchId, productId: b.product, kind: 'adjustment', physicalAfter: 0, sourceType: 'stock-adjustment', userId: tenant.userId })
    await tx.insert(stockAdjustments).values({ id: b.adjustment, empresaId: e, branchId: tenant.branchId, reason: 'other', userId: tenant.userId })
    await tx.insert(stockAdjustmentLines).values({ id: b.adjustmentLine, empresaId: e, adjustmentId: b.adjustment, lineNo: 1, productId: b.product, lotId: b.lot, mode: 'increase', quantity: 1, delta: 1, quantityBefore: 0, quantityAfter: 1 })
    await tx.insert(replenishmentRequests).values({ id: b.replenishment, empresaId: e, branchId: tenant.branchId, productId: b.product, requestedBy: tenant.userId })
    await tx.insert(orders).values({ id: b.order, empresaId: e, orderNumber: `PED-${label}-${runId}`, branchId: tenant.branchId, clientId: b.client, priceListId: b.priceList, priceListName: 'x', clientName: 'x', clientCuit: 'x', paymentMethod: 'efectivo', currency: 'ARS', subtotalCents: 1, discountCents: 0, taxCents: 0, totalCents: 1, createdBy: tenant.userId })
    await tx.insert(orderLines).values({ id: b.orderLine, empresaId: e, orderId: b.order, lineNo: 1, productId: b.product, sku: 'x', name: 'x', quantity: 1, unitPriceCents: 1, taxRateBp: 0, grossCents: 1, discountCents: 0, netCents: 1, taxCents: 0, totalCents: 1 })
    await tx.insert(deliveries).values({ id: b.delivery, empresaId: e, orderId: b.order, branchId: tenant.branchId, deliveryDate: '2026-01-01', createdBy: tenant.userId })
    await tx.insert(deliveryLines).values({ id: b.deliveryLine, empresaId: e, deliveryId: b.delivery, orderLineId: b.orderLine, dispatchedQuantity: 1 })
    await tx.insert(deliveryHistory).values({ id: b.deliveryHistory, empresaId: e, deliveryId: b.delivery, toStatus: 'CREADO', userId: tenant.userId })
    await tx.insert(deliveryNotes).values({ id: b.note, empresaId: e, noteNumber: `REM-${label}-${runId}`, deliveryId: b.delivery, orderId: b.order, branchId: tenant.branchId, evidenceIds: [], createdBy: tenant.userId })
    await tx.insert(deliveryNoteLines).values({ id: b.noteLine, empresaId: e, noteId: b.note, orderLineId: b.orderLine, offeredQuantity: 1, deliveredQuantity: 1, rejectedQuantity: 0 })
    await tx.insert(returnReceipts).values({ id: b.receipt, empresaId: e, noteId: b.note, branchId: tenant.branchId, createdBy: tenant.userId })
    await tx.insert(returnReceiptLines).values({ id: b.receiptLine, empresaId: e, receiptId: b.receipt, noteLineId: b.noteLine, receivedQuantity: 1, destination: 'stock' })
    await tx.insert(stockReservations).values({ id: b.reservation, empresaId: e, orderLineId: b.orderLine, branchId: tenant.branchId, quantity: 1 })
    await tx.insert(files).values({ id: b.file, empresaId: e, kind: 'evidence', contentType: 'image/png', sizeBytes: 1, fileName: `f-${label}`, storageKey: `${e}/${b.file}`, createdBy: tenant.userId })
    await tx.insert(trips).values({ id: b.trip, empresaId: e, tripNumber: `VIA-${label}-${runId}`, branchId: tenant.branchId, vehicleId: b.vehicle, driverId: b.driver, tripDate: '2026-01-01', createdBy: tenant.userId })
    await tx.insert(tripStops).values({ id: b.stop, empresaId: e, tripId: b.trip, stopOrder: 1, clientName: `parada ${label}`, address: 'x' })
    await tx.insert(tripStopDeliveries).values({ id: b.assignment, empresaId: e, tripId: b.trip, stopId: b.stop, deliveryId: b.delivery })
    await tx.insert(tripOverrides).values({ id: b.override, empresaId: e, tripId: b.trip, userId: tenant.userId, reason: `motivo ${label}`, deltaBultos: 1 })
    await tx.insert(tripPositions).values({ id: b.position, empresaId: e, tripId: b.trip, lat: 1, lng: 1, deviceAt: '2026-01-01T00:00:00Z' })
    await tx.insert(pods).values({ id: b.pod, empresaId: e, deliveryId: b.delivery, stopId: b.stop, receiverName: 'x', imageFileIds: [], deviceAt: '2026-01-01T00:00:00Z', createdBy: tenant.userId })
    await tx.insert(orderHistory).values({ id: b.orderHistory, empresaId: e, orderId: b.order, status: 'pending', description: 'x', userId: tenant.userId })
  })
  return tenant
}

/**
 * Borra la empresa de prueba. audit_log no se puede borrar (append-only): su fila queda, por diseño.
 * Desde BE-1a esa fila tiene FK al usuario, así que el usuario, su rol y la empresa tampoco se pueden
 * borrar: la verificación exige que quede EXACTAMENTE eso, y que borrar al usuario falle por la FK.
 */
async function removeTenant(t: Tenant | undefined): Promise<void> {
  if (t === undefined) return
  await db.withTenant(t.companyId, async tx => {
    await tx.delete(idempotencyKeys).where(eq(idempotencyKeys.empresaId, t.companyId))
    await tx.delete(documentCounters).where(eq(documentCounters.empresaId, t.companyId))
    await tx.delete(loginAttempts).where(eq(loginAttempts.empresaId, t.companyId))
    await tx.delete(refreshTokens).where(eq(refreshTokens.empresaId, t.companyId))
    await tx.delete(userBranches).where(eq(userBranches.empresaId, t.companyId))
    await tx.delete(rolePermissions).where(eq(rolePermissions.empresaId, t.companyId))
    await tx.delete(pods).where(eq(pods.empresaId, t.companyId))
    await tx.delete(tripPositions).where(eq(tripPositions.empresaId, t.companyId))
    await tx.delete(tripOverrides).where(eq(tripOverrides.empresaId, t.companyId))
    await tx.delete(tripStopDeliveries).where(eq(tripStopDeliveries.empresaId, t.companyId))
    await tx.delete(tripStops).where(eq(tripStops.empresaId, t.companyId))
    await tx.delete(trips).where(eq(trips.empresaId, t.companyId))
    await tx.delete(files).where(eq(files.empresaId, t.companyId))
    await tx.delete(returnReceiptLines).where(eq(returnReceiptLines.empresaId, t.companyId))
    await tx.delete(returnReceipts).where(eq(returnReceipts.empresaId, t.companyId))
    await tx.delete(deliveryNoteLines).where(eq(deliveryNoteLines.empresaId, t.companyId))
    await tx.delete(deliveryNotes).where(eq(deliveryNotes.empresaId, t.companyId))
    await tx.delete(deliveryHistory).where(eq(deliveryHistory.empresaId, t.companyId))
    await tx.delete(deliveryLines).where(eq(deliveryLines.empresaId, t.companyId))
    await tx.delete(deliveries).where(eq(deliveries.empresaId, t.companyId))
    await tx.delete(stockReservations).where(eq(stockReservations.empresaId, t.companyId))
    await tx.delete(orderHistory).where(eq(orderHistory.empresaId, t.companyId))
    await tx.delete(orderLines).where(eq(orderLines.empresaId, t.companyId))
    await tx.delete(orders).where(eq(orders.empresaId, t.companyId))
    await tx.delete(stockAdjustmentLines).where(eq(stockAdjustmentLines.empresaId, t.companyId))
    await tx.delete(stockAdjustments).where(eq(stockAdjustments.empresaId, t.companyId))
    await tx.delete(replenishmentRequests).where(eq(replenishmentRequests.empresaId, t.companyId))
    await tx.delete(stockBalances).where(eq(stockBalances.empresaId, t.companyId))
    await tx.delete(productLots).where(eq(productLots.empresaId, t.companyId))
    await tx.delete(clients).where(eq(clients.empresaId, t.companyId))
    await tx.delete(priceLists).where(eq(priceLists.empresaId, t.companyId))
    await tx.delete(vehicles).where(eq(vehicles.empresaId, t.companyId))
    await tx.delete(drivers).where(eq(drivers.empresaId, t.companyId))
    await tx.delete(motivos).where(eq(motivos.empresaId, t.companyId))
    // inventory_movements es append-only: su fila deja fijados a la sucursal, al producto y al proveedor.
    // Con FORCE RLS nadie ve todas las filas, ni el dueño: la limpieza se verifica dentro del tenant.
    const left = await tx.execute(
      sql`select (select count(*) from ${idempotencyKeys})::int
                + (select count(*) from ${documentCounters})::int + (select count(*) from ${loginAttempts})::int
                + (select count(*) from ${refreshTokens})::int + (select count(*) from ${userBranches})::int
                + (select count(*) from ${rolePermissions})::int as n,
              (select count(*) from ${branches})::int as branches, (select count(*) from ${products})::int as products,
              (select count(*) from ${suppliers})::int as suppliers, (select count(*) from ${inventoryMovements})::int as movements,
              (select count(*) from ${users})::int as users, (select count(*) from ${roles})::int as roles,
              (select count(*) from ${companies})::int as companies`,
    )
    if (JSON.stringify(left.rows[0]) !== JSON.stringify({ n: 0, branches: 1, products: 1, suppliers: 1, movements: 1, users: 1, roles: 1, companies: 1 })) {
      throw new Error(`la limpieza de la empresa de test ${t.label} dejó otra cosa: ${JSON.stringify(left.rows[0])}`)
    }
  })
  const blocked = await db.withTenant(t.companyId, tx => tx.delete(users).where(eq(users.id, t.userId))).catch((e: unknown) => e)
  if (pgCode(blocked) !== '23503') throw new Error(`borrar un usuario auditado tenía que fallar por FK (23503): ${String(blocked)}`)
}

const ident = (name: string) => sql.identifier(name)

beforeAll(async () => {
  db = new Database(testConfig())
  raw = await rawTestClient()
  A = await createTenant('A')
  B = await createTenant('B')
})

afterAll(async () => {
  try {
    await removeTenant(A)
    await removeTenant(B)
  } finally {
    await raw?.end()
    await db?.close()
  }
})

it('toda tabla con RLS del catálogo tiene su caso de aislamiento (y no sobran casos)', async () => {
  const { rows } = await raw.query<{ name: string }>(
    `select c.relname as name from pg_class c
      where c.relnamespace = current_schema()::regnamespace and c.relkind in ('r', 'p') and c.relrowsecurity
      order by 1`,
  )
  expect(rows.map(r => r.name)).toEqual(Object.keys(ISOLATION_CASES).sort())
})

describe.each(Object.entries(ISOLATION_CASES))('%s', (table, c) => {
  const T = ident(table)
  const tenantCol = ident(c.tenantColumn)
  const readAsB = () =>
    db.withTenant(B.companyId, tx => tx.execute(sql`select ${c.probe} as v from ${T} where ${c.match(B)}`))

  it('con el tenant de A ve su fila y ninguna fila de B', async () => {
    const counts = await db.withTenant(A.companyId, async tx => {
      const own = await tx.execute(sql`select count(*)::int as n from ${T} where ${c.match(A)}`)
      const foreign = await tx.execute(sql`select count(*)::int as n from ${T} where ${c.match(B)}`)
      const others = await tx.execute(sql`select count(*)::int as n from ${T} where ${tenantCol} <> ${A.companyId}`)
      return { own: own.rows[0]?.n, foreign: foreign.rows[0]?.n, others: others.rows[0]?.n }
    })
    expect(counts).toEqual({ own: 1, foreign: 0, others: 0 })
  })

  it(c.appendOnly ? 'nadie la modifica: UPDATE falla por permisos' : 'con el tenant de A no modifica filas de B', async () => {
    const before = await readAsB()
    const attempt = db.withTenant(A.companyId, tx => tx.execute(sql`update ${T} set ${c.mutation} where ${c.match(B)}`))
    if (c.appendOnly) expect(pgCode(await attempt.catch((e: unknown) => e))).toBe(INSUFFICIENT_PRIVILEGE)
    else expect((await attempt).rowCount).toBe(0)
    const after = await readAsB()
    expect(after.rows).toHaveLength(1)
    expect(after.rows).toEqual(before.rows)
  })

  it(c.appendOnly ? 'nadie la borra: DELETE falla por permisos' : 'con el tenant de A no borra filas de B', async () => {
    const attempt = db.withTenant(A.companyId, tx => tx.execute(sql`delete from ${T} where ${c.match(B)}`))
    if (c.appendOnly) expect(pgCode(await attempt.catch((e: unknown) => e))).toBe(INSUFFICIENT_PRIVILEGE)
    else expect((await attempt).rowCount).toBe(0)
    expect((await readAsB()).rows).toHaveLength(1)
  })

  it('con el tenant de A no inserta una fila con el empresa_id de B', async () => {
    const error = await db.withTenant(A.companyId, tx => c.insertWith(tx, B.companyId)).catch((e: unknown) => e)
    expect(pgCode(error)).toBe(INSUFFICIENT_PRIVILEGE)
  })

  it('con el tenant de A no pasa una fila propia a B', async () => {
    const error = await db
      .withTenant(A.companyId, tx =>
        tx.execute(sql`update ${T} set ${tenantCol} = ${B.companyId} where ${c.match(A)}`),
      )
      .catch((e: unknown) => e)
    expect(pgCode(error)).toBe(INSUFFICIENT_PRIVILEGE)
  })

  it('sin tenant ve cero filas (aunque las de A y B existen)', async () => {
    const { rows } = await raw.query<{ n: number }>(`select count(*)::int as n from ${raw.escapeIdentifier(table)}`)
    expect(rows[0]?.n).toBe(0)
  })
})

describe('withTenant', () => {
  it('el tenant es local a la transacción: al cerrarla, la misma conexión deja de ver filas', async () => {
    await raw.query('begin')
    await raw.query(`select set_config('app.empresa_id', $1, true)`, [A.companyId])
    const inside = await raw.query<{ n: number }>('select count(*)::int as n from companies')
    await raw.query('commit')
    const after = await raw.query<{ n: number; setting: string | null }>(
      `select count(*)::int as n, current_setting('app.empresa_id', true) as setting from companies`,
    )
    expect(inside.rows[0]?.n).toBe(1)
    expect(after.rows[0]).toEqual({ n: 0, setting: '' })
  })

  it('si fn falla, la transacción se revierte entera', async () => {
    const branchId = newId()
    const failure = new Error('falla a propósito')
    await expect(
      db.withTenant(A.companyId, async tx => {
        await ISOLATION_CASES.branches?.insertWith(tx, A.companyId)
        await tx
          .insert(branches)
          .values({ id: branchId, empresaId: A.companyId, name: 'x', code: `R-${runId}`, city: 'x', address: 'x' })
        throw failure
      }),
    ).rejects.toBe(failure)
    const after = await db.withTenant(A.companyId, tx =>
      tx.execute(sql`select count(*)::int as n from ${branches} where ${branches.empresaId} = ${A.companyId}`),
    )
    expect(after.rows[0]?.n).toBe(1)
  })

  it('rechaza un empresaId que no es UUID antes de tocar la base', async () => {
    await expect(db.withTenant('empresa-1', () => Promise.resolve())).rejects.toThrow()
  })

  it('read() corre en una transacción READ ONLY: Postgres rechaza cualquier escritura', async () => {
    const error = await db
      .withTenant(A.companyId, tx => tx.execute(sql`update ${branches} set name = name`), 'read only')
      .catch((e: unknown) => e)
    expect(pgCode(error)).toBe('25006')
  })
})

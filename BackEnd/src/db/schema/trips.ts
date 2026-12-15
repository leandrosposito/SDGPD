import { FILE_CONTENT_TYPES, FILE_KINDS, FILE_STATUSES, STOP_STATUSES, TRIP_STATUSES } from '@sdgpd/contracts'
import { sql } from 'drizzle-orm'
import { boolean, check, date, doublePrecision, foreignKey, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { branches } from './branches.ts'
import { companies } from './companies.ts'
import { deliveries } from './deliveries.ts'
import { users } from './identity.ts'
import { drivers, vehicles } from './masters.ts'

/**
 * Viajes, paradas, asignación, posición, POD y archivos (BE-7). Alcance EMPRESA con `branch_id` en el viaje
 * (la sucursal de la que sale). RLS forzado en la migración 0021. Una entrega pertenece a lo sumo a una
 * parada (`trip_stop_deliveries` única por entrega): sacarla de un viaje borra la fila.
 */

const list = (values: readonly string[]): string => values.map(v => `'${v}'`).join(', ')

/** Archivos subidos (ADR-BE-011 §Storage). Los bytes viven en el storage (`storage_key`), nunca en Postgres. */
export const files = pgTable(
  'files',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    kind: text('kind', { enum: FILE_KINDS }).notNull(),
    contentType: text('content_type', { enum: FILE_CONTENT_TYPES }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    fileName: text('file_name').notNull(),
    storageKey: text('storage_key').notNull(),
    status: text('status', { enum: FILE_STATUSES }).notNull().default('pending'),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true, mode: 'string' }),
    version: integer('version').notNull().default(1),
  },
  t => [
    unique('files_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'files_created_by_fk', columns: [t.empresaId, t.createdBy], foreignColumns: [users.empresaId, users.id] }),
    check('files_kind_ck', sql.raw(`"kind" in (${list(FILE_KINDS)})`)),
    check('files_content_type_ck', sql.raw(`"content_type" in (${list(FILE_CONTENT_TYPES)})`)),
    check('files_status_ck', sql.raw(`"status" in (${list(FILE_STATUSES)})`)),
    check('files_size_ck', sql`${t.sizeBytes} > 0`),
    index('files_created_by_idx').on(t.empresaId, t.createdBy),
  ],
)

export const trips = pgTable(
  'trips',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    tripNumber: text('trip_number').notNull(),
    branchId: uuid('branch_id').notNull(),
    vehicleId: uuid('vehicle_id').notNull(),
    driverId: uuid('driver_id').notNull(),
    tripDate: date('trip_date', { mode: 'string' }).notNull(),
    status: text('status', { enum: TRIP_STATUSES }).notNull().default('Planificado'),
    overloaded: boolean('overloaded').notNull().default(false),
    createdBy: uuid('created_by').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('trips_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('trips_number_uk').on(t.empresaId, t.tripNumber),
    foreignKey({ name: 'trips_branch_fk', columns: [t.empresaId, t.branchId], foreignColumns: [branches.empresaId, branches.id] }),
    foreignKey({ name: 'trips_vehicle_fk', columns: [t.empresaId, t.vehicleId], foreignColumns: [vehicles.empresaId, vehicles.id] }),
    foreignKey({ name: 'trips_driver_fk', columns: [t.empresaId, t.driverId], foreignColumns: [drivers.empresaId, drivers.id] }),
    foreignKey({ name: 'trips_created_by_fk', columns: [t.empresaId, t.createdBy], foreignColumns: [users.empresaId, users.id] }),
    check('trips_status_ck', sql.raw(`"status" in (${list(TRIP_STATUSES)})`)),
    index('trips_branch_date_idx').on(t.empresaId, t.branchId, t.tripDate),
    index('trips_vehicle_idx').on(t.empresaId, t.vehicleId),
    index('trips_driver_idx').on(t.empresaId, t.driverId),
    index('trips_created_by_idx').on(t.empresaId, t.createdBy),
  ],
)

export const tripStops = pgTable(
  'trip_stops',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    tripId: uuid('trip_id').notNull(),
    stopOrder: integer('stop_order').notNull(),
    clientName: text('client_name').notNull(),
    address: text('address').notNull(),
    status: text('status', { enum: STOP_STATUSES }).notNull().default('Pendiente'),
    version: integer('version').notNull().default(1),
  },
  t => [
    unique('trip_stops_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'trip_stops_trip_fk', columns: [t.empresaId, t.tripId], foreignColumns: [trips.empresaId, trips.id] }),
    check('trip_stops_status_ck', sql.raw(`"status" in (${list(STOP_STATUSES)})`)),
    check('trip_stops_order_ck', sql`${t.stopOrder} > 0`),
    index('trip_stops_trip_idx').on(t.empresaId, t.tripId, t.stopOrder),
  ],
)

export const tripStopDeliveries = pgTable(
  'trip_stop_deliveries',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    tripId: uuid('trip_id').notNull(),
    stopId: uuid('stop_id').notNull(),
    deliveryId: uuid('delivery_id').notNull(),
  },
  t => [
    unique('trip_stop_deliveries_empresa_id_id_uk').on(t.empresaId, t.id),
    // Una entrega pertenece a lo sumo a una parada.
    unique('trip_stop_deliveries_delivery_uk').on(t.empresaId, t.deliveryId),
    foreignKey({ name: 'trip_stop_deliveries_stop_fk', columns: [t.empresaId, t.stopId], foreignColumns: [tripStops.empresaId, tripStops.id] }),
    foreignKey({ name: 'trip_stop_deliveries_trip_fk', columns: [t.empresaId, t.tripId], foreignColumns: [trips.empresaId, trips.id] }),
    foreignKey({ name: 'trip_stop_deliveries_delivery_fk', columns: [t.empresaId, t.deliveryId], foreignColumns: [deliveries.empresaId, deliveries.id] }),
    index('trip_stop_deliveries_stop_idx').on(t.empresaId, t.stopId),
    index('trip_stop_deliveries_trip_idx').on(t.empresaId, t.tripId),
  ],
)

/** Registro de cada vez que se asignó por encima de la capacidad (A2 de ADR-011): quién, cuándo, por qué y por cuánto. */
export const tripOverrides = pgTable(
  'trip_overrides',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    tripId: uuid('trip_id').notNull(),
    userId: uuid('user_id').notNull(),
    at: timestamp('at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    reason: text('reason').notNull(),
    deltaBultos: integer('delta_bultos').notNull(),
  },
  t => [
    unique('trip_overrides_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'trip_overrides_trip_fk', columns: [t.empresaId, t.tripId], foreignColumns: [trips.empresaId, trips.id] }),
    foreignKey({ name: 'trip_overrides_user_fk', columns: [t.empresaId, t.userId], foreignColumns: [users.empresaId, users.id] }),
    index('trip_overrides_trip_idx').on(t.empresaId, t.tripId, t.at),
    index('trip_overrides_user_idx').on(t.empresaId, t.userId),
  ],
)

/** Posiciones reportadas por el chofer (append-only por convención): la última y el recorrido se leen de acá. */
export const tripPositions = pgTable(
  'trip_positions',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    tripId: uuid('trip_id').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    accuracy: doublePrecision('accuracy'),
    deviceAt: timestamp('device_at', { withTimezone: true, mode: 'string' }).notNull(),
    serverAt: timestamp('server_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('trip_positions_empresa_id_id_uk').on(t.empresaId, t.id),
    foreignKey({ name: 'trip_positions_trip_fk', columns: [t.empresaId, t.tripId], foreignColumns: [trips.empresaId, trips.id] }),
    check('trip_positions_coords_ck', sql`${t.lat} between -90 and 90 and ${t.lng} between -180 and 180`),
    index('trip_positions_trip_idx').on(t.empresaId, t.tripId, t.deviceAt, t.id),
  ],
)

/** POD (prueba de entrega, ADR-010 §7). Uno por entrega; `signature_file_id` e `image_file_ids` apuntan a `files`. */
export const pods = pgTable(
  'pods',
  {
    id: uuid('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    deliveryId: uuid('delivery_id').notNull(),
    stopId: uuid('stop_id').notNull(),
    receiverName: text('receiver_name').notNull(),
    receiverDocument: text('receiver_document').notNull().default(''),
    signatureFileId: uuid('signature_file_id'),
    imageFileIds: uuid('image_file_ids').array().notNull(),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    accuracy: doublePrecision('accuracy'),
    notes: text('notes').notNull().default(''),
    deviceAt: timestamp('device_at', { withTimezone: true, mode: 'string' }).notNull(),
    serverAt: timestamp('server_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    createdBy: uuid('created_by').notNull(),
  },
  t => [
    unique('pods_empresa_id_id_uk').on(t.empresaId, t.id),
    unique('pods_delivery_uk').on(t.empresaId, t.deliveryId),
    foreignKey({ name: 'pods_delivery_fk', columns: [t.empresaId, t.deliveryId], foreignColumns: [deliveries.empresaId, deliveries.id] }),
    foreignKey({ name: 'pods_stop_fk', columns: [t.empresaId, t.stopId], foreignColumns: [tripStops.empresaId, tripStops.id] }),
    foreignKey({ name: 'pods_signature_fk', columns: [t.empresaId, t.signatureFileId], foreignColumns: [files.empresaId, files.id] }),
    foreignKey({ name: 'pods_created_by_fk', columns: [t.empresaId, t.createdBy], foreignColumns: [users.empresaId, users.id] }),
    index('pods_stop_idx').on(t.empresaId, t.stopId),
    index('pods_signature_idx').on(t.empresaId, t.signatureFileId),
    index('pods_created_by_idx').on(t.empresaId, t.createdBy),
  ],
)

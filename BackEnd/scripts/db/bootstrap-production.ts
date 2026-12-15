import type pg from 'pg'
import { v7 } from 'uuid'
import { DEFAULT_ROLES } from '../../src/auth/default-roles.ts'
import { hashPassword } from '../../src/auth/passwords.ts'
import { DEFAULT_PRICE_LISTS } from '../../src/catalog/default-price-lists.ts'
import { DEFAULT_MOTIVOS } from '../../src/masters/default-motivos.ts'
import { connectAs, pgErrorText, ROLES, SCHEMAS, writeEnvValues } from './lib.ts'
import { readProductionBootstrapConfig } from './bootstrap-production-config.ts'

const REQUIRED_TABLES = ['schema_migrations', 'companies', 'branches', 'roles', 'role_permissions', 'users', 'user_branches', 'motivos', 'price_lists']
const BOOTSTRAP_LOCK = 'sdgpd:initial-production-bootstrap'

async function verifyEmptyProduction(client: pg.Client): Promise<void> {
  const identity = await client.query<{ user: string; bypass: boolean; superuser: boolean }>(
    `select current_user as "user", rolbypassrls as bypass, rolsuper as superuser
       from pg_roles where rolname = current_user`,
  )
  const role = identity.rows[0]
  if (role?.user !== ROLES.migrator.name || role.bypass || role.superuser) {
    throw new Error('La conexión de bootstrap no es el rol migrador esperado.')
  }

  const tables = await client.query<{ tableName: string; exists: boolean }>(
    `select table_name as "tableName", to_regclass(format('sdgpd.%I', table_name)) is not null as exists
       from unnest($1::text[]) as required(table_name)`,
    [REQUIRED_TABLES],
  )
  const missing = tables.rows.filter(row => !row.exists).map(row => row.tableName)
  if (missing.length > 0) throw new Error(`Faltan tablas en sdgpd; aplica las migraciones antes del bootstrap: ${missing.join(', ')}`)

  const counts = await client.query<{ companies: number; users: number; branches: number }>(
    `select (select count(*)::int from sdgpd.companies) as companies,
            (select count(*)::int from sdgpd.users) as users,
            (select count(*)::int from sdgpd.branches) as branches`,
  )
  const row = counts.rows[0]
  if (row === undefined || row.companies !== 0 || row.users !== 0 || row.branches !== 0) {
    throw new Error('sdgpd ya contiene empresas, usuarios o sucursales; bootstrap abortado sin cambios.')
  }
}

async function createInitialCompany(client: pg.Client, config: ReturnType<typeof readProductionBootstrapConfig>): Promise<void> {
  const empresaId = v7()
  const branchId = v7()
  const userId = v7()
  const adminRoleId = v7()
  const passwordHash = await hashPassword(config.adminPassword)

  await client.query('begin')
  try {
    await client.query("select set_config('app.empresa_id', $1, true)", [empresaId])
    await client.query('insert into companies (id, name, timezone) values ($1, $2, $3)', [
      empresaId,
      config.companyName,
      config.companyTimezone,
    ])
    await client.query(
      `insert into branches (id, empresa_id, name, code, city, address, status)
       values ($1, $2, $3, $4, $5, $6, 'active')`,
      [branchId, empresaId, config.branchName, config.branchCode, config.branchCity, config.branchAddress],
    )

    for (const role of DEFAULT_ROLES) {
      const roleId = role.name === 'Admin' ? adminRoleId : v7()
      await client.query('insert into roles (id, empresa_id, name) values ($1, $2, $3)', [roleId, empresaId, role.name])
      for (const permission of role.permissions) {
        await client.query(
          `insert into role_permissions (id, empresa_id, role_id, module, action)
           values ($1, $2, $3, $4, $5)`,
          [v7(), empresaId, roleId, permission.module, permission.action],
        )
      }
    }

    await client.query(
      `insert into users (id, empresa_id, email, full_name, password_hash, role_id)
       values ($1, $2, $3, $4, $5, $6)`,
      [userId, empresaId, config.adminEmail, config.adminFullName, passwordHash, adminRoleId],
    )
    await client.query(
      'insert into user_branches (id, empresa_id, user_id, branch_id) values ($1, $2, $3, $4)',
      [v7(), empresaId, userId, branchId],
    )

    for (const motivo of DEFAULT_MOTIVOS) {
      await client.query(
        `insert into motivos
           (id, empresa_id, codigo, tipo, descripcion, requiere_evidencia, dispara_logistica_inversa)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          v7(),
          empresaId,
          motivo.codigo,
          motivo.tipo,
          motivo.descripcion,
          motivo.requiereEvidencia,
          motivo.disparaLogisticaInversa,
        ],
      )
    }
    for (const priceList of DEFAULT_PRICE_LISTS) {
      await client.query('insert into price_lists (id, empresa_id, name, percent_bp) values ($1, $2, $3, $4)', [
        v7(),
        empresaId,
        priceList.name,
        priceList.percentBp,
      ])
    }
    await client.query('commit')
  } catch (error) {
    await client.query('rollback').catch(() => undefined)
    throw error
  }
}

async function main(): Promise<void> {
  if (!process.argv.includes('--confirm-production')) {
    throw new Error('Para crear la empresa inicial, vuelve a ejecutar con --confirm-production.')
  }

  const config = readProductionBootstrapConfig(process.env)
  const migrator = await connectAs('migrator')
  let migratorTransactionOpen = false
  let app: pg.Client | undefined

  try {
    await migrator.query('begin')
    migratorTransactionOpen = true
    await migrator.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [BOOTSTRAP_LOCK])
    await verifyEmptyProduction(migrator)

    app = await connectAs('app')
    const appIdentity = await app.query<{ user: string; schema: string | null; bypass: boolean; superuser: boolean }>(
      `select current_user as "user", current_schema() as schema, rolbypassrls as bypass, rolsuper as superuser
         from pg_roles where rolname = current_user`,
    )
    const role = appIdentity.rows[0]
    if (role?.user !== ROLES.app.name || role.schema !== SCHEMAS.dev || role.bypass || role.superuser) {
      throw new Error('La conexión de escritura no es sdgpd_app sobre el schema sdgpd.')
    }

    await createInitialCompany(app, config)
    await migrator.query('commit')
    migratorTransactionOpen = false

    try {
      writeEnvValues({ INITIAL_ADMIN_PASSWORD: '' })
    } catch (error) {
      throw new Error(`Bootstrap completado, pero no se pudo borrar INITIAL_ADMIN_PASSWORD de BackEnd/.env: ${pgErrorText(error)}`, {
        cause: error,
      })
    }
    console.log('Bootstrap inicial completado. Empresa, sucursal y administrador creados; contraseña eliminada de BackEnd/.env.')
  } catch (error) {
    if (migratorTransactionOpen) await migrator.query('rollback').catch(() => undefined)
    throw error
  } finally {
    await app?.end()
    await migrator.end()
  }
}

main().catch((error: unknown) => {
  console.error(`bootstrap-production falló: ${pgErrorText(error)}`)
  process.exitCode = 1
})

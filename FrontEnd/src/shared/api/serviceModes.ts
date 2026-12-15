// ============================================================
// serviceModes — que services van por HTTP contra el backend (BE-1b).
//
// CONNECTABLE_SERVICES es la lista permitida. VITE_HTTP_SERVICES puede
// limitarla explicitamente; en desarrollo, si no se define, todo sigue
// en mock. En produccion, si no se define, se habilita toda la lista.
// Ejemplo de desarrollo: VITE_HTTP_SERVICES=auth,session,users,roles,branches.
//
// Solo se pueden declarar los services que el backend ya sirve
// (CONNECTABLE_SERVICES). Un nombre desconocido es un error de
// configuracion, no se ignora en silencio: la app no arranca con el
// mensaje. Reglas de coherencia:
// - 'auth' y 'session' van juntos (el login devuelve la sesion y la
//   sesion necesita el token del login);
// - 'users', 'roles', 'branches', desde BE-2 'suppliers', 'vehicles', 'drivers'
//   y 'motivos', y desde BE-3 'products', 'clients' y 'price-lists', y desde BE-4/BE-5
//   'stock', 'replenishment' y 'orders' exigen 'auth' (necesitan el token);
// - 'stock' exige 'products', 'replenishment' exige 'stock' y 'orders' exige
//   'products', 'clients', 'price-lists' y 'stock'; 'deliveries' (BE-6) exige 'orders' y 'motivos'.
// Este archivo no lee import.meta.env: asi lo puede ejercitar `node`
// (scripts/smoke/be-1b.smoke.mjs).
// ============================================================

export const CONNECTABLE_SERVICES = [
  'auth',
  'session',
  'users',
  'roles',
  'branches',
  'suppliers',
  'vehicles',
  'drivers',
  'motivos',
  // BE-3: maestros de producto, cliente y listas de precios.
  'products',
  'clients',
  'price-lists',
  // BE-4: saldos, lotes, kardex, ajustes y sugerencias de compra ('stock') y solicitudes de
  // reposicion ('replenishment'). BE-5: pedidos ('orders').
  'stock',
  'replenishment',
  'orders',
  // BE-6: entregas, remitos y devoluciones. Viajes y paradas siguen en mock hasta BE-7.
  'deliveries',
  // INNOV Company: CRM, Oportunidades, Presupuestos, Contratos, Proyectos, Tareas, Documentos, Finanzas.
  'innov',
] as const
export type ServiceName = (typeof CONNECTABLE_SERVICES)[number]

export class ServiceModesError extends Error {
  constructor(message: string) {
    super(`VITE_HTTP_SERVICES: ${message}`)
    this.name = 'ServiceModesError'
  }
}

function isServiceName(value: string): value is ServiceName {
  return CONNECTABLE_SERVICES.some(s => s === value)
}

export function parseHttpServices(
  raw: string | undefined,
  mode = 'development'
): ReadonlySet<ServiceName> {
  const configured = raw?.trim()
  const source = configured || (mode === 'production' ? CONNECTABLE_SERVICES.join(',') : '')
  const names = source
    .split(',')
    .map(s => s.trim())
    .filter(s => s !== '')
  const services = new Set<ServiceName>()
  for (const name of names) {
    if (!isServiceName(name)) {
      throw new ServiceModesError(
        `"${name}" no es un service conectado al backend (validos: ${CONNECTABLE_SERVICES.join(', ')})`
      )
    }
    services.add(name)
  }
  if (services.has('auth') !== services.has('session')) {
    throw new ServiceModesError('"auth" y "session" se declaran juntos')
  }
  for (const name of [
    'users',
    'roles',
    'branches',
    'suppliers',
    'vehicles',
    'drivers',
    'motivos',
    'products',
    'clients',
    'price-lists',
    'stock',
    'replenishment',
    'orders',
    'deliveries',
    'innov',
  ] as const) {
    if (services.has(name) && !services.has('auth')) {
      throw new ServiceModesError(`"${name}" necesita "auth" (va con el token de la sesion)`)
    }
  }
  // Los ids del backend son UUID y los del mock no lo son: un service que referencia a otro por id
  // solo funciona si el otro tambien va por http (PLAN_CONEXION_BE-4.md, A1).
  const needs: ReadonlyArray<readonly [ServiceName, readonly ServiceName[]]> = [
    ['stock', ['products']],
    ['replenishment', ['stock']],
    ['orders', ['products', 'clients', 'price-lists', 'stock']],
    ['deliveries', ['orders', 'motivos']],
  ]
  for (const [name, deps] of needs) {
    if (!services.has(name)) continue
    for (const dep of deps) {
      if (!services.has(dep)) {
        throw new ServiceModesError(`"${name}" necesita "${dep}" (sus ids son del backend)`)
      }
    }
  }
  return services
}

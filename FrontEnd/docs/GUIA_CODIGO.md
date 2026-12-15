# Guía del código del frontend — SDGPD

**Para quién es:** para alguien que quiere entender el frontend entero sin haber estado en cada tanda. Explica dónde vive cada pieza, qué hace y quién la usa.

**Cómo se armó:** se leyó el código real (listados de exports con número de línea, cabeceras de cada archivo, consumidores con `grep`). Los números de línea (`archivo:123`) son los de la fecha de abajo; si el archivo cambió, buscá el nombre. Si algo de acá no coincide con lo que ves en disco, confiá en el disco y corregí esta guía.

**Verificado contra el código el 2026-11-25** (rama `avance-be3`, ya con el arrastre de BE-3: productos, clientes y listas de precios).

**Esta guía no reemplaza a** `ARQUITECTURA.md` (el árbol de carpetas y las reglas de estructura), `DECISIONES_TECNICAS.md` y `adr/` (el porqué de cada decisión), `ESTADO.md` (dónde está el proyecto hoy) ni `PENDIENTES.md` (la deuda viva). Las cita cuando hace falta.

---

## Índice

1. [El mapa en 2 minutos](#1-el-mapa-en-2-minutos)
2. [Cómo arranca la app](#2-cómo-arranca-la-app)
3. [Cómo viaja una pantalla de punta a punta (Proveedores)](#3-cómo-viaja-una-pantalla-de-punta-a-punta-proveedores)
4. [Modo mock vs modo http (`serviceModes`)](#4-modo-mock-vs-modo-http-servicemodes)
5. [`shared/` — lo que usan todos los módulos](#5-shared--lo-que-usan-todos-los-módulos)
   - 5.1 [`shared/api/`](#51-sharedapi)
   - 5.2 [`shared/auth/`](#52-sharedauth)
   - 5.3 [`shared/hooks/`](#53-sharedhooks)
   - 5.4 [`shared/state/`](#54-sharedstate)
   - 5.5 [`shared/components/ui/`](#55-sharedcomponentsui)
   - 5.6 [`shared/layouts/`](#56-sharedlayouts)
   - 5.7 [`shared/routes/`](#57-sharedroutes)
   - 5.8 [`shared/types/`](#58-sharedtypes)
   - 5.9 [`shared/utils/`](#59-sharedutils)
6. [Los 10 módulos](#6-los-10-módulos)
   - [suppliers](#suppliers--proveedores) · [clients](#clients--clientes) · [orders](#orders--pedidos) · [inventory](#inventory--inventario) · [compras](#compras--órdenes-de-compra) · [logistics](#logistics--logística) · [cash](#cash--caja) · [dashboard](#dashboard--tablero) · [analytics](#analytics--analítica) · [settings](#settings--configuración)
7. [`services/mock/` — los 3 services que no migraron](#7-servicesmock--los-3-services-que-no-migraron)
8. [`data/mock/` — los datos de mentira](#8-datamock--los-datos-de-mentira)
9. [`styles/`](#9-styles)
10. [`scripts/` — los smoke scripts y las verificaciones](#10-scripts--los-smoke-scripts-y-las-verificaciones)
11. [Recetas: dónde toco si quiero...](#11-recetas-dónde-toco-si-quiero)
12. [Vocabulario del proyecto](#12-vocabulario-del-proyecto)

---

## 1. El mapa en 2 minutos

El frontend es una app React 19 + Vite + TypeScript. Tiene **10 módulos de negocio** (uno por dominio), una carpeta `shared/` con todo lo que se comparte y una capa de datos que hoy **funciona sobre datos de mentira (mock)**, salvo los pocos "services" que ya hablan con el backend real.

```
FrontEnd/
├── index.html            el <div id="root"> donde se monta React
├── vite.config.ts        alias @/, proxy /api -> backend, code-splitting de vendors
├── package.json          scripts: dev, typecheck, build, lint, preview (NO hay "test")
├── scripts/              smoke/ (23) y verificacion/ (10): scripts de node, ver sección 10
├── docs/                 ARQUITECTURA, ESTADO, PENDIENTES, DECISIONES_TECNICAS, adr/, historial/
└── src/
    ├── main.tsx, App.tsx          arranque
    ├── modules/                   10 módulos de negocio (pantallas + su capa api/)
    ├── shared/                    api, auth, components/ui, hooks, layouts, routes, state, types, utils
    ├── services/mock/             3 services que todavía no migraron a su módulo
    ├── data/mock/                 18 archivos con los datasets de mentira
    └── styles/                    4 CSS globales (variables, reset, typography, global)
```

**La idea central:** una pantalla nunca lee datos "a mano". Siempre pasa por esta cadena:

```
Página  ->  hook (usePagedQuery / useCachedQuery)  ->  service  ->  httpClient  ->  mock  ó  backend real
```

- La **página** decide qué filtros pide y cómo se ve.
- El **hook** se ocupa de cache, páginas, loading y errores.
- El **service** es el único que sabe de dónde salen los datos y los traduce a tipos del dominio.
- El **httpClient** es el único que hace `fetch` (o simula uno): timeout, reintentos, cancelación, token.
- El **mock** es una función que le pasa cada service para cuando no hay backend.

**Dependencias permitidas:** `modules/` puede importar de `shared/`, nunca al revés (por eso existe `resettableStores.ts`, ver 5.4). Un módulo puede llamar a la función de **service** de otro módulo, pero no importar un **componente** interno de otro módulo.

---

## 2. Cómo arranca la app

| Paso | Archivo | Qué pasa |
|---|---|---|
| 1 | `index.html` | Trae el `<div id="root">` y carga `src/main.tsx`. |
| 2 | `src/main.tsx:1` | Importa los 4 CSS globales **en orden** (variables, reset, typography, global; el orden importa) y monta `<App/>` dentro de `<StrictMode>`. Si no hay `#root`, tira un error explícito. |
| 3 | `src/App.tsx:10` | `App` renderiza `<AppRoutes/>` y un único `<Toaster/>` de `sonner` (el canal obligatorio de avisos: nunca `alert()`). |
| 4 | `src/shared/routes/AppRoutes.tsx:63` | `BrowserRouter` → `ErrorBoundary` global → `QueryClientProvider` (TanStack Query) → `<Routes>`. `/login` queda afuera; todo lo demás cuelga de `<RequireSession><AppShell/></RequireSession>`. |
| 5 | `src/shared/layouts/AppShell.tsx:18` | Dibuja `Sidebar` + `Header` y, en el medio, un `ErrorBoundary` por ruta con un `Suspense` que envuelve el `<Outlet/>` donde se renderiza el módulo. Al montarse llama a `loadSession()`. |
| 6 | La página del módulo | Cada módulo se carga con `React.lazy` (un chunk por módulo, ADR-012). |

**Rutas** (todas declaradas en `AppRoutes.tsx`, es el único lugar): `/` Dashboard · `/pedidos` · `/inventario` · `/clientes` · `/proveedores` · `/compras` · `/logistica` (entregas) · `/logistica/viajes` · `/logistica/vehiculos` · `/logistica/choferes` · `/caja` · `/analitica` · `/settings` · `/login`. Cualquier otra ruta redirige a `/`.

---

## 3. Cómo viaja una pantalla de punta a punta (Proveedores)

Proveedores es el módulo "plantilla": el más simple y el primero que se migró al patrón. Seguimos el listado desde que abrís `/proveedores` hasta el tipo de dato.

### 3.1 La página arma la consulta
`src/modules/suppliers/SuppliersPage.tsx:48` (`SuppliersPage`)

1. Lee la sesión: `useSessionStore(s => s.session)` y saca `empresaId = session?.company.id`.
2. `useUrlListState` (`:60`) guarda página, orden, búsqueda (`q`) y categoría **en la URL**. Si pegás la URL con filtros, reproducís el listado exacto.
3. La búsqueda se escribe en un `useState` y se manda a la URL **con debounce** de 300 ms (`useDebouncedValue`), para no pedir datos por cada tecla.
4. Arma `filters` con `useMemo` (`empresaId`, `search`, `category`). Tiene que ser memoizado: el hook compara por referencia.
5. Llama al hook:
   ```ts
   usePagedQuery(fetchSuppliersPage, filters, { enabled: Boolean(empresaId), page, onPageChange, sort, onSortChange })
   ```
   y recibe `items`, `page`, `totalItems`, `isLoading`, `isFetching`, `error`, `setPage`, `setSort`, `refetch`.
6. Dibuja: `LoadingState` mientras carga → `ErrorState` con "Reintentar" si falla → `SuppliersTable` + `Pagination` dentro de un `ErrorBoundary` y un `FetchingOverlay` (que atenúa la tabla en vez de vaciarla cuando cambiás de página).

### 3.2 El hook pide la página
`src/shared/hooks/usePagedQuery.ts:143`

Por dentro usa `useQuery` de TanStack Query. Arma una **query key** con `pagedQueryKey` (`shared/api/queryKeys.ts:35`): `['paged', fetchPage.name, empresaId, filters, sort, page, pageSize]`. Por eso `fetchSuppliersPage` tiene que ser una función con nombre estable: su `.name` identifica el listado en el cache. Si la key ya está en cache y fresca (30 s), no pide nada. Si no, llama a `fetchPage({ page, pageSize, filters, sort }, signal)`.

### 3.3 El service decide mock o http
`src/modules/suppliers/api/suppliers.service.ts:199` (`fetchSuppliersPage`)

```
isHttpService('suppliers') ?
   SÍ -> fetchSuppliersWirePage (:92): GET /api/suppliers?search&category&page&pageSize&sortField...
         y valida la respuesta con supplierPageSchema (de @sdgpd/contracts)
   NO -> httpClient.request({ path: '/suppliers', mock: () => resolveMockSuppliersPage(query) })
```

- **Camino http:** el wire es el de `@sdgpd/contracts` (camelCase, sin `empresaId`: el tenant sale del token). `supplierFromWire` (`:66`) lo pasa al dominio `Supplier`. El saldo, las órdenes pendientes y los productos llegan con BE-8/BE-9, así que hoy van en cero/vacío.
- **Camino mock:** el "servidor" es `suppliersDTOStore` (`:52`), un arreglo en memoria **en forma DTO** (`razon_social`, `cuenta.saldo_actual`...), sembrado desde `data/mock/suppliers.data.ts` con `supplierToDTO`. `resolveMockSuppliersPage` (`:175`) filtra, ordena (con desempate por id) y corta la página. Devuelve `{ data, meta: { total, page, page_size } }`.
- En ambos casos, el service devuelve un `PageResult<Supplier>` (`{ items, total, page, pageSize }`). Los DTO **nunca** salen del service.

### 3.4 El httpClient hace el trabajo sucio
`src/shared/api/httpClient.ts:86` (instancia) y `httpClientCore.ts:233` (`createHttpClient`, la lógica)

- Modo mock: espera `VITE_MOCK_LATENCY_MS` (300 ms por defecto), a veces falla a propósito (`VITE_MOCK_FAILURE_RATE`) y ejecuta el `mock()` del service.
- Modo http: arma la URL contra `VITE_API_BASE_URL` (por defecto `/api`), pone `Authorization: Bearer`, `Idempotency-Key` si la hay, y hace `fetch`. Si el backend contesta error, lee el cuerpo `{code, message, details}` y lo guarda en `ApiError`.
- En los dos modos: **timeout** de 15 s, **2 reintentos** con espera creciente (300/600 ms) solo para errores de red/5xx (las mutaciones solo si llevan `Idempotency-Key`), **cancelación real** con `AbortSignal`, y ante un **401** hace UN refresh del token y UN reintento.

### 3.5 Los tipos
- **Dominio** (lo que usa la UI): `Supplier` en `src/shared/types/supplier.types.ts`.
- **DTO de mock** (forma "de backend" inventada): `SupplierDTO` en `modules/suppliers/api/dto.ts`, y `mapper.ts` traduce (`supplierFromDTO`, `supplierToDTO`, `supplierFormInputToDTO`).
- **Wire real:** `Supplier` / `supplierSchema` / `supplierPageSchema` de `@sdgpd/contracts` (`packages/contracts/src/suppliers.ts`).

### 3.6 Y al guardar un proveedor
`SupplierFormModal` llama a `onSave` → `handleSaveSupplier` en la página → `createSupplier`/`updateSupplier` (`suppliers.service.ts:301` y `:353`). Después la página hace `refetch()` (vuelve a pedir la página vigente en vez de parchear la lista a mano) e invalida a mano la key `['cached','suppliers-list',empresaId]` para que los selectores de proveedores de otros módulos se actualicen. En modo http, `updateSupplier` manda la `version` que leyó el formulario: si alguien lo cambió antes, el backend contesta 409 `version-conflict`.

---

## 4. Modo mock vs modo http (`serviceModes`)

**Regla simple:** en desarrollo y demo, por defecto **todo es mock**. En el build `production`, si no se define `VITE_HTTP_SERVICES`, se conectan por HTTP todos los services de `CONNECTABLE_SERVICES`; un valor explícito limita la lista. Así la publicación real no cae silenciosamente en datos mock.

Archivo: `src/shared/api/serviceModes.ts`.

| Pieza | Línea | Qué hace |
|---|---|---|
| `CONNECTABLE_SERVICES` | `:24` | La lista permitida de services que el backend declara disponibles: autenticación, usuarios/roles/sucursales, maestros, stock, reposición, pedidos, entregas e `innov`. |
| `ServiceName` | `:39` | Tipo derivado de esa lista. |
| `parseHttpServices(raw, mode)` | `:52` | Convierte la lista en un `Set`; en `production`, sin lista o vacía, usa todos los `CONNECTABLE_SERVICES`. **Falla fuerte** si hay un nombre desconocido, si `auth` y `session` no van juntos o si falta `auth` para servicios protegidos. |

Dónde se usa:

- `httpClient.ts:60` — `httpServices` (el `Set` ya parseado) y `isHttpService(service)` (`:64`): devuelve `true` si `VITE_API_MODE=http` (escape global) o si el service está en el `Set`.
- `httpClientCore.ts` — cada request declara su `service`; si está en el `Set` va por `fetch`, si no ejecuta su `mock:`.
- Cada service conectado pregunta `isHttpService('suppliers')` (o `vehicles`, `drivers`, `motivos`, `users`, `roles`, `branches`) y elige un camino; el otro camino queda intacto. `useSessionStore` pregunta por `auth` (`AUTH_IS_HTTP`, `useSessionStore.ts:37`).

**Ejemplo de `.env.local` para probar explícitamente los services disponibles:**

```
VITE_HTTP_SERVICES=auth,session,users,roles,branches,suppliers,vehicles,drivers,motivos,products,clients,price-lists,stock,replenishment,orders,deliveries,innov
```

En desarrollo, esa lista activa login y los services HTTP; sin ella se usa el mock y no aparece el login. En producción, el login y todos los services disponibles se activan automáticamente. Las pantallas que todavía no tienen un service HTTP siguen en mock.

Otras variables de entorno que lee `httpClient.ts`: `VITE_API_BASE_URL`, `VITE_MOCK_LATENCY_MS`, `VITE_MOCK_FAILURE_RATE`, `VITE_API_DEBUG=true` (loguea cada request en consola), y `VITE_DEV_PROXY_TARGET` (la lee `vite.config.ts`, a dónde proxia `/api` en desarrollo; por defecto `http://localhost:3000`).

**Qué hay que hacer para conectar un service nuevo** (el patrón de BE-2, repetido en BE-3): ver sección 11.

---

## 5. `shared/` — lo que usan todos los módulos

### 5.1 `shared/api/`

La infraestructura de datos. Archivos de infraestructura y servicios "transversales" (los que consume más de un módulo).

#### Infraestructura

| Archivo:línea | Qué es | Quién la usa |
|---|---|---|
| `httpClient.ts:86` `httpClient` | La instancia única del cliente. `:60` `httpServices`, `:64` `isHttpService`. | Todos los services. |
| `httpClientCore.ts:233` `createHttpClient(settings)` | La lógica completa (mock/http, timeout, reintentos, cancelación, refresh del token). No lee `import.meta.env`, para poder correrla con `node`. | `httpClient.ts`; los smoke scripts `be-0b`, `be-1b`, `be-1c`. |
| `httpClientCore.ts:44` `HttpRequestConfig<T>` | Lo que declara cada request: `method`, `path`, `params`, `body`, `service`, `idempotencyKey`, `signal`, `mock`, `auth`, `retries`... | Todos los services. |
| `httpClientCore.ts:119` `IDEMPOTENCY_KEY_HEADER`, `:113` `REQUESTED_WITH_HEADER`, `:89` `REFRESH_LOCK_NAME` | Constantes de headers y del lock del refresh entre pestañas (BE-1c). | El core. |
| `serviceModes.ts` | Qué va por http (ver sección 4). | `httpClient.ts`. |
| `ApiError.ts:34` `ApiError` | Error tipado: `status`, `code` (`NETWORK_ERROR`, `TIMEOUT`, `CLIENT_ERROR`, `SERVER_ERROR`, `CANCELLED`, `UNKNOWN`), y desde BE-0b `serverCode`/`details` del cuerpo de error del backend. `:54` `isRetryableApiError`. | El core y los services/modales que muestran el motivo. |
| `types.ts:22` `TenantContext`, `:28` `RequestOptions` | Tipos base de los requests. | El core. |
| `queryClient.ts:50` `queryClient` | El `QueryClient` global: `staleTime` 30 s, `gcTime` 5 min, sin refetch al volver a la pestaña, sin retry propio (reintenta el httpClient). Se registra como "reseteable": al cambiar de sucursal invalida todo. | `AppRoutes` (provider), `useSessionStore` (lo limpia al cerrar sesión). |
| `queryKeys.ts:35` `pagedQueryKey`, `:74` `cachedQueryKey` | Arman las keys de cache. **Siempre incluyen `empresaId`**: es la barrera de aislamiento entre empresas. | `usePagedQuery`, `useCachedQuery`. |

#### Servicios transversales

| Carpeta | Contenido | Estado |
|---|---|---|
| `auth/auth.service.ts` | `login` (`:44`), `fetchCurrentSession` (`:61`), `logout` (`:73`), `sessionUserFromContract` (`:29`, pasa la sesión del contrato al `SessionUser` del frontend). Solo existen por http (el mock lanza `AUTH_ONLY`). | **http** (BE-1b). Lo usa `useSessionStore`. |
| `products/` | `dto.ts`, `mapper.ts`, `products.service.ts`, `products.types.ts`, `productUpdate.ts`. Catálogo + stock por sucursal. Transversal: lo consumen `inventory`, `orders` y `compras`. `fetchProducts` (`:219`), `searchProducts` (`:244`, la búsqueda acotada de los selectores, ADR-016), `createProduct` (`:275`), `updateProduct` (`:332`), `deleteProduct` (`:405`, baja lógica; por http es `POST /products/{id}/deactivate`), `getStockForBranch` (`:438`), `getStockedProductsPage` (`:612`), `exportStockedProducts` (`:688`), `getLowStockPage` (`:769`), `exportLowStock` (`:821`). `mergeProductUpdate` (`productUpdate.ts:23`) conserva los lotes al editar. **Con `products` por http solo se conecta el maestro** (BE-3): el stock y los lotes llegan con BE-4, así que las pantallas de stock muestran cada producto con stock 0. En el dominio `cost` y `price` son `Money` y hay una `taxRateBp` (alícuota). | **http** (BE-3, solo el maestro) o mock. |
| `price-lists/price-lists.service.ts` | `fetchPriceLists` (`:23`): las listas de precios de la empresa (hoy 3: Minorista 100 %, Mayorista 90 %, Distribuidor 80 %, en basis points). Solo lectura, sin paginar (son pocas). La usan el formulario de clientes y el alta de pedidos. | **http** (BE-3) o mock (`data/mock/priceLists.data.ts`). |
| `vehicles/vehicles.service.ts` | ABM de flota: `getVehiclesPage` (`:94`), `createVehicle` (`:162`), `updateVehicle` (`:203`), `toggleVehicleActivo` (`:250`), `fetchActiveVehicles` (`:290`), `getVehicleById` (`:321`). Patente única normalizada. | **http** (BE-2) o mock. |
| `drivers/drivers.service.ts` | Igual para choferes: `getDriversPage` (`:81`), `createDriver` (`:140`), `updateDriver` (`:177`), `toggleDriverActivo` (`:220`), `fetchActiveDrivers` (`:259`). | **http** (BE-2) o mock. |
| `motivos/motivos.service.ts` | `getMotivoCatalog` (`:24`): catálogo de motivos (rechazo, reprogramación, no-entrega). Solo lectura. | **http** (BE-2) o mock. Lo usan los modales de logística. |
| `alerts/` | `alerts.service.ts` (`getAlertsSummary` `:41` para el contador, `getAlertsPage` `:61` por **cursor**, `markAlertAsRead` `:86`) y `alertsCursor.ts` (la paginación por cursor pura). | mock. Lo usa `AlertsBell`. |
| `exports/` | La exportación a Excel/CSV con "jobs" simulados: `exportJobs.ts` (`createExportJob` `:90`, `getExportJobStatus` `:144`), `buildExportFile.ts:21` (arma el archivo real con `xlsx`, la única pieza que toca Blob/URL), `exportTypes.ts` (`ExportColumn`, `ExportFormat`). | mock. Lo usa `useExportJob`. |
| `uploads/uploads.service.ts` | Simula la subida directa a storage con URL prefirmada (`signUpload` `:42`, `confirmUpload` `:59`, límites en `EVIDENCE_LIMITS` `:20`: 5 archivos, 10 MB, imagen o PDF). **No** pasa por `httpClient`. | mock. Lo usa `useEvidenceUpload`. |

> El patrón `dto.ts` + `mapper.ts` + `<x>.service.ts` está explicado en `ARQUITECTURA.md` y la receta paso a paso en `GUIA_MIGRACION_MODULO.md`.

### 5.2 `shared/auth/`

Todo lo de login y permisos (BE-1b). Con auth en mock, casi nada de esto hace algo.

| Archivo:línea | Qué hace | Quién lo usa |
|---|---|---|
| `LoginPage.tsx:38` `LoginPage` + `login.schema.ts` (`loginFormSchema` `:10`) | Pantalla de login con `react-hook-form` + `zod`. Llama a `useSessionStore.login`; si sale bien, vuelve a la ruta pedida (`location.state.from`). | La ruta `/login`. |
| `RequireSession.tsx:24` `RequireSession` | Guard de rutas. Con auth en mock no hace nada. Con auth http: intenta restaurar la sesión (refresh por cookie), muestra "Cargando sesión", manda a `/login` si no hay sesión. | `AppRoutes` (envuelve a `AppShell`). |
| `tokenStore.ts` | El access token **solo en memoria** (nunca en storage): `getAccessToken` `:19`, `setAccessToken` `:23`, `onSessionExpired` `:27` (suscripción), `notifySessionExpired` `:32`. | `httpClient.ts`, `useSessionStore`. |
| `permissions.ts:9` `hasPermission` + `usePermission.ts:16` `usePermission(module, action)` | La UI pregunta por un permiso (ej. `usePermission('inventory','crear')`). **Solo oculta botones**: la autorización real la hace el backend con un 403. | `InventoryPage` y `TabUsersRoles` (hoy los únicos 2 consumidores). |

### 5.3 `shared/hooks/`

8 hooks. Los tres que importan: `usePagedQuery`, `useCachedQuery`, `useUrlListState`.

| Hook | Archivo:línea | Qué hace | Quién lo usa |
|---|---|---|---|
| `usePagedQuery` | `usePagedQuery.ts:143` | Listado paginado server-side sobre TanStack Query. Devuelve `items`, `aggregates`, `page`, `totalItems`, `isLoading` (primera carga), `isFetching` (cualquier pedido en vuelo), `error`, `setPage/setPageSize/setSort`, `refetch`. Mantiene los items viejos mientras pide la página nueva. Page y sort pueden ser **controlados** (viven en la URL) o internos. No dispara hasta que existe `empresaId`. Opciones `live`/`intervalMs` para polling. `DEFAULT_PAGE_SIZE = 25` (`:74`), `LIVE_REFETCH_INTERVAL_MS = 30_000` (`:115`). | 15 archivos: `OrdersPage`, `SuppliersPage`, `ComprasPage`, `CashPage`, `ClientsPage` + sus 2 tablas, las 5 tabs de inventario con listado, `TabPendingReceipt`, `TabUsersRoles`, `TabSubscription`. |
| `useLiveQuery` | `useLiveQuery.ts:24` | `usePagedQuery` con `live: true` (polling de la misma página). Existe para que el call-site diga su intención. | `LogisticsPage` (cada 30 s) y `TripDetailPanel` (posición del viaje, 12 s). |
| `useCachedQuery` | `useCachedQuery.ts:80` | Para lo que **no** se pagina: catálogos completos, un dato por id, agregados. `staleTime` obligatorio, elegido de `CACHE_STALE_TIME` (`:50`): `CATALOG` 5 min, `OPERATIONAL` 30 s, `DERIVED` 2 min. El `queryName` se elige a propósito: dos consumidores que piden el mismo dato usan el mismo nombre y comparten cache (ej. `'products'`). | `InventoryPage`, `ComprasPage`, `CreateOrderModal`, `OrderDetailPanel`, `SupplierDetailPanel`, `AlertsBell`, `AuditLogWidget`, `TabUsersRoles`, `useDashboard`, `useDashboardAggregates` y los modales/paneles de logística. |
| `useUrlListState` | `useUrlListState.ts:108` | Pagina, orden, búsqueda y filtros propios **en los search params de la URL**. Helpers puros: `parsePageParam`, `serializePageParam`, `parseSortParam`, `serializeSortParam`. Con `prefix` para que dos listados convivan en la misma URL (las tabs de Inventario). | 20 archivos: todos los listados. |
| `useDebouncedValue` | `useDebouncedValue.ts:19` | Devuelve el valor recién cuando pasó el tiempo sin cambios (búsquedas). | `SuppliersPage`, `OrdersPage`, `ComprasPage`, `ClientsPage`, `TabLowStock`, `TabProductHistory`, `TabStockCurrent`. |
| `useDashboard` | `useDashboard.ts:28` | Datos del tablero viejo (KPIs, ventas, top productos, pedidos recientes) con `useCachedQuery` (`DERIVED`). | `DashboardPage`. |
| `useExportJob` | `useExportJob.ts:57` | Orquesta una exportación: crea el job, lo consulta hasta que está listo, arma el archivo (`buildExportFile`), dispara la descarga y avisa con `sonner`. | `ExportButton` (único consumidor). |
| `useEvidenceUpload` | `useEvidenceUpload.ts:52` | Lista de archivos de evidencia con estado por archivo (`EvidenceFileStatus`), valida límites antes de subir y permite reintentar solo el que falló. | `PodModal`, `RegistrarEntregaModal`. |

### 5.4 `shared/state/`

**Solo 2 archivos y un solo store de Zustand** (más uno por módulo, ver abajo). Zustand es para estado de UI/sesión; el estado de servidor va en TanStack Query.

| Pieza | Archivo:línea | Qué hace |
|---|---|---|
| `useSessionStore` | `useSessionStore.ts:103` | La sesión: `session` (empresa, usuario, rol, permisos, sucursales), `activeBranchId` (la sucursal elegida, recordada en `localStorage`), `status` (`idle`/`loading`/`authenticated`/`unauthenticated`/`error`). Acciones: `loadSession` (idempotente; con auth http intenta un refresh por cookie y después pide `/auth/session`), `login`, `logout`, `refreshSession`, `setActiveBranch` (devuelve `{success, reason}` y resetea los stores de módulo). Al cerrar sesión o expirar el refresh: `queryClient.clear()` + `resetAllStores()`. `AUTH_IS_HTTP` en `:37`. |
| `resettableStores` | `resettableStores.ts:29` `registerResettableStore`, `:33` `resetAllStores` | Un registro: cada store de módulo se anota al crearse y `useSessionStore` solo conoce esta función (así `shared/` no importa de `modules/`). `queryClient.ts` también se registra (invalida todo al cambiar de sucursal). |
| ~~`useReplenishmentStore`~~ | borrado en BE-4 (2026-11-25) | Las solicitudes de reposición son ahora `shared/api/replenishment/replenishment.service.ts` (mock en memoria o `/replenishment-requests` por http). `TabLowStock` lee `openReplenishmentRequestId` de la fila. |

Los componentes leen la sesión así: `useSessionStore(s => s.session?.company.id)`. **Ojo:** un selector nunca debe crear objetos o arreglos nuevos (`?? []`, `.map`...): el lint avisa.

### 5.5 `shared/components/ui/`

15 componentes atómicos, cada uno con su `.css` al lado. Más 2 archivos auxiliares (`dateRangePresets.ts`, `paginationDefaults.ts`).

| Componente | Línea | Para qué sirve |
|---|---|---|
| `Badge` | `Badge.tsx:15` | Pastilla de estado con variantes de color. Lo usan las tablas de casi todos los módulos. |
| `Table` | `Table.tsx:23` | Tabla genérica (columnas + filas). 23 archivos. |
| `Pagination` | `Pagination.tsx:23` | Control de paginación server-side (anterior/siguiente, salto a página, tamaño de página). `PAGE_SIZE_OPTIONS` en `paginationDefaults.ts:8`. |
| `Modal` | `Modal.tsx:36` | Overlay genérico. 18 archivos (casi todos los formularios). |
| `SidePanel` | `SidePanel.tsx:36` | Panel de detalle que se desliza desde la derecha (pedido, proveedor, viaje, OC, lotes). |
| `Tabs` | `Tabs.tsx:20` | Navegación por pestañas (`InventoryPage`, `ComprasPage`, detalle de proveedor). |
| `StatCard` / `StatCardSkeleton` | `StatCard.tsx:40` / `:74` | Tarjeta de KPI. La usa `KpiGrid` del dashboard. |
| `LoadingState` | `LoadingState.tsx:18` | "Cargando..." de una sección entera. |
| `SkeletonLoader` / `SkeletonTable` | `SkeletonLoader.tsx:15` / `:37` | Placeholders animados que imitan la forma del contenido. |
| `ErrorState` | `ErrorState.tsx:19` | Error de una operación async que ya resolvió, con botón "Reintentar". |
| `ErrorBoundary` | `ErrorBoundary.tsx:47` | Atrapa errores de **render** (clase, React no tiene hook equivalente) y loguea con `logError`. Hay uno global, uno por ruta (en `AppShell`) y uno por listado. |
| `FetchingOverlay` | `FetchingOverlay.tsx:20` | Atenúa el contenido y muestra un indicador mientras `isFetching`, en vez de vaciarlo. |
| `DateRangeFilter` | `DateRangeFilter.tsx:30` | Selector de rango de fechas con presets. Sus presets y la lectura/escritura en la URL viven en `dateRangePresets.ts` (`computeDateRangeForPreset` `:42`, `readDateRangeFromUrl` `:107`, `dateRangeToUrlParams` `:121`). Lo usan Compras, Logística, Cuentas Corrientes, Morosos y Pendientes de recepción. |
| `ExportButton` | `ExportButton.tsx:50` | Botón "Exportar" (Excel/CSV). Recibe `columns` y `fetchRows` (que llama a la función `export…` del service). 16 archivos. |
| `EvidenceUploader` | `EvidenceUploader.tsx:38` | UI de la lista de archivos de evidencia con reintento por archivo. |

### 5.6 `shared/layouts/`

5 componentes del "marco" de la app.

| Componente | Línea | Qué hace |
|---|---|---|
| `AppShell` | `AppShell.tsx:18` | Estructura raíz: Sidebar + Header + contenido (ver sección 2). |
| `Sidebar` | `Sidebar.tsx:247` | Menú lateral colapsable. `NAV_ITEMS` (`:224`) lista Dashboard, Pedidos, Inventario, Clientes, Proveedores, Compras, Entregas, Viajes, Vehículos, Choferes, Caja y Analítica. **Configuración no está en el menú**: se llega desde el bloque de usuario del `Header` (`Header.tsx:212`, link a `/settings`). |
| `Header` | `Header.tsx:102` | Barra superior: selector de sucursal (`BranchSelector`), campana de alertas, tema claro/oscuro (guardado en `localStorage`), el bloque de usuario y rol (de la sesión) que lleva a `/settings` y, con auth http, el botón de logout. |
| `BranchSelector` | `BranchSelector.tsx:21` | Empresa activa (solo lectura) y sucursal activa (elegible). Llama a `setActiveBranch` y muestra el toast según `reason`. |
| `AlertsBell` | `AlertsBell.tsx:52` | La campanita: contador con `useCachedQuery` (`getAlertsSummary`) y el detalle por cursor (`getAlertsPage`). |

### 5.7 `shared/routes/`

Un solo archivo: `AppRoutes.tsx:63` (`AppRoutes`). Ver sección 2. Los 13 `React.lazy` están entre `:23` y `:61`. Para sumar una ruta: importás la página con el mismo patrón `lazy(...)` y agregás el `<Route>` dentro del `<Route element={<RequireSession>…}>`.

### 5.8 `shared/types/`

23 archivos `*.types.ts`: **los tipos de dominio**, lo que consume la UI (distintos de los DTO de mock y del wire de `contracts`).

| Archivo | Qué define |
|---|---|
| `ids.types.ts` | Los **IDs tipados** (`OrderId`, `BranchId`, `ClientId`, `DeliveryId`, `TripId`, `VehicleId`, `DriverId`...): un `string` con una marca para que el compilador no deje mezclar un `OrderId` con un `BranchId`. Cada tipo trae `as<Tipo>Id` (valida y lanza) e `is<Tipo>Id` (booleano). **El único `as` permitido para ids está acá adentro**; el lint prohíbe `as XxxId` en cualquier otro lado. Acepta UUID o el prefijo legado del mock. |
| `pagination.types.ts` | `PageQuery`, `PageResult` (con `aggregates` opcional), `PageSort`, `ExportResult` y `MAX_EXPORT_ROWS = 10_000`. Es el contrato interno de todos los listados. |
| `session.types.ts` | `SessionUser`, `Branch`, empresa. |
| `supplier.types.ts`, `client.types.ts`, `order.types.ts`, `inventory.types.ts`, `purchaseOrder.types.ts`, `cash.types.ts`, `analytics.types.ts`, `dashboard.types.ts`, `settings.types.ts`, `alert.types.ts` | El dominio de cada módulo. Desde BE-3, `InventoryItem.cost/price` y `ClientAccount.creditLimit` son `Money`, `InventoryItem.taxRateBp` es la alícuota, `ClientAccount.priceListId` apunta a una lista de precios y `ClientAccount.status` es un código (`'al-dia' | 'con-deuda'`). |
| `priceList.types.ts` | `PriceList` (BE-3): `{ id, name, percentBp, version? }`. |
| `logistics.types.ts`, `deliveryStatus.types.ts`, `deliveryNote.types.ts`, `trip.types.ts`, `tripStatus.types.ts`, `vehicle.types.ts`, `driver.types.ts`, `pod.types.ts`, `motivo.types.ts` | El dominio logístico. `deliveryStatus.types.ts` y `tripStatus.types.ts` traen la **máquina de estados** (qué transiciones están permitidas). |

### 5.9 `shared/utils/`

15 archivos de funciones puras (varias se separaron a propósito para poder probarlas con `node` en los smoke scripts).

| Archivo | Funciones principales | Quién las usa |
|---|---|---|
| `money.ts` | **Dinero en centavos** (ADR-008): `Money` (`:29`, `{ centavos, moneda }`), `money()` (`:46`, redondeo simétrico), `sumMoney`, `multiplyMoney`, `moneyFromNumber` (`:83`), `formatMoney` (`:90`), `parseMoneyInput` (`:103`) y, desde BE-3, el puente con el wire de `@sdgpd/contracts` (`{ amount, currency }`): `moneyFromWire` (`:125`), `moneyToWire` (`:132`) y `moneyToNumber` (`:140`, para los importes que todavía son `number`). | El dashboard, y desde BE-3 el costo/precio de los productos y el límite de crédito de los clientes (dominio, mappers, tablas y formularios). El resto de los importes (pedidos, OC, caja, saldos de cuenta) sigue en `number` y se migra al conectar cada módulo (PENDIENTES #21). |
| `creditLimit.ts` | `isOverCreditLimit(saldo, limite)` (`:14`): compara el saldo de la cuenta (`number`, en pesos) con el límite de crédito (`Money`) pasando el saldo a centavos, sin comparar floats. | `ClientAccountsTable`, `ClientOverdueTable`, `CreateOrderModal`, `OrderDetailPanel`. |
| `format.ts` | `formatCurrency` (`:4`, pesos es-AR), `formatDate` (`:9`). | Casi toda la UI de dinero. |
| `date.ts` | `toLocalDateString` (`:17`), `todayLocalDateString` (`:24`), `isWithinDateRange` (`:33`). Fechas **locales**, nunca UTC. | Listados con rango de fechas, `CreateOrderModal`. |
| `idempotency.ts` | `withIdempotency` (`:26`): guarda el resultado de una acción por clave; reintentar con la misma clave devuelve el resultado original. | Los services de logística y vehículos/choferes. |
| `logError.ts` | `logError` (`:9`): único punto de registro de errores del front (hoy `console.error`; el gancho para Sentry). | `ErrorBoundary`. |
| `lotExpiration.ts` | `isExpired`, `isExpiringSoon`. | `ProductLotsPanel`. |
| `orderEligibility.ts` | `isClientSelectableForOrder` (`:32`), `getCreateOrderBlockReason` (`:48`), `describeCreateOrderReason` (`:61`): un cliente dado de baja no se puede elegir (ADR-015). | `CreateOrderModal`, `createOrder`. |
| `orderFulfillment.ts` | `derivePendingQuantity`, `deriveOrderFulfillmentStatus`: lo pendiente de un pedido **se deriva siempre**, nunca se guarda. | `OrderDetailPanel`, modales de logística. |
| `orderLogistics.ts` | `deriveOrderLogisticStatus`, `deriveOrderFinancialStatus`: estado logístico/financiero del pedido derivado de sus entregas. | `OrderDetailPanel`. |
| `orderNumber.ts` | `formatOrderNumber` (`PED-000001`), `maxOrderNumberSuffix`, `extractOrderNumberSuffix`. | `orders.service`. |
| `patente.ts` | `normalizePatente`. | `vehicles.service`. |
| `resolveOrderClient.ts` | `resolveOrderClient`: resuelve `Order.clientId` al cliente real. | `orders`. |
| `stopVisitEligibility.ts` | `getStopNoVisitadaBlockReason` (`:45`) y los mensajes: el mismo predicado lo usa el service y la UI. | `trips.stops`, `TripDetailPanel`, `NoEntregaModal`. |
| `tripCapacity.ts` | `computeCapacidadUsada`, `excedeCapacidad`. | `trips.*`, `CreateTripModal`. |

---

## 6. Los 10 módulos

Todos siguen la misma forma: `<Nombre>Page.tsx` + `<Nombre>Page.css` en la raíz y una carpeta `components/` con lo exclusivo del módulo. Los que tienen datos tienen `api/` (o `services/` en logística). No hay `index.ts` barrel: todo se importa por ruta completa con el alias `@/`.

Convención en las tablas: **"Usa"** es el service/hook del que depende; **"Alcance"** dice si los datos son de la empresa o de la sucursal activa.

---

### suppliers — Proveedores

Ruta `/proveedores`. **Alcance: empresa** (sin `branchId`). **Conectado a http en BE-2** (`suppliers`). Es la **plantilla** del patrón: ver sección 3.

| Archivo | Qué hace |
|---|---|
| `SuppliersPage.tsx:48` | Orquesta listado, filtros en URL, panel de detalle y modal de alta/edición. "Nueva Orden de Compra" navega a `/compras` (con `?proveedor=<id>` si hay uno elegido): no abre un modal propio porque un módulo no importa componentes de otro. |
| `api/suppliers.service.ts` | `fetchSuppliersPage` `:199`, `exportSuppliers` `:246`, `fetchSuppliers` `:267` (todo sin paginar, para selectores de otros módulos), `createSupplier` `:301`, `updateSupplier` `:353`. Dos caminos (http/mock) por función. CUIT único en el mock. |
| `api/dto.ts`, `api/mapper.ts` | Forma de "backend" del mock (snake_case) y su traductor (`supplierFromDTO` `:33`, `supplierToDTO` `:59`, `supplierFormInputToDTO` `:89`). Solo valen para el mock. |
| `components/SuppliersTable.tsx:19` | Tabla con encabezados clickeables que delegan en `onSortChange`. |
| `components/SuppliersFilters.tsx:10` | Buscador + categoría. |
| `components/SupplierDetailPanel.tsx:74` | `SidePanel` con datos, productos y la pestaña "Historial y Deuda" (consulta las OC del proveedor a `purchaseOrders.service`). Botones Editar y Nueva OC. |
| `components/SupplierFormModal.tsx:16` | Alta/edición. |
| `components/DocumentDropzone.tsx:4` | Zona de arrastre de documentos (decorativa). |

---

### clients — Clientes

Ruta `/clientes`. **Alcance: empresa**. Mock (a conectar en BE-3). Tiene **3 pestañas** que comparten un único store de clientes: Directorio, Cuentas Corrientes, Clientes Morosos.

| Archivo | Qué hace |
|---|---|
| `ClientsPage.tsx:79` | Pestaña activa, búsqueda (debounce), zona/vendedor/estado y el alta/edición, todo en la URL (`tab`, `q`, `zone`, `seller`, `status`). Zona/vendedor/estado solo aplican al Directorio. |
| `api/clients.service.ts` | Solo **re-exporta** la API pública (los importadores no cambian). |
| `api/clients.store.ts:22-35` | **El store único** (`listClients`, `findClient`, `addClient`, `replaceClient`). Está en forma de **dominio** (no DTO) a propósito: la lógica de morosos lo lee directo y su cache se invalida **por igualdad de referencia** contra este arreglo. Nunca se exporta el arreglo. |
| `api/clients.directory.ts` | Directorio: `getClientsPage` `:202`, `exportClients` `:253`, `searchClients` `:316` (la búsqueda acotada del selector de cliente, ADR-016), `getClientById` `:361`, `createClient` `:395`, `updateClient` `:436`. **Con `clients` por http solo se conecta el maestro** (BE-3): el saldo, la deuda y el estado de cuenta llegan con BE-9, así que valen cero y el estado es `al-dia`; Cuentas Corrientes y Morosos siguen leyendo el store mock. El contrato no tiene filtro por vendedor: el Directorio no lo aplica por http. |
| `api/clients.accounts.ts` | Cuentas corrientes: `getClientAccountsPage` `:73`, `exportClientAccounts` `:108`. |
| `api/clients.overdue.ts` | Morosos (imputación FIFO de pagos contra facturas, tramos de aging, cache por referencia): `getOverdueClientsPage` `:354`, `exportOverdueClients` `:414`. **Lógica intocable, copiada literal** de una versión anterior. |
| `api/clients.filters.ts:1` | `matchesSearch` (nombre/CUIT), compartido entre pestañas. |
| `api/clients.types.ts` | Tipos de filtros/orden de cada pestaña. |
| `api/dto.ts`, `api/mapper.ts` | DTO del Directorio (`ClientAccountDTO` `:24`, `ClientsPageDTO` `:62`) y traductores (`clientFromDTO` `:40`, `clientToDTO` `:77`, `clientFormInputToDTO` `:112`). |
| `agingLabels.ts` | Etiquetas/colores de los tramos de mora. |
| `clientStatusLabels.ts` | `CLIENT_ACCOUNT_STATUS_LABEL`, `CLIENT_ACCOUNT_STATUS_ORDER`, `isClientAccountStatus`: `ClientAccount.status` es un **código** (`al-dia` / `con-deuda`) y el texto lo arma esta tabla (decisión A16). Lo usan `ClientFilters`, `ClientAccountsTable` y `ClientsPage`. |
| `components/ClientDirectoryTable.tsx`, `ClientAccountsTable.tsx:46`, `ClientOverdueTable.tsx:55` | Las 3 tablas; cada una se autoconsulta con `usePagedQuery`. |
| `components/ClientFilters.tsx`, `ClientActionBar.tsx` | Filtros superiores y barra de acciones (Nuevo cliente + Exportar). |
| `components/create-client/CreateClientModal.tsx:29` | Alta/edición con **4 pestañas**: `ClientGeneralTab` (incluye una búsqueda AFIP simulada), `ClientCommercialTab` (la lista de precios sale de `fetchPriceLists` y se guarda por **id**), `ClientLogisticsTab`, `ClientSettingsTab`. El límite de crédito se escribe en pesos y se guarda como `Money`. |

---

### orders — Pedidos

Ruta `/pedidos`. **Alcance: empresa** (el `Order` no tiene sucursal; `activeBranchId` solo se usa para ver stock al armar el pedido). Mock (a conectar en BE-5).

| Archivo | Qué hace |
|---|---|
| `OrdersPage.tsx:72` | Listado con KPIs, filtros (estado rápido, búsqueda, vendedor, forma de pago), panel de detalle y modal de alta. |
| `api/orders.service.ts` | `getOrdersPage` `:157`, `exportOrders` `:202`, `createOrder` `:282` (valida cliente activo y SKUs reales; devuelve un resultado con `reason`), `advanceOrderStatus` `:393`, `cancelOrder` `:445` (rechaza entregado/facturado/cancelado y pedidos con entregas activas), `getOrdersSnapshotForAggregation` `:498` (para el dashboard), `getOrderById` `:518`, `applyDeliveryToOrderLines` `:546` (llamada "servidor a servidor" desde logística). |
| `api/orders.types.ts` | Filtros, agregados de los KPIs (`OrdersAggregates` `:31`, calculados server-side y no sobre la página) y los resultados con `reason`. |
| `api/dto.ts`, `api/mapper.ts` | DTO + traductores (`orderFromDTO` `:88`, `orderToDTO` `:115`, `orderFormInputToDTO` `:143`). |
| `components/OrderKpis.tsx`, `OrderFilters.tsx` | Mini-tablero y filtros. |
| `components/OrderDetailPanel.tsx:104` | Detalle: líneas, estado logístico y financiero **derivados de las entregas reales**, historial, avanzar/cancelar, y el botón que abre `CreateDeliveryModal`. El cliente real se resuelve con `getClientById` (un lookup por id, no el catálogo completo). |
| `components/CreateDeliveryModal.tsx:50` | Crea una entrega desde un pedido. Llama directo a `logistics/.../createDelivery` (un service, no un componente). |
| `components/create-order/CreateOrderModal.tsx:36` | Alta a pantalla completa. Ya **no baja los catálogos completos** de clientes y productos (BE-3, ADR-016): solo pide las listas de precios y deja que cada sección busque server-side. Compuesto por `OrderClientSection` (combobox de clientes: lo que se tipea, con debounce, va a `searchClients` y trae hasta 8 clientes activos), `OrderDatesSection`, `OrderProductsSection` (al apretar Enter busca con `searchProducts`, solo activos; el precio es el precio base con la lista elegida, `applyPriceList` de `@sdgpd/contracts`; consulta el stock de la sucursal), `OrderDeliverySection`, `OrderTotalsSection` (calcula el impuesto). La lista de precios por defecto es la del cliente elegido. |

---

### inventory — Inventario

Ruta `/inventario`. Mezcla alcances: el **catálogo** de productos es de empresa y el **stock** es por sucursal. Mock (a conectar en BE-3). Tiene 9 pestañas; 5 con datos reales y 4 decorativas.

| Archivo | Qué hace |
|---|---|
| `InventoryPage.tsx:82` | Pestañas + botones de alta (Nuevo Producto, Registrar Compra) condicionados con `usePermission('inventory', ...)`. Carga catálogo y proveedores con `useCachedQuery`. |
| `components/TabStockCurrent.tsx:77` | **Stock Actual** (`getStockedProductsPage`, KPIs de stock). El alta/edición/baja de productos se hace con `ProductFormModal` y los lotes con `ProductLotsPanel`, **ambos montados por `InventoryPage`**. |
| `components/TabLowStock.tsx:64` | **Bajo Stock Mínimo**, usa `getLowStockPage` y `replenishment.service` (solicitar y cancelar la reposición). |
| `components/TabPurchases.tsx:55` | **Reposición**: sugerencias de compra por sucursal; "Generar OC" crea una orden en Compras. |
| `components/TabMovements.tsx:62` | **Movimientos** de stock. |
| `components/TabProductHistory.tsx:61` | **Historial del producto** (auditoría de eventos). |
| `components/TabAdjustments.tsx`, `TabCategories.tsx`, `TabPriceLists.tsx`, `TabImportExport.tsx` | **UI sin funcionalidad** (features futuras, ver PENDIENTES #10). `TabPriceLists` es el que BE-3 vuelve real (listas de precios). |
| `components/ProductFormModal.tsx:35` + `ProductFormModal.schema.ts` | Alta/edición con `react-hook-form` + `zod` (`createProductFormSchema` `:85`, `productFormDefaultValues` `:114`, `productFormValuesToServiceInput` `:147`). El formulario trabaja en pesos y en % (incluye el campo **Alícuota de IVA (%)**, `taxRatePercent`); esa última función lo pasa a `Money` y basis points antes de llamar al service. |
| `components/ProductLotsPanel.tsx:19` | Lotes de un producto, con vencimiento (`lotExpiration`). |
| `components/PurchaseEntryModal.tsx` | Registrar ingreso por compra. |
| `components/StockAdjustmentModal.tsx` | **Huérfano**: nadie lo monta (PENDIENTES #11). |
| `components/ProductSearchBar.tsx` | Buscador de las pestañas. |
| `api/movements/`, `api/product-history/`, `api/purchase-suggestions/` | 3 sub-dominios independientes, cada uno con `dto.ts`, `mapper.ts` y service (`getMovementsPage` `:79`, `getProductHistoryPage` `:83`, `getPurchaseSuggestionsPage` `:53`, más sus `export…`). `purchase-suggestions/filterSort.ts` tiene el filtro/orden/paginación puro. |
| ~~`state/useReplenishmentStore.ts`~~ | Borrado en BE-4 (ver arriba). |

El service de productos **no vive acá** sino en `shared/api/products/` (ver 5.1), porque lo consumen otros módulos.

---

### compras — Órdenes de compra

Ruta `/compras`. Nombre en español (es una inconsistencia conocida, PENDIENTES #3). **Sin `api/` propio**: su service vive en `services/mock/purchaseOrders.service.ts` (sección 7). Mock (a conectar en BE-8).

| Archivo | Qué hace |
|---|---|
| `ComprasPage.tsx:100` | Dos pestañas (Órdenes y Pendientes de recepción), listado paginado con resumen por estado que a la vez filtra, rango de fechas y búsqueda. Abre el modal de alta solo si llega `?proveedor=<id>`. La sucursal activa es solo el default para crear una OC, no un filtro. |
| `components/PurchaseOrdersTable.tsx:28` | Tabla; el total de cada fila se calcula de sus líneas (no existe un campo `total`). |
| `components/PurchaseOrderStatusSummary.tsx:26`, `PurchaseOrderFilters.tsx:28` | Resumen por estado y filtros. |
| `components/PurchaseOrderDetailPanel.tsx:51` | Detalle de una OC y transiciones de estado. |
| `components/PurchaseOrderFormModal.tsx:66` + `.schema.ts` | Alta con `react-hook-form` + `zod`. El buscador de productos es server-side (`searchProducts`, solo activos, hasta 8 resultados, con debounce). |
| `components/TabPendingReceipt.tsx:65` | OC en estado `sent` de la sucursal activa (pendientes de recibir). |
| `purchaseOrderLabels.ts` | Etiquetas, colores y orden de los estados. |

---

### logistics — Logística

Rutas `/logistica` (entregas), `/logistica/viajes`, `/logistica/vehiculos`, `/logistica/choferes`. Es el módulo más grande. Su capa de datos se llama **`services/`** (no `api/`) y no tiene `dto.ts`/`mapper.ts`. **Alcance:** entregas y viajes son por **sucursal**; vehículos y choferes son de **empresa**. Entregas y viajes: mock. Vehículos y choferes: **conectados en BE-2** (viven en `shared/api/`, ver 5.1).

**Páginas:**

| Archivo | Qué hace |
|---|---|
| `LogisticsPage.tsx:61` | Entregas del día, `useLiveQuery` (polling 30 s), KPIs y filtro por estado desde agregados del servidor. Abre los modales de registrar entrega, reprogramar, historial y no-entrega. |
| `TripsPage.tsx:64` | Listado de viajes (filtros estado/fecha/vehículo/chofer en la URL), alta con `CreateTripModal`, detalle con `TripDetailPanel`. |
| `VehiclesPage.tsx:32`, `DriversPage.tsx:31` | ABM de flota y choferes. |

**Componentes principales:** `DeliveriesTable` (las acciones salen de `allowedTransitions` que calcula el servidor), `DeliveryFilters`, `LogisticsKPIs`, `DeliveryHistoryModal`, `RegistrarEntregaModal` (entrega parcial/total con líneas, motivo de rechazo y evidencia), `ReprogramarModal`, `NoEntregaModal` (por parada), `PodModal` (prueba de entrega: firma en canvas o imagen), `CreateTripModal` (con override de capacidad), `TripDetailPanel` (paradas, reordenar con ↑/↓, posición en vivo con el subcomponente `TripLivePosition`), `TripsTable`, `VehiclesTable`, `DriversTable`, `VehicleFormModal`, `DriverFormModal` (los dos con schema `zod`).

**Services** (`services/`): cada servicio grande tiene un archivo "fachada" que re-exporta y archivos por responsabilidad. El arreglo mock vive **solo** en el `*.store.ts`.

| Grupo | Archivos | Funciones clave |
|---|---|---|
| Entregas | `deliveries.service.ts` (fachada), `deliveries.store.ts`, `deliveries.scope.ts`, `deliveries.lookups.ts`, `deliveries.queries.ts`, `deliveries.transitions.ts`, `deliveries.fulfillment.ts`, `deliveries.types.ts` | `getDeliveriesPage` `queries:15`, `exportDeliveries` `:83`, `transitionDelivery` `transitions:61`, `reprogramDelivery` `:107`, `registrarEntrega` `fulfillment:32`, `createDelivery` `:170`, `getOrderBranchLinksForAggregation` `lookups:22` (para el tablero). |
| Viajes | `trips.service.ts` (fachada), `trips.store.ts`, `trips.queries.ts`, `trips.lifecycle.ts`, `trips.assignment.ts`, `trips.stops.ts`, `trips.types.ts` | `getTripsPage` `queries:44`, `getTripById` `:90`, `getTripPosition` `:121`, `getTripRoute` `:149`, `createTrip` `lifecycle:21`, `transitionTrip` `:85`, `updateStopOrder` `:133`, `assignDeliveriesToStop` `assignment:67`, `releaseDeliveryFromTrip` `:36`, `registerPod` `stops:25`, `markStopNoVisitada` `:112`. |
| POD | `pod.service.ts` | `registerPodEvidence` `:33`, `getPodForDelivery` `:62`. |

`deliveryStatusLabels.ts` y `tripStatusLabels.ts` guardan etiquetas y colores de estado. Las funciones de mutación usan `withIdempotency`. Las respuestas `http` de viajes y entregas todavía no se validan (PENDIENTES #22).

---

### cash — Caja

Ruta `/caja`. **Alcance: empresa** (no tiene sucursal). Mock (a conectar en BE-9). El dominio es **un objeto único** (`CashRegister`: saldos + movimientos): lo que se pagina son los movimientos (`CashTransaction`) y los saldos van como agregados.

| Archivo | Qué hace |
|---|---|
| `CashPage.tsx:50` | KPIs, tabla paginada (solo `page` en la URL), exportar, nuevo movimiento. |
| `api/cash.service.ts` | `getCashTransactionsPage` `:160`, `exportCashTransactions` `:205`, `createCashTransaction` `:227`. `CashAggregates` `:58`. |
| `api/dto.ts`, `api/mapper.ts` | DTO y traductores (`cashTransactionFromDTO` `:19`, `cashTransactionToDTO` `:34`, `cashTransactionFormInputToDTO` `:47`). |
| `components/CashKPIs.tsx:18` | Recibe `aggregates` ya calculados. |
| `components/CashTransactionsTable.tsx:15` | Tabla de movimientos. |
| `components/NewTransactionModal.tsx:19` | Alta de ingreso/egreso (con `TransactionTypeSelector` y `TransactionDropzone`). |

---

### dashboard — Tablero

Ruta `/`. Mezcla dos generaciones: el tablero viejo (4 secciones, `services/mock/dashboard.service.ts`) y las **agregaciones server-side** nuevas (ADR-009).

| Archivo | Qué hace |
|---|---|
| `DashboardPage.tsx:24` | `useDashboard()` para KPIs, ventas, top productos y pedidos recientes; los gráficos se cargan aparte (`React.lazy`, ~340 kB de recharts) con un esqueleto. Debajo, `DashboardAggregatesSection`. |
| `components/KpiGrid.tsx`, `SalesChart.tsx:70`, `TopProductsChart.tsx:52`, `RecentOrdersTable.tsx:41` | Las 4 secciones viejas (recharts). |
| `components/DashboardAggregatesSection.tsx:55` | Ventas por zona, pedidos por estado del período y cuentas por cobrar vencidas (en `Money`). Tiene un selector de alcance (una sucursal o toda la empresa) guardado en `?branch=`. |
| `hooks/useDashboardAggregates.ts:61` | Resuelve el alcance (URL válida > `all` > sucursal activa) y trae las 3 secciones en **una** consulta cacheada. |
| `api/dashboardAggregates.service.ts` | `getDashboardAggregates` `:46`, `getOverdueTotalsInMoney` `:92`. Arma los datos llamando a los services de pedidos, clientes y logística. |
| `api/dashboardAggregates.ts` | Funciones **puras** de agrupación (`filterOrdersForBranch` `:36`, `groupSalesByZone` `:59`, `groupOrdersByStatusInRange` `:89`), sin imports de `httpClient` para poder correrlas con `node`. |

---

### analytics — Analítica

Ruta `/analitica`. **Sin capa de service**: `AnalyticsPage` lee `ANALYTICS_DATA[period]` directo de `data/mock/analytics.data.ts` (deuda abierta, ver `ESTADO.md`).

| Archivo | Qué hace |
|---|---|
| `AnalyticsPage.tsx:95` | Estado local `period` (`TimePeriod`), 4 KPIs y los gráficos. |
| `components/TimeFilter.tsx`, `KpiCard.tsx`, `SalesLineChart.tsx`, `CashFlowDonut.tsx`, `TopProductsChart.tsx`, `TopDebtorsTable.tsx` | Filtro de período, tarjeta KPI y 4 visualizaciones. |

---

### settings — Configuración

Ruta `/settings` (la única en inglés, inconsistencia heredada). Cinco pestañas: `company`, `users`, `commercial`, `preferences`, `subscription`. **Solo "Usuarios y Roles" está realmente conectada** (BE-1b); las demás son decorativas excepto el historial de cobros.

| Archivo | Qué hace |
|---|---|
| `SettingsPage.tsx:17` | Pestañas con `useState` + widgets laterales. |
| `components/tabs/TabUsersRoles.tsx:48` | Directorio de usuarios paginado, matriz de permisos (10 módulos × 7 acciones) y alta/edición. Respeta los permisos con `usePermission`. Maneja 409 (`isVersionConflict`) y 422. |
| `components/users-roles/UserFormModal.tsx:36`, `RolePermissionsEditor.tsx:58`, `userForm.schema.ts`, `settingsErrors.ts` | Modal de usuario, editor de matriz (borrador local, se guarda entero), schemas y mensajes de error. |
| `api/users-roles/users-roles.service.ts` | `getUsersPage` `:105`, `createUser` `:126`, `updateUser` `:158`, `exportUsers` `:202`, `getRoles` `:219`, `updateRolePermissions` `:240`, `getBranches` `:277`. **Sin dto/mapper**: el wire es el de `@sdgpd/contracts`. Cada uno (`users`, `roles`, `branches`) va por http o mock según `VITE_HTTP_SERVICES`. |
| `components/tabs/TabSubscription.tsx:32` + `api/subscription/` | Solo el historial de cobros usa `usePagedQuery` (`getInvoicesPage` `:62`); la card "Plan Actual" es texto fijo. |
| `components/widgets/AuditLogWidget.tsx:22` + `api/audit/` | Feed de auditoría (`getRecentAuditLog` `:28`), `useCachedQuery`. |
| `components/tabs/TabCompanyProfile.tsx`, `TabCommercial.tsx`, `TabSystemPreferences.tsx`, `widgets/BackupWidget.tsx` | **Decorativos**: sin ningún handler real. |

---

## 7. `services/mock/` — los 3 services que no migraron

Services planos que todavía no se mudaron a un `modules/<x>/api/`.

| Archivo | Funciones | Quién lo usa |
|---|---|---|
| `dashboard.service.ts` | `fetchDashboardData` `:28` (los 4 datos juntos), `fetchKpis`, `fetchSalesSeries`, `fetchTopProducts`, `fetchRecentOrders`. Devuelve `structuredClone` de `DASHBOARD_MOCK_DATA` con latencia vía `httpClient`. | `useDashboard`. |
| `purchaseOrders.service.ts` | `computePurchaseOrderTotal` `:64`, `getPurchaseOrdersPage` `:149`, `exportPurchaseOrders` `:197`, `getPurchaseOrdersBySupplierId` `:230`, `createPurchaseOrder` `:261`, `updatePurchaseOrderStatus` `:312`, `generatePurchaseOrderFromSuggestion` `:350`. | `ComprasPage`, `TabPendingReceipt`, `SupplierDetailPanel`, y Reposición de Inventario. |
| `session.service.ts` | `fetchSession` `:17`: la sesión mock. | `useSessionStore` (cuando `auth` está en mock). |

---

## 8. `data/mock/` — los datos de mentira

18 archivos. Los services los leen **una sola vez** para sembrar su store en memoria; ningún componente debe importarlos directo.

| Archivo | Contenido | Lo siembra |
|---|---|---|
| `suppliers.data.ts` | `SUPPLIERS_MOCK_DATA` | `suppliers.service` |
| `clients.data.ts` | `CLIENTS_MOCK_DATA` (30 cuentas corrientes con transacciones; fechas relativas a "hoy") | `clients.store` |
| `orders.data.ts` | `ORDERS_MOCK_DATA` | `orders.service` |
| `inventory.data.ts`, `productStock.data.ts` | Catálogo (`INVENTORY_MOCK_DATA`) y stock por producto × sucursal | `products.service` |
| `purchaseOrders.data.ts` | `PURCHASE_ORDERS_MOCK_DATA` | `purchaseOrders.service` |
| `logistics.data.ts`, `trips.data.ts`, `vehicles.data.ts`, `drivers.data.ts`, `motivos.data.ts` | Entregas (fechas relativas a hoy), 2 viajes, 4 vehículos, choferes, catálogo de motivos | Los services de logística, vehículos, choferes y motivos |
| `cash.data.ts` | `CASH_MOCK_DATA`, `PENDING_VOUCHERS_MOCK` | `cash.service` |
| `settings.data.ts` | Roles, usuarios, auditoría y facturas de la suscripción (usuarios y roles con la forma del contrato) | `users-roles`, `audit`, `subscription` |
| `priceLists.data.ts` | `PRICE_LISTS_MOCK_DATA` (Minorista, Mayorista, Distribuidor) y `MOCK_PRICE_LIST_IDS`: las mismas 3 listas que siembra el backend, con ids de mock | `price-lists.service`; los clientes del seed apuntan a ellas |
| `session.mock.ts` | `SESSION_MOCK_DATA` (1 empresa, 1 usuario Admin con `MOCK_ALL_PERMISSIONS`, 3 sucursales activas + 1 inactiva con los **UUID fijos del seed del backend**) | `session.service` |
| `alerts.data.ts` | `ALERTS_MOCK_DATA` | `alerts.service` |
| `dashboard.data.ts`, `analytics.data.ts` | Datos del tablero y de analítica | `dashboard.service`; `AnalyticsPage` (directo) |

---

## 9. `styles/`

CSS plano, sin Tailwind ni CSS-in-JS. Cada componente tiene su `.css` al lado.

| Archivo | Qué trae |
|---|---|
| `variables.css` | Los **tokens** (colores, espacios `--space-*`, tipografía, radios, sombras, modo claro/oscuro). Es lo primero que se carga. |
| `reset.css` | Reseteo base. |
| `typography.css` | Tipografías y tamaños de texto. |
| `global.css` | Estilos globales (por ejemplo la animación `page-enter` que usan las páginas). |

---

## 10. `scripts/` — los smoke scripts y las verificaciones

El frontend **no tiene test runner** (no hay vitest/jest). En su lugar hay scripts de `node` que importan el **código real** de `src/` (Node ejecuta los `.ts` directo; algunos registran un loader chico para resolver imports) y verifican reglas sin abrir el navegador. Se corren desde `FrontEnd/` con `node scripts/smoke/<archivo>.mjs` (cada uno trae su comando en la cabecera) y terminan con exit 0 si todo está bien.

- `scripts/smoke/` (23): prueban una tanda o una pieza concreta. Ejemplos: `be-3.smoke.mjs` (el puente de `Money` con el wire, el límite de crédito, `serviceModes` con los 3 services nuevos, los mappers y el seed de productos/clientes, y que los schemas del contrato acepten lo que arma el frontend), `be-1b.smoke.mjs` (single-flight del refresh de token y `parseHttpServices`), `be-1c.smoke.mjs` (el lock entre pestañas), `be-0b.smoke.mjs` (idempotencia y reintentos del `httpClient`), `tanda-6/7/8` (exportación, dinero, entregas), `tanda-10b/11/12/13/15/17/21/24`, `adr-009`.
- `scripts/verificacion/` (10, prefijo `v`): integridad referencial de los mocks (`v11`, `v12`, `v2`), reglas de tandas (`v13`..`v17`) y que la empresa demo use los UUID del seed (`v18-ids-demo`).

Por eso varias utilidades (`money`, `orderNumber`, `patente`, `tripCapacity`, `dashboardAggregates.ts`, `httpClientCore`, `serviceModes`) están separadas: no pueden importar `import.meta.env` ni nada de Vite.

---

## 11. Recetas: dónde toco si quiero...

**Agregar una pantalla/módulo nuevo.** Copiá el patrón de `suppliers`. Pasos: `shared/types/<x>.types.ts` (dominio), `modules/<x>/api/{dto,mapper,<x>.service}.ts`, la página con `usePagedQuery`, un `React.lazy` + `<Route>` en `AppRoutes.tsx` y un item en `Sidebar.tsx`. Receta completa: `GUIA_MIGRACION_MODULO.md`.

**Conectar un service al backend (el patrón de BE-2).**
1. Que `packages/contracts/src/<x>.ts` ya tenga los schemas Zod (los escribe el backend).
2. Sumar el nombre a `CONNECTABLE_SERVICES` y a la lista de los que exigen `auth` en `serviceModes.ts`.
3. En el service, por cada función: `if (isHttpService('<x>')) { ...httpClient.request({ service: '<x>', mock: NO_MOCK ... }); return <x>Schema.parse(raw) → dominio }` y dejar el camino mock intacto.
4. Las mutaciones llevan `idempotencyKey` (los POST son obligatorios) y los PUT mandan la `version`.
5. Sin `empresaId` en el request http: el tenant sale del token.
6. Actualizar `ESTADO.md` y `ARQUITECTURA.md`.

**Agregar un filtro a un listado.** Sumalo a `XQueryFilters` en el service (y a `filterAndSort…` del mock y a los `params` del request), a `useUrlListState({ filterKeys })` en la página, y al `useMemo` de `filters`.

**Agregar una columna exportable.** En la página, el arreglo `exportColumns` que se le pasa a `ExportButton` (ejemplo: `SuppliersPage.tsx`).

**Hacer que un botón dependa de un permiso.** `const canX = usePermission('<módulo>', '<acción>')` (ver `InventoryPage.tsx:83`). Solo oculta; el backend es quien autoriza.

**Mostrar un aviso al usuario.** `import { toast } from 'sonner'`. Nunca `alert()`.

**Un formulario nuevo.** Schema `zod` en un `*.schema.ts` + `react-hook-form` con `zodResolver` (ejemplo: `ProductFormModal.schema.ts`).

**Un store de Zustand nuevo.** Solo si hay estado de UI compartido: `modules/<x>/state/use<Nombre>Store.ts`, y llamar a `registerResettableStore` justo después de `create(...)`.

---

## 12. Vocabulario del proyecto

| Término | Qué significa |
|---|---|
| **Mock / http** | Dos formas de resolver un request; por service, ver sección 4. |
| **DTO** | La forma "de backend" de un dato. Hoy solo existe para el mock (snake_case inventado). |
| **Wire** | La forma real que viaja por HTTP, definida por los schemas de `@sdgpd/contracts`. |
| **Dominio** | El tipo que usa la UI (`shared/types/`). El service traduce del DTO/wire al dominio. |
| **Mapper** | El traductor entre DTO y dominio (`mapper.ts`). |
| **Tenant / `empresaId`** | La empresa de la sesión. En http el backend la saca del token; en el mock viaja como parámetro por convención. |
| **Alcance** | Si un dato es de la empresa o de la sucursal activa (`branchId`). |
| **Agregados** | Totales/KPIs que calcula el service sobre todo el filtro, no sobre la página visible. |
| **Idempotency-Key** | Clave única de una mutación; repetirla no ejecuta dos veces. |
| **`version`** | Concurrencia optimista: si cambió desde que lo leíste, el backend contesta 409. |
| **Tanda** | Una unidad de trabajo del proyecto (ver `ESTADO.md` y `docs/historial/`). |
| **ADR** | Registro de decisión de arquitectura (`docs/adr/`). |
| **BE-n** | La tanda n del plan del backend (`BackEnd/docs/README.md`). |

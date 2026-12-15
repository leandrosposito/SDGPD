# Arquitectura — SDGPD Frontend

**Verificado contra el filesystem real el 2026-09-08** (rama `sesion-docs-verificadas`, derivada de `lean` en `b5d1ea4`); **conteos de `data/mock/`, `shared/types/` y `shared/api/` re-verificados el 2026-09-09 tras Tanda 9** (rama `sesion-tanda9-logistica`, ver gate de arquitectura de esa tanda). **`shared/`, `modules/settings/` y los conteos de `data/mock/` y `shared/types/` re-verificados el 2026-10-09 (BE-1b, rama `sesion-be1b-2026-10-09`, `ls` de cada carpeta).** Reemplaza a `ESTRUCTURA_Y_ARQUITECTURA.md`, `RUTAS_Y_MODULOS.md` y `COMPONENTES_Y_LAYOUTS.md` (borrados, describían una estructura aspiracional que nunca se construyó). Es un mapa, no un tratado — si algo de acá no coincide con lo que ves en disco, confiá en el disco y corregí este archivo.

## Árbol real de `src/` (2 niveles)

```
src/
├── App.tsx, main.tsx
├── data/mock/          18 archivos (*.data.ts por dominio + session.mock.ts), reverificado 2026-11-25 (BE-3 sumó priceLists.data.ts). BE-1b: la empresa demo y sus 4 sucursales usan los UUID fijos del seed del backend (scripts/verificacion/v18-ids-demo.mjs lo compara)
├── modules/             9 módulos de negocio (ver abajo)
├── services/mock/       3 services que TODAVÍA no migraron a modules/<x>/api/
├── shared/
│   ├── api/             httpClient (+ httpClientCore), serviceModes (BE-1b), ApiError, queryClient/queryKeys + api/ de dominios transversales (alerts, auth, drivers, exports, motivos, price-lists (BE-3), products, uploads, vehicles)
│   ├── auth/            BE-1b: LoginPage (+ login.schema, .css), RequireSession (guard de rutas), tokenStore (access token en memoria), usePermission + permissions (la UI oculta por permiso)
│   ├── components/ui/   15 componentes atómicos reutilizables
│   ├── hooks/            8 hooks (usePagedQuery, useCachedQuery, etc.)
│   ├── layouts/          5 layouts (AppShell, Header, Sidebar, BranchSelector, AlertsBell)
│   ├── routes/           AppRoutes.tsx — ÚNICO lugar donde se declaran rutas
│   ├── state/            2 stores de Zustand (useSessionStore, resettableStores)
│   ├── types/           23 archivos *.types.ts, uno por dominio + pagination/session/ids (reverificado 2026-11-25; BE-3 sumó priceList.types.ts). BE-1b: usuarios y roles ya no se tipan aca, son los de @sdgpd/contracts
│   └── utils/            15 archivos (reverificado 2026-11-25: BE-3 sumó creditLimit.ts; format.ts ya existía y la lista de abajo no lo nombraba). Detalle de las 13 de 2026-10-07, con `ls src/shared/utils` (date, idempotency, logError, lotExpiration, money, orderEligibility, orderFulfillment, orderLogistics, orderNumber, patente, resolveOrderClient, stopVisitEligibility, tripCapacity). Este renglón decía 6: las Tandas 10B-13 sumaron 6 sin actualizarlo, y la Tanda 17 sumó orderEligibility (ADR-015)
└── styles/              variables.css, reset.css, global.css, typography.css
```

## Módulos — el patrón real, no el ideal

`src/modules/` tiene un folder por dominio: `analytics`, `cash`, `clients`, `compras`, `dashboard`, `inventory`, `logistics`, `orders`, `settings`, `suppliers`. Todos siguen `<Nombre>Page.tsx` + `.css` co-ubicado en la raíz del módulo, más un `components/` con los componentes exclusivos de ese módulo. Ejemplo real (`suppliers`, `clients`):

```
modules/suppliers/
├── SuppliersPage.tsx, SuppliersPage.css
├── api/            dto.ts + mapper.ts + suppliers.service.ts
└── components/      SuppliersTable.tsx, SupplierDetailPanel.tsx, SupplierFormModal.tsx, ...
```

**No todos tienen `api/` — verificado módulo por módulo, no asumido:**

| Módulo | `api/` | Detalle real |
|---|---|---|
| `clients`, `dashboard`, `orders`, `settings`, `suppliers` | sí | `dto.ts`/`mapper.ts`/`<módulo>.service.ts` en `modules/<x>/api/`. **Excepción desde BE-1b:** `settings/api/users-roles/` tiene solo `users-roles.service.ts`: el wire es el contrato de `@sdgpd/contracts` (`User`, `Role`, `Branch`), sin dto/mapper propios. Sus componentes están en `settings/components/users-roles/` (`UserFormModal`, `RolePermissionsEditor`, `settingsErrors`, `userForm.schema`, `UsersRoles.css`) |
| `cash` | sí | igual patrón, sin sub-carpetas |
| `inventory` | sí, con sub-dominios | `api/movements/`, `api/product-history/`, `api/purchase-suggestions/` — 3 sub-carpetas independientes, sin relación modelada entre sí |
| `logistics` | **no** — usa `services/`, no `api/` | `modules/logistics/services/` (`deliveries.*`, `trips.*`, `pod.service.ts`), sin `dto.ts`/`mapper.ts` separados. Desviación real del nombre de carpeta, no un error de este documento. |
| `compras` | **no existe ninguna** | su service vive en `src/services/mock/purchaseOrders.service.ts` (fuera del módulo) |
| `analytics` | **no existe ninguna** | lee `data/mock/analytics.data.ts` directo, sin capa de service |

**Servicios grandes divididos por responsabilidad (limpieza de código):** `clients`, `trips` y `deliveries` ya no son un solo archivo. Cada uno tiene un `<nombre>.service.ts` que solo **re-exporta la API pública** (los importadores no cambian) y archivos por responsabilidad:

| Servicio | Archivos | Qué hace cada uno |
|---|---|---|
| `clients` (`modules/clients/api/`) | `clients.store.ts`, `clients.filters.ts`, `clients.directory.ts`, `clients.accounts.ts`, `clients.overdue.ts`, `clients.types.ts` | store único compartido por las 3 pestañas; filtros compartidos; Directorio; Cuentas Corrientes; Clientes Morosos |
| `trips` (`modules/logistics/services/`) | `trips.store.ts`, `trips.queries.ts`, `trips.lifecycle.ts`, `trips.assignment.ts`, `trips.stops.ts`, `trips.types.ts` | store; lecturas; alta/transición/orden de paradas; asignación de entregas y liberación; POD y "no visitada" |
| `deliveries` (`modules/logistics/services/`) | `deliveries.store.ts`, `deliveries.scope.ts`, `deliveries.lookups.ts`, `deliveries.queries.ts`, `deliveries.transitions.ts`, `deliveries.fulfillment.ts`, `deliveries.types.ts` | store; filtro/orden; lecturas síncronas servidor-a-servidor; lecturas paginadas; transiciones; remitos y alta |

Convención: el arreglo mock vive **solo** en `<nombre>.store.ts` y nunca se exporta; el resto lo lee con `list…()`/`find…()` y lo modifica con `save…()`/`add…()`/`update…()`/`replace…()`. Los tipos de los servicios de `orders` y `products` también están en `*.types.ts` (re-exportados desde su service). Utilidades compartidas nuevas: `shared/utils/format.ts` (`formatCurrency`, `formatDate`) y `isWithinDateRange` en `shared/utils/date.ts`.

Desde BE-4 (2026-11-25) ningún módulo tiene `state/` propio (el `useReplenishmentStore` de `inventory` se borró; el store de logística ya no existía): un módulo usa `state/` solo si tiene estado compartido propio, no es obligatorio.

**No existe ningún `views/` ni ningún `index.ts` barrel en ningún módulo** (`find src/modules -iname index.ts` → 0 resultados) — cada componente se importa por su ruta completa con el alias `@/`.

**Llamada cross-módulo directa (Tanda 9):** `orders/components/CreateDeliveryModal.tsx` (abierto desde `OrderDetailPanel.tsx`) llama directo a `logistics/services/deliveries.service.ts#createDelivery`/`#getDeliveriesForOrder` — regla ya vigente del protocolo: un módulo puede llamar la función de **servicio** pública de otro módulo, lo que no puede es importar un **componente** interno ajeno. `logistics` no importa nada de `orders/components` (la dirección ya existente `deliveries.service.ts -> orders.service.ts`, ver `applyDeliveryToOrderLines`/`getOrderById`, sigue siendo de un solo sentido) — no hay ciclo.

## Componentes compartidos y layouts

- **Componentes de UI reutilizables:** `src/shared/components/ui/` — únicamente acá, ninguna otra ubicación es válida. Lista real (15): `Badge`, `DateRangeFilter`, `ErrorBoundary`, `ErrorState`, `EvidenceUploader`, `ExportButton`, `FetchingOverlay`, `LoadingState`, `Modal`, `Pagination`, `SidePanel`, `SkeletonLoader`, `StatCard`, `Table`, `Tabs` — cada uno con su `.css` co-ubicado.
- **BE-4/BE-5 (2026-11-25):** `src/shared/api/stock/` (`stock.wire.ts` puro, `stock.http.ts`, `stock-adjustments.service.ts`), `src/shared/api/replenishment/replenishment.service.ts` (reemplaza a `modules/inventory/state/useReplenishmentStore.ts`, borrado) y `src/modules/orders/api/orders.wire.ts` (puro). Los caminos http de cada service están detrás de `isHttpService('stock' | 'replenishment' | 'orders')`.
- **BE-6 (2026-11-25):** `src/modules/logistics/services/deliveries.wire.ts` (puro) y `deliveries.http.ts` (caminos http de entregas, remitos y devoluciones, detrás de `isHttpService('deliveries')`), y `src/modules/logistics/components/ConfirmReturnModal.tsx` (acción de depósito).
- **CSS compartido de formularios y botones de modal:** `src/shared/components/ui/ModalForm.css` (2026-11-25; antes `modules/clients/components/create-client/CreateClient.css`). Define `client-form-*`, `client-modal-btn*` y `client-modal-footer`, que usan clients, compras, inventario, suppliers, settings, caja y pedidos. Se importa desde `AppShell.tsx` (carga eager) y desde `CreateClientModal.tsx`; no es un componente, por eso no entra en la cuenta de 15. Un `.css` que usan varios módulos no puede vivir en el chunk lazy de uno solo (Tanda 10A).
- **Layouts:** `src/shared/layouts/` — `AppShell` (wrapper raíz), `Header`, `Sidebar`, `BranchSelector`, `AlertsBell`.
- Regla real (no cambiada, sigue vigente): un componente usado en 2+ módulos vive en `shared/components/`, nunca duplicado.

## Rutas

Se declaran en un único archivo: **`src/shared/routes/AppRoutes.tsx`** (no `AppRouter.tsx`, ese nombre nunca existió en el código). Importa cada `<Módulo>Page` con el alias `@/modules/<módulo>/<Módulo>Page` y arma un `<Route>` por módulo dentro de `<AppShell>`. Para agregar una ruta: importar el componente ahí y agregar el `<Route>`.

**Code-splitting (Tanda 10A, ADR-012, verificado 2026-09-09):** los 10 imports de `<Módulo>Page` en `AppRoutes.tsx` son `React.lazy(() => import(...))`, no imports estáticos — cada módulo pesa su propio chunk. El `<Suspense>` que cubre la carga NO está en `AppRoutes.tsx`: vive en `src/shared/layouts/AppShell.tsx`, envolviendo `<Outlet/>`, adentro del `ErrorBoundary` por-ruta existente (para que Sidebar/Header no se desmonten al navegar entre rutas lazy — ver ADR-012 para el porqué). Al agregar una ruta nueva, seguir el mismo patrón `lazy(() => import('@/modules/<módulo>/<Módulo>Page').then(m => ({ default: m.<Módulo>Page })))` en vez de un import estático directo.

## Capa `api/` — el patrón dto/mapper/service

Donde existe (ver tabla arriba), son 3 archivos: `dto.ts` (forma de datos "del backend"), `mapper.ts` (dto↔dominio) y `<módulo>.service.ts` (llama a `httpClient`, con un `mock:` que resuelve contra `data/mock/`). El único dominio **transversal** (consumido por más de un módulo) es **productos**, y por eso NO vive dentro de ningún módulo: **`src/shared/api/products/`** (`dto.ts`, `mapper.ts`, `products.service.ts`, y desde 2026-09-30 `productUpdate.ts` — función pura `mergeProductUpdate` que arma el registro editado conservando los lotes, extraída para poder testearla con `node`, mismo criterio que `purchase-suggestions/filterSort.ts`). `shared/api/` también aloja: `httpClient.ts`/`ApiError.ts` (infraestructura de fetch mock; desde BE-0b, verificado 2026-10-09, la lógica de `httpClient.ts` vive en `httpClientCore.ts` — `createHttpClient`, sin `import.meta.env`, para correrla con `node` en `scripts/smoke/be-0b.smoke.mjs` — y `httpClient.ts` solo lee la configuración de Vite), `queryClient.ts`/`queryKeys.ts` (TanStack Query), y 4 sub-dominios más chicos sin módulo propio (sin `dto.ts`/`mapper.ts`, solo un `.service.ts`): `alerts/`, `exports/`, `uploads/`, y `motivos/` (Tanda 9, ADR-010 sección 5 — catálogo de motivos de rechazo, hoy consumido solo por `logistics`, transversal por diseño para cuando otro módulo lo necesite).

## BE-1b: modo por service, auth y contrato (verificado 2026-10-09)

- **Qué va por http:** lo permite `CONNECTABLE_SERVICES` y puede limitarse con `VITE_HTTP_SERVICES` (`shared/api/serviceModes.ts`, leído en `httpClient.ts`). Cada request declara su `service`; si está habilitado va por `fetch` contra `VITE_API_BASE_URL` (por defecto `/api`, mismo origen), si no, al `mock`. En desarrollo/demo, la lista ausente deja todo en mock; en el modo `production`, la lista ausente habilita todos los services conectables. Los módulos sin service HTTP siguen en mock.
- **Auth:** `shared/api/auth/auth.service.ts` (login, sesión, logout contra `/api/auth/*`). El access token vive en memoria (`shared/auth/tokenStore.ts`), nunca en storage. `httpClientCore` agrega el `Bearer` y, ante un 401, hace UN refresh a la vez (single-flight) y UN reintento; si el refresh falla, avisa `onSessionExpired` y `useSessionStore` cierra la sesión.
- **Rutas:** `/login` es la única fuera de `RequireSession`, que envuelve a `AppShell` (y con él, a todas las rutas). Con auth en mock, `RequireSession` no hace nada.
- **Contrato:** `@sdgpd/contracts` es un workspace; el frontend lo consume desde sus fuentes por la condición `sdgpd-source` (`tsconfig.app.json` y `vite.config.ts`). Las respuestas http de auth, usuarios, roles y sucursales se validan con sus schemas.
- **Desarrollo:** `npm run dev` hace proxy de `/api` al backend (`VITE_DEV_PROXY_TARGET`, por defecto `http://localhost:3000`) sin reescribir la ruta.

## BE-3: productos, clientes y listas de precios (verificado 2026-11-25)

- **Qué va por http:** a la lista de `VITE_HTTP_SERVICES` se suman `products`, `clients` y `price-lists` (los tres exigen `auth`). El camino http de cada service es el mismo patrón de BE-2: `isHttpService('<x>')` → `httpClient.request({ service, mock: NO_MOCK })` → `<x>Schema.parse(raw)` de `@sdgpd/contracts` → `<x>FromWire` → dominio. `dto.ts`/`mapper.ts` quedan solo para el mock.
- **Solo el maestro:** el backend sirve el maestro del producto y del cliente. Stock y lotes llegan con BE-4; saldo, deuda y estado de cuenta con BE-9. Con el service por http esos campos valen cero/vacío (`stock: 0`, `currentBalance: 0`, `status: 'al-dia'`). Cuentas Corrientes y Clientes Morosos siguen leyendo el store mock (`clients.store.ts`).
- **`Money` en el dominio:** `InventoryItem.cost/price` y `ClientAccount.creditLimit` son `Money` (`shared/utils/money.ts`, `{ centavos, moneda }`). `moneyFromWire`/`moneyToWire` traducen al `{ amount, currency }` del contrato; `moneyToNumber` es el puente para los importes que todavía son `number`. El saldo de la cuenta sigue en `number` y se compara con el límite en `shared/utils/creditLimit.ts#isOverCreditLimit`.
- **Alícuota:** `InventoryItem.taxRateBp` (basis points, 2100 = 21 %), campo `Alícuota de IVA (%)` en `ProductFormModal`; `productFormValuesToServiceInput` (`ProductFormModal.schema.ts`) pasa pesos/% del formulario a `Money`/basis points.
- **Selectores con búsqueda server-side (ADR-016, punto 2):** `searchProducts` (`shared/api/products/products.service.ts`) y `searchClients` (`modules/clients/api/clients.directory.ts`), con tope de resultados. Los usan el selector de cliente y la búsqueda de producto del alta de pedido y el buscador de producto del alta de OC. `CreateOrderModal` ya no baja los catálogos completos de clientes ni de productos; `OrderDetailPanel` resuelve el cliente con `getClientById`. Las caches se llaman `'clients-search'`, `'client-by-id'` y `'products-search'`.
- **Listas de precios:** entidad de la empresa (`shared/api/price-lists/`). `ClientAccount.priceListId` reemplaza al texto `priceList`; el alta de pedido calcula el precio con `applyPriceList` (`@sdgpd/contracts`), no con el 0.9/0.8 escrito a mano.
- **`ClientAccount.status`:** código `'al-dia' | 'con-deuda'`; el texto lo arma `modules/clients/clientStatusLabels.ts`.

## Qué NO existe — no lo busques, no lo inventes

Verificado con `find` el 2026-09-08, cero resultados para todos:

- `src/core/` (`entities/`, `use-cases/`, `repositories/`, `value-objects/`) — capa DDD aspiracional, nunca adoptada.
- `src/infrastructure/` (`api/`, `config/`) — idem.
- `src/app/`, `src/pages/`, `src/router/`, `src/types/`, `src/components/` — reemplazados hace tiempo por `src/modules/`, `src/shared/routes/`, `src/shared/types/`, `src/shared/components/`.
- `src/assets/icons/`, `src/assets/images/` — el proyecto usa `lucide-react`, no assets locales de ícono.
- `src/modules/_template/` — nunca existió; para un módulo nuevo, copiar el patrón de `suppliers` (el más simple y completo).
- `AppRouter.tsx` — el archivo real se llama `AppRoutes.tsx` (ver arriba).

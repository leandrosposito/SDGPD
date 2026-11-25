# Guía del código del backend

Un mapa de todo `BackEnd/` para quien quiere entender el proyecto entero. Escrita el 2026-11-25, después de BE-3, leyendo el código real. Los números de línea (`archivo:NN`) son los de ese día: si el archivo cambió, buscá el nombre de la función, que es lo que importa.

Todo lo que dice "ADR-BE-00N" está explicado en `BackEnd/docs/adr/`. Esta guía cuenta **cómo está hecho**; los ADR cuentan **por qué**.

## Índice

1. [El proyecto en un minuto](#1-el-proyecto-en-un-minuto)
2. [Cómo viaja un request de punta a punta](#2-cómo-viaja-un-request-de-punta-a-punta)
3. [Arranque y módulos (`main.ts`, `app.module.ts`)](#3-arranque-y-módulos)
4. [Configuración (`src/config/`)](#4-configuración)
5. [Contexto y tenancy (`src/context/`)](#5-contexto-y-tenancy)
6. [HTTP transversal (`src/http/`)](#6-http-transversal)
7. [Base de datos (`src/db/`)](#7-base-de-datos)
8. [Autenticación y permisos (`src/auth/`)](#8-autenticación-y-permisos)
9. [Settings: usuarios, roles, sucursales (`src/settings/`)](#9-settings)
10. [Maestros de BE-2 (`src/masters/`)](#10-maestros-de-be-2)
11. [Catálogo de BE-3 (`src/catalog/`)](#11-catálogo-de-be-3)
12. [Health (`src/health/`)](#12-health)
13. [Contratos (`packages/contracts/`)](#13-contratos)
14. [Migraciones (`drizzle/`)](#14-migraciones)
15. [Scripts de base (`scripts/db/`)](#15-scripts-de-base)
16. [Tests (`test/`)](#16-tests)
17. [Cómo agregar un recurso nuevo (receta)](#17-receta-para-un-recurso-nuevo)

---

## 1. El proyecto en un minuto

- **NestJS + PostgreSQL**, multi-tenant: cada tabla de negocio tiene `empresa_id` y la base **fuerza** (RLS) que cada transacción solo vea las filas de su empresa.
- **El tenant sale de la sesión**, nunca del request. Nadie manda `empresaId`.
- **Toda lectura** pasa por `Database.read(...)` (transacción de solo lectura). **Toda escritura** es un *comando*: una transacción con la empresa fijada, que audita cada cambio y controla la `version`.
- **Contratos compartidos** en `packages/contracts` (Zod): el mismo schema valida el request en el servidor y tipa la respuesta. El frontend los consume también.
- Los archivos se importan con extensión `.ts` (Node 24 ejecuta TypeScript con type stripping en los scripts).

Capas de afuera hacia adentro: **middleware** (X-Request-Id) → **guard** (sesión y permiso) → **interceptor** (transacción + idempotencia) → **pipes** (validación) → **controller** → **`CommandTx` / `Database.read`** → **Postgres con RLS**. Los errores vuelven por el **filtro** global.

---

## 2. Cómo viaja un request de punta a punta

Ejemplo concreto de BE-3: **crear un producto**.

```
POST /api/products
Authorization: Bearer <access token>
Idempotency-Key: 0192f...-uuid
Content-Type: application/json

{ "sku": "ace-gir-15", "name": "Aceite de girasol 1.5 L", "category": "Aceites",
  "unitOfMeasure": "Botella", "supplierId": "<uuid>",
  "cost": { "amount": 150000, "currency": "ARS" }, "price": { "amount": 210000, "currency": "ARS" } }
```

1. **Prefijo `/api`.** `configureApp` (`src/http/api-prefix.ts:17`) lo puso en toda ruta al arrancar (`main.ts:10`).
2. **Middleware `RequestIdMiddleware`** (`src/http/request-id.middleware.ts:16`): genera un UUID v7 para este request, lo guarda en `req.requestId` y lo devuelve en el header `X-Request-Id`. Sirve para cruzar logs y auditoría.
3. **Guard `AuthGuard.canActivate`** (`src/auth/auth.guard.ts:45`):
   - Lee la política de la ruta: el handler tiene `@RequirePermission('inventory', 'crear')`.
   - Saca el token del header (`bearerToken`, `tokens.ts:77`) y lo verifica (`TokenService.verify`, `tokens.ts:50`: firma HS256, emisor, audiencia, vencimiento).
   - Con la empresa y el usuario del token carga el *principal* (`AuthStore.loadPrincipal`, `src/db/auth-store.ts:190`): usuario, rol, permisos y sucursales. Si el usuario no existe en esa empresa, está inactivo, o el rol / `permissions_version` ya no coinciden con el token: **401**.
   - **Fija el actor** con `bindActor` (`src/context/actor.ts:19`). Ese es el único lugar donde el tenant entra al request.
   - Si el principal no tiene `inventory.crear`: **403 `forbidden`**.
4. **Interceptor `CommandInterceptor.intercept`** (`src/http/command.interceptor.ts:65`): es un POST, así que:
   - Exige `Idempotency-Key` UUID (si no, 400 `idempotency-key-required`).
   - Calcula el HMAC del payload (`payloadHash`, `src/db/idempotency.ts:39`) sobre `{ params, body }` canonicalizado.
   - Llama a `Database.idempotentCommand` (`src/db/database.ts:93`): abre la transacción con `set_config('app.empresa_id', …, true)` (`withTenant`, `database.ts:63`), **registra la clave** (`claimKey`, `idempotency.ts:58`). Si la clave ya existía con el mismo payload, devuelve la respuesta guardada (header `Idempotent-Replayed: true`) y **no ejecuta nada**; con otro payload, 422 `idempotency-key-reused`.
5. **Pipe `ZodValidationPipe`** (`src/http/zod-validation.pipe.ts:14`) valida el body contra `createProductRequestSchema` (`packages/contracts/src/products.ts`): normaliza el SKU a `ACE-GIR-15`, exige `Money` entero, completa `taxRateBp = 2100` y `status = 'active'`, y **rechaza** cualquier campo de más (incluido `empresaId`). Si falla: 400 `validation-error` con `details.issues`.
6. **Controller `ProductsController.create`** (`src/catalog/products.controller.ts:103`) recibe `@Command() tx: CommandTx` (la transacción de paso 4):
   - `#assertSupplier` (`:178`) comprueba que el proveedor sea de la empresa (la RLS de `suppliers` oculta los ajenos). Si no: 422 `invalid-supplier`.
   - Genera el id con `newId()` (`src/db/ids.ts:13`, UUID v7).
   - `tx.insert(productEntity, {...})` (`src/db/command.ts:72`): hace el `INSERT`, relee la fila y **escribe en `audit_log`** (quién, request id, `after`) en la misma transacción.
   - Si el SKU ya existe, Postgres lanza la violación de `products_sku_uk`; `isUniqueViolation` (`src/db/pg-errors.ts`) la detecta y se traduce a 422 `sku-duplicado`.
   - Relee la fila y la convierte a DTO con `toProduct` (`src/catalog/catalog.queries.ts:21`): centavos → `{ amount, currency }`.
7. **Vuelta.** El interceptor guarda `{ status: 201, body }` junto a la clave (`completeKey`, `idempotency.ts:96`) y hace *commit*: producto, auditoría y clave existen juntos o no existe nada. Responde `201` con el producto.
8. **Si algo falla**, el **`ErrorFilter`** (`src/http/error.filter.ts:37`) lo convierte en `{ code, message, details? }` con el status del `AppError`. Lo imprevisto es un 500 `internal-error` sin detalles al cliente (el stack va al log con el request id).

**Una lectura** (`GET /api/products?search=aceite`) es más corta: pasos 1-3, el pipe `ListQueryPipe` (`src/http/list-query.pipe.ts:15`) valida la query contra la lista blanca (campo de orden o filtro desconocido: 400 `invalid-query`), y el controller usa `Database.read` (`database.ts:79`): transacción **READ ONLY** con el tenant fijado; el interceptor no interviene (no es mutación).

---

## 3. Arranque y módulos

| Archivo | Qué hace |
|---|---|
| `src/main.ts:7` `bootstrap` | Valida el entorno (`loadConfig`), crea la app con `AppModule.register(config)`, aplica `configureApp` (prefijo `/api`), habilita los *shutdown hooks* y escucha en `config.port`. Si la configuración es inválida, imprime el mensaje y sale con código 1. |
| `src/app.module.ts:11` `AppModule.register` | Módulo dinámico y global. Importa `DatabaseModule`, `HttpCoreModule`, `AuthModule`, `CommandModule`, `SettingsModule`, `MastersModule` y `CatalogModule`; publica `APP_CONFIG` y el `HealthController`. |

Módulos de infraestructura: `HttpCoreModule` (`src/http/http.module.ts:8`: filtro de errores global + middleware de request id), `CommandModule` (`src/http/command.module.ts:7`: registra el `CommandInterceptor` como interceptor global), `DatabaseModule` (`src/db/database.module.ts:9`: global; provee `Database` y el servicio de limpieza), `AuthModule` (`src/auth/auth.module.ts:16`: controller `/auth`, guard global y la verificación de rutas).

---

## 4. Configuración

`src/config/config.ts`

- `loadConfig(env)` (`:46`): valida las variables con Zod y devuelve un `AppConfig` tipado. Si falta o es inválida alguna, lanza `ConfigError` con la lista (nunca con los valores, que pueden tener contraseñas). Quien lo usa: `main.ts` y `test/support/db.ts` (`testConfig`).
- Variables: `PORT`, `DATABASE_URL` (con usuario y contraseña, **sin** parámetros de SSL), `DATABASE_CA_CERT` (ruta al certificado: el SSL siempre se verifica), `JWT_SECRET` y `IDEMPOTENCY_HMAC_KEY` (base64url, mínimo 32 bytes; las genera `db:setup`).
- `APP_CONFIG` (`:70`): el token de inyección de Nest. Lo inyectan `Database`, `TokenService` y `CommandInterceptor`.
- `postgresUrlSchema` (`:5`): también lo reusan los scripts.

---

## 5. Contexto y tenancy

`src/context/actor.ts`

- `Actor` (`:10`): `{ empresaId, userId, requestId }`. Es *quién ejecuta* y *para qué empresa*.
- `bindActor(request, identity)` (`:19`): **la única forma de fijar el actor**. Lo llama el `AuthGuard` con los datos del token ya verificados. No hay manera de fijarlo desde un header, query o body.
- `actorOf` (`:31`) / `requireActor` (`:35`, lanza 401 si no hay) y el decorador `@CurrentActor()` (`:42`): lo que usan los controllers de lectura para obtener la empresa.

**Cómo se aísla una empresa de otra** (ADR-BE-002): `Database.withTenant` ejecuta `set_config('app.empresa_id', <uuid>, true)` al empezar cada transacción (el `true` la hace local a la transacción). Cada tabla tiene una política RLS `tenant_isolation` (`empresa_id = current_setting('app.empresa_id')`), **forzada** también para el dueño. Sin tenant fijado, toda tabla devuelve cero filas. Además, las claves foráneas entre tablas son compuestas `(empresa_id, id)`, así que ni siquiera se puede referenciar una fila de otra empresa.

---

## 6. HTTP transversal

`src/http/`

| Pieza | Dónde | Qué hace | Quién la usa |
|---|---|---|---|
| `configureApp` / `apiPath` / `API_PREFIX` | `api-prefix.ts:17`, `:12`, `:9` | Prefijo `/api` de toda la app; `apiPath('/auth')` arma `/api/auth`. | `main.ts`, tests, el interceptor y la verificación de rutas. |
| `RequestIdMiddleware` | `request-id.middleware.ts:16` | UUID v7 por request en `req.requestId` y header `X-Request-Id`. Si el cliente manda uno, se guarda aparte (`clientRequestId`). | `HttpCoreModule`; `requestIdOf` (`:29`) lo lee `bindActor` y el filtro. |
| `CommandInterceptor` | `command.interceptor.ts:55` (método `intercept` en `:65`) | Convierte toda mutación (POST/PUT/PATCH/DELETE, salvo `/api/auth/*`) en un comando transaccional. POST exige `Idempotency-Key`; PUT/PATCH/DELETE la honran si viene. | Global (`CommandModule`). |
| `@Command()` | `command.interceptor.ts:113` | Decorador de parámetro: entrega al handler el `CommandTx` de la mutación en curso. | Todos los handlers de escritura. |
| `ErrorFilter` | `error.filter.ts:32` | Toda respuesta de error es `{ code, message, details? }`. `AppError` → su status y code; `HttpException` de Nest → code por status; lo demás → 500 `internal-error`. | Global (`HttpCoreModule`). |
| Errores de aplicación | `errors.ts` | `AppError` (`:9`) es la base. Clases: `ValidationError` 400, `IdempotencyKeyRequiredError` 400, `InvalidQueryError` 400, `UnauthenticatedError` 401, `InvalidCredentialsError` 401, `ForbiddenError` 403, `NotFoundError` 404, `ConflictError` 409, `IdempotencyKeyReusedError` 422, `BusinessRuleError` 422, `NotImplementedError` 501, `ServiceUnavailableError` 503. | Todo el backend: se lanzan con `throw`. |
| `ZodValidationPipe` | `zod-validation.pipe.ts:11` | Valida un body o parámetro con un schema de contracts; 400 `validation-error`. | Todos los controllers (`@Body(new ZodValidationPipe(schema))`, `@Param('id', new ZodValidationPipe(idSchema))`). |
| `ListQueryPipe` | `list-query.pipe.ts:12` | Valida la query de un listado contra su lista blanca; 400 `invalid-query`. | Todos los `GET` de listado. |

---

## 7. Base de datos

`src/db/`

### 7.1 `Database` (`database.ts`)

La puerta de entrada a Postgres. El cliente Drizzle es privado; ESLint prohíbe importar `pg` o `drizzle-orm/node-postgres` fuera de `src/db/`.

| Método | Línea | Qué hace |
|---|---|---|
| constructor | `:46` | Arma el pool de `pg` (SSL verificado, timeouts, `statement_timeout` de 15 s, `application_name`). |
| `withTenant(empresaId, fn, accessMode)` | `:63` | Abre una transacción y fija el tenant. **Uso restringido a `src/db/` y tests.** |
| `read(empresaId, fn)` | `:79` | Lectura: `withTenant` en `read only`, entregando solo `select`. Postgres rechaza cualquier escritura. |
| `command(actor, fn)` | `:84` | Comando simple (sin clave): `withTenant` + un `CommandTx`. |
| `idempotentCommand(actor, request, fn)` | `:93` | Igual, pero registra la clave de idempotencia en la misma transacción y hace replay si ya existía. |
| `cleanupExpiredIdempotencyKeys` / `cleanupExpiredRefreshTokens` | `:114`, `:134` | `DELETE` sin tenant que la política `expired_cleanup` limita a lo vencido; con advisory lock para que corra una sola instancia. Los dispara `IdempotencyCleanupService`. |
| `findLoginUser(email)` / `findRefreshToken(hash)` | `:153`, `:159` | Las **dos únicas** lecturas sin tenant: funciones SQL `SECURITY DEFINER` (`auth_find_user`, `auth_find_refresh_token`) que devuelven lo mínimo. Las usa el login/refresh, que todavía no saben la empresa. |
| `ping()` | `:165` | `select 1`. Lo usa `/health`. |

Otros archivos:

- `database.module.ts:9`: módulo global.
- `tenant-tx.ts`: los tipos `Db` y `TenantTx` (la transacción cruda). Solo los ve `src/db/`.
- `ids.ts:13` `newId()`: UUID v7 (ordenable por tiempo). Todo id lo genera el servidor.
- `pg-errors.ts` `isUniqueViolation(err, constraint)`: ¿el error (o su `cause`) es la violación de esa restricción única? Los controllers lo usan para traducir a 422/409 con código propio.

### 7.2 `CommandTx` (`command.ts`)

Lo único que ve el código de un comando. Envuelve la transacción y **garantiza que no se escribe sin auditar**.

| Miembro | Línea | Qué hace |
|---|---|---|
| `auditedEntity(table, name, secretColumns?)` | `:24` | Declara una entidad auditable: su tabla, su nombre en `audit_log` y las columnas que nunca se auditan (ej. `passwordHash`). Cada módulo crea las suyas (`supplierEntity`, `productEntity`…). |
| `select` | `:67` | Lecturas dentro del comando. |
| `insert(entity, values)` | `:72` | Inserta (el `id` lo pone quien llama con `newId()`), relee la fila y registra `create` en `audit_log`. |
| `update(entity, id, expectedVersion, changes)` | `:87` | `UPDATE … SET …, version = version + 1 WHERE id = $id AND version = $esperada`. Si no afecta filas: 404 si no existe, **409 `version-conflict` con `details.currentVersion`** si cambió. Audita `before` y `after`. |
| `delete(entity, id, expectedVersion)` | `:107` | Igual, para borrar (audita `delete`). |
| `removeChild(entity, id)` | `:120` | Borra una fila hija sin `version` (permiso de rol, sucursal de usuario). |
| `revokeRefreshTokens(userId)` | `:133` | Revoca los refresh tokens de un usuario (al desactivarlo). |
| `lockScope(scope)` | `:143` | Advisory lock por empresa y nombre, hasta el fin de la transacción: serializa comandos que comparten una regla entre filas (guarda de último admin, tope de listas de precios). |
| `nextNumber(series)` | `:148` | Próximo número legible (`PED-000001`) con contador bloqueado por fila. Todavía no lo usa ningún endpoint (llega con pedidos, BE-5). |

### 7.3 Idempotencia (`idempotency.ts`)

- `canonicalJson` (`:17`): JSON con claves ordenadas (mismo payload ⇒ mismo texto).
- `payloadHash(key, body)` (`:39`): HMAC-SHA256 con `IDEMPOTENCY_HMAC_KEY`. Se hashea `{ params, body }`.
- `claimKey` (`:58`): inserta la clave con `ON CONFLICT DO NOTHING`. Dos requests concurrentes con la misma clave: el segundo espera en el índice único y después hace replay. Otro payload: `IdempotencyKeyReusedError`.
- `completeKey` (`:96`): guarda el status y body de la respuesta antes del commit.
- TTL de 48 horas (`IDEMPOTENCY_TTL`, `:9`). `idempotency-cleanup.service.ts` borra las vencidas cada 15 minutos.

### 7.4 Paginación (`pagination.ts`)

- `offsetPage` (`:11`): orquesta el conteo y la ventana de una página `{ items, total, page, pageSize }`. Lo usan todos los listados de maestros y catálogo.
- `orderByWhitelist` (`:83`): arma el `ORDER BY` desde la lista blanca (cada campo permitido se mapea a una columna) y desempata por id.
- `cursorPage` (`:47`), `encodeCursor` / `decodeCursor` (`:28`, `:33`), `keysetAfter` (`:62`), `keysetOrder` (`:75`): paginación con cursor opaco para registros append-only. Hoy no los usa ningún endpoint; están para movimientos de stock y auditoría.

### 7.5 Contadores (`counters.ts`)

`nextNumber(tx, empresaId, series)` (`:21`): `INSERT … ON CONFLICT DO UPDATE … RETURNING`; la fila queda bloqueada hasta el commit, así que no hay huecos ni duplicados. Series: `PED REM OC REC VIA RCB`.

### 7.6 Persistencia de la sesión

- `auth-store.ts`, clase `AuthStore` (`:61`): intentos de login y bloqueo (`isLocked :79`, `registerLoginFailure :97`, `clearLoginFailures :116`), familias de refresh tokens (`startRefreshFamily :121`, `rotateRefreshToken :135` con detección de reuso, `revokeFamilyOf* :170/:177`), y la carga de datos de sesión (`loadPrincipal :190`, `loadSession :217`). `simulateLoginLookups :70` hace el mismo trabajo para un email inexistente, para que no se pueda adivinar qué emails existen midiendo tiempos.
- `refresh-tokens.ts`: `insertRefreshToken`, `revokeFamily`, `revokeUserRefreshTokens`; TTL de 30 días.

### 7.7 Esquema (`schema/`)

| Archivo | Tablas |
|---|---|
| `companies.ts`, `branches.ts` | `companies` (la empresa, con zona horaria), `branches` (sucursales). |
| `identity.ts` | `roles`, `role_permissions`, `users`, `user_branches`, `refresh_tokens`, `login_attempts`. |
| `idempotency-keys.ts`, `audit-log.ts`, `document-counters.ts` | Infraestructura de mutaciones. `audit_log` es append-only: los roles de la app solo pueden insertar y leer. |
| `masters.ts` | BE-2: `suppliers`, `vehicles`, `drivers`, `motivos`. |
| `catalog.ts` | BE-3: `price_lists`, `products`, `clients`. |
| `index.ts` | Reexporta todo (lo lee drizzle-kit para generar migraciones). |

Convenciones: `id uuid` primario, `empresa_id` en toda tabla de negocio, `unique(empresa_id, id)` (para claves foráneas compuestas), `version integer` en todo agregado editable, `created_at timestamptz`, texto vacío `''` en lugar de `NULL`, dinero `bigint` en centavos más `currency char(3)`.

---

## 8. Autenticación y permisos

`src/auth/`

- **`AuthController`** (`auth.controller.ts:25`), todo bajo `/api/auth` y **exento de idempotencia** (no pasa por el interceptor de comandos):
  - `POST /auth/login` (`:29`, público) → `AuthService.login`; deja la cookie de refresh.
  - `POST /auth/refresh` (`:42`, público) → exige `X-Requested-With` (defensa CSRF) y la cookie; rota el refresh token.
  - `POST /auth/logout` (`:65`, público) → revoca la familia de refresh; borra la cookie.
  - `GET /auth/session` (`:77`, solo sesión) → usuario, rol, permisos, sucursales y empresa.
- **`AuthService`** (`auth.service.ts:14`): `login :29` (misma respuesta y mismo tiempo para email inexistente, contraseña incorrecta, usuario inactivo o bloqueado), `refresh :60`, `logout :73`, `currentSession :82`.
- **`TokenService`** (`tokens.ts:28`): `issue :35` y `verify :50` del access token (JWT HS256, 15 minutos; claims `sub`, `emp`, `rol`, `ver`, `sid`). Funciones sueltas: `newRefreshToken :67` (32 bytes aleatorios), `refreshTokenHash :72` (lo único que se guarda), `bearerToken :77`.
- **`passwords.ts`**: `hashPassword :12` y `verifyPassword :20` (argon2id), `burnPasswordCheck :34` (gasta el mismo tiempo cuando no hay usuario).
- **`refresh-cookie.ts`**: la cookie `sdgpd_refresh` (`HttpOnly`, `SameSite=Strict`, `Path=/api/auth/refresh`).
- **`AuthGuard`** (`auth.guard.ts:38`): ver el paso 3 de la sección 2. También deja disponible el principal con `@CurrentPrincipal()` (`:94`) y revisa que, si el request trae `branchId`, esa sucursal esté habilitada para el usuario (403 `branch-not-enabled`).
- **Políticas de ruta** (`route-policy.ts`): `@RequirePermission(módulo, acción)` (`:116`), `@Public()` (`:120`), `@SessionOnly()` (`:123`). Las listas `PUBLIC_ROUTES` y `SESSION_ROUTES` (`:126`, `:132`) son las únicas rutas que pueden declararse así.
- **`RoutePolicyCheck`** (`route-policy.check.ts:163`): al arrancar recorre **todas** las rutas y hace fallar el arranque si alguna no declara política o usa `@Public`/`@SessionOnly` sin estar en la lista. Un endpoint nuevo no puede quedar abierto por olvido.
- **`default-roles.ts`**: `DEFAULT_ROLES` (`:13`), los 4 roles iniciales (Admin, Vendedor, Chofer, Deposito) con su matriz módulo × acción. Los usa el seed.

Módulos de la matriz: `analytics cash clients compras dashboard inventory logistics orders settings suppliers`. Acciones: `ver crear editar anular aprobar exportar forzar`.

---

## 9. Settings

`src/settings/` (módulo `settings` de la matriz; BE-1a/1b)

| Controller | Endpoints | Permiso |
|---|---|---|
| `UsersController` (`users.controller.ts:68`) | `GET /users` (`:71`), `POST /users` (`:101`), `PUT /users/:id` (`:133`) | `settings` ver / crear / editar |
| `RolesController` (`roles.controller.ts:30`) | `GET /roles` (`:33`), `PUT /roles/:id/permissions` (`:59`) | `settings` ver / editar |
| `BranchesController` (`branches.controller.ts:18`) | `GET /branches` (`:21`) | solo sesión: devuelve todas si el usuario tiene `settings.ver`, y si no, las habilitadas para él |

- `identity.queries.ts`: entidades auditadas (`userEntity` con `passwordHash` como secreto, `roleEntity`…), `toInstant` (`:18`, usado por **todos** los módulos para convertir `timestamptz` a ISO UTC), `toUsers`/`findUser`/`toRoles` (armado de DTO) y `assertAnAdminRemains` (`:91`): la **guarda de último admin**, que revierte el comando (422 `last-admin`) si dejaría a la empresa sin ningún usuario activo con `settings.editar`. Se usa junto con `tx.lockScope(IDENTITY_LOCK)` para que dos cambios concurrentes no la salteen.
- Cambiar el rol de un usuario o la matriz de un rol sube `permissions_version`: los access tokens viejos dejan de valer (el guard compara `ver`).

---

## 10. Maestros de BE-2

`src/masters/` (todos de alcance EMPRESA, con `version` y activación lógica). **Este es el patrón que copia BE-3.**

| Controller | Rutas | Permiso | Notas |
|---|---|---|---|
| `SuppliersController` (`suppliers.controller.ts:32`) | `GET /suppliers :36`, `GET /suppliers/:id :61`, `POST :70`, `PUT /:id :84` | `suppliers` | CUIT único por empresa comparado sin guiones (`cuit_digits`): 422 `cuit-duplicado`. |
| `VehiclesController` (`vehicles.controller.ts:40`) | `GET :44`, `GET /:id :69`, `POST :78`, `PUT /:id :91`, `POST /:id/activate :107`, `POST /:id/deactivate :113` | `logistics` | Patente normalizada y única: 422 `patente-duplicada`. `soloActivos` filtra el listado. |
| `DriversController` (`drivers.controller.ts:31`) | igual que vehículos | `logistics` | |
| `MotivosController` (`motivos.controller.ts:29`) | `GET /motivos :33` (catálogo entero, sin paginar), `PUT /motivos/:id :44` | ver: `logistics`; editar: `settings` | Los siembra el seed; `codigo` y `tipo` no se editan. |

- `masters.queries.ts`: entidades auditadas; `containsAny(texto, columnas)` (`:23`): condición `ILIKE '%texto%'` que **escapa** `% _ \`, así el texto del usuario nunca es un patrón (la usan también productos y clientes); `cuitDigits`; y los mapeos fila→DTO (`toSupplier`, `toVehicle`, `toDriver`, `toMotivo`).
- `default-motivos.ts`: `DEFAULT_MOTIVOS` (`:24`), los 18 motivos iniciales.
- `masters.module.ts`: agrupa los 4 controllers.

El patrón de un controller de maestro (cualquiera de estos):

```
list    → database.read + offsetPage + orderByWhitelist + containsAny      (GET /x)
get     → database.read, 404 si no está                                    (GET /x/:id)
create  → @Command tx; newId(); tx.insert(entidad, ...); 422 si unique     (POST /x)
update  → @Command tx; tx.update(entidad, id, version, cambios)            (PUT /x/:id)
toggle  → tx.update(entidad, id, version, { activo })                      (POST /x/:id/activate|deactivate)
```

---

## 11. Catálogo de BE-3

`src/catalog/` (módulo `CatalogModule`, registrado en `app.module.ts`). Productos, clientes y listas de precios.

> **Estado:** escrito sin base de datos en la máquina. Compila y pasa lint y los tests de contratos, pero las migraciones 0009/0010 y los tests de `test/catalog/` **no se corrieron todavía**.

### 11.1 Listas de precios (`price-lists.controller.ts`)

Una lista es **un porcentaje sobre el precio base** del producto, en basis points: `10000` = 100 % (Minorista), `9000` (Mayorista), `8000` (Distribuidor). No se borran (los clientes las referencian).

| Endpoint | Línea | Permiso | Qué hace |
|---|---|---|---|
| `GET /price-lists` | `:38` | `inventory.ver` | Todas, por nombre (máximo 50: catálogo de tamaño fijo, sin paginar). |
| `GET /price-lists/:id` | `:47` | `inventory.ver` | Una; 404 si no es de la empresa. |
| `POST /price-lists` | `:56` | `inventory.crear` | Alta. Toma `lockScope('price-lists')` para que el tope de 50 no se pase con altas concurrentes. 422 `price-list-limit` / `price-list-name-duplicado` (el índice único es sobre `lower(name)`). |
| `PUT /price-lists/:id` | `:76` | `inventory.editar` | Edición con `version`. |

Dónde se calcula un precio: **`applyPriceList(baseCents, percentBp)`** (`packages/contracts/src/price-lists.ts`): `base × bp / 10000`, half-up, con BigInt. Todavía no lo llama ningún endpoint; lo usará el cálculo de pedidos (BE-5) y la vista previa del frontend.

### 11.2 Productos (`products.controller.ts`)

Maestro de `InventoryItem`. **Sin stock ni lotes** (BE-4). Alícuota de IVA propia (`taxRateBp`, 2100 por defecto).

| Endpoint | Línea | Permiso | Qué hace |
|---|---|---|---|
| `GET /products` | `:48` | `inventory.ver` | Listado offset. Filtros `search` (SKU, nombre, código de barras), `status`, `category`, `supplierId`; orden por `sku`, `name`, `category`, `price`. |
| `GET /products/search` | `:79` | `inventory.ver` | **Búsqueda acotada de ADR-016** para selectores: `q`, `status`, `limit` (por defecto 20, máximo 50). Sin `total`. Está declarada **antes** de `/:id` para que "search" no se lea como un id. |
| `GET /products/:id` | `:92` | `inventory.ver` | Una; **no** filtra por estado. |
| `POST /products` | `:101` | `inventory.crear` | Alta. 422 `invalid-supplier` si el proveedor no es de la empresa; 422 `sku-duplicado`. |
| `PUT /products/:id` | `:131` | `inventory.editar` | Edición completa con `version` (el estado no se cambia acá). El SKU es editable. |
| `POST /products/:id/activate` · `/deactivate` | `:160`, `:166` | `inventory.editar` | Cambian `status` (`active`/`inactive`). |

Privados: `#assertSupplier` (`:178`), `#setStatus` (`:172`), `#read` (`:183`).

### 11.3 Clientes (`clients.controller.ts`)

Maestro de `ClientAccount` **sin `transactions` ni saldos** (llegan con la cuenta corriente, BE-9).

| Endpoint | Línea | Permiso | Qué hace |
|---|---|---|---|
| `GET /clients` | `:46` | `clients.ver` | Listado offset. Filtros `search` (razón social, fantasía, CUIT), `isActive`, `zone`, `priceListId`; orden por `clientName`, `cuit`, `zone`. |
| `GET /clients/search` | `:74` | `clients.ver` | Búsqueda acotada para el selector del pedido (`q`, `isActive`, `limit` ≤ 50). |
| `GET /clients/:id` | `:87` | `clients.ver` | Una; no filtra por estado (un pedido viejo puede resolver su cliente aunque esté inactivo). |
| `POST /clients` | `:96` | `clients.crear` | Alta. 422 `invalid-price-list` si la lista no es de la empresa. |
| `PUT /clients/:id` | `:107` | `clients.editar` | Edición **parcial** con `version`. `creditLimit` se guarda como centavos + moneda. |
| `POST /clients/:id/activate` · `/deactivate` | `:123`, `:129` | `clients.editar` | Cambian `isActive`. |

### 11.4 Archivos de apoyo

- `catalog.queries.ts`: `priceListEntity`/`productEntity`/`clientEntity` (auditoría), `toMoney` (`:13`), `toPriceList` (`:17`), `toProduct` (`:21`), `toClient` (`:40`).
- `default-price-lists.ts`: `DEFAULT_PRICE_LISTS` (`:10`), las 3 listas del seed.
- `catalog.module.ts`: agrupa los 3 controllers.

---

## 12. Health

`src/health/health.controller.ts:8`: `GET /api/health` (`:12`, público). Llama a `Database.ping()`; si la base no contesta, 503 `service-unavailable`. Es la única ruta operativa pública.

---

## 13. Contratos

`packages/contracts/src/` (paquete `@sdgpd/contracts`, importado por backend y frontend). Cada archivo exporta **el schema Zod, el tipo inferido y los códigos de error** de un recurso.

| Archivo | Contenido |
|---|---|
| `id.ts` | `idSchema` (UUID), `versionSchema` (entero ≥ 1). |
| `money.ts` | `moneySchema` (`{ amount: entero en centavos, currency }`), `currencySchema`. |
| `time.ts` | `instantSchema` (ISO 8601 UTC), fechas `yyyy-MM-dd`. |
| `error.ts` | `errorBodySchema` `{ code, message, details? }` y los códigos transversales. |
| `pagination.ts` | `offsetPageSchema`, `cursorPageSchema`, `MAX_PAGE_SIZE = 100`. |
| `query.ts` | `offsetListQuerySchema` / `cursorListQuerySchema`: arman la **lista blanca** de orden y filtros de un recurso; son `strict` (un parámetro de más es 400 `invalid-query`). |
| `auth.ts`, `users.ts`, `branches.ts`, `health.ts` | Sesión, usuarios, roles, sucursales, health. `MODULES` y `ACTIONS` de la matriz. |
| `suppliers.ts`, `vehicles.ts`, `drivers.ts`, `motivos.ts` | BE-2. `SEARCH_MAX_LENGTH` (100), `normalizePatente`, `versionRequestSchema` (`{ version }` de activate/deactivate). |
| `price-lists.ts`, `products.ts`, `clients.ts` | BE-3. `applyPriceList`, `DEFAULT_TAX_RATE_BP`, `MAX_SEARCH_LIMIT`, `productSearchQuerySchema`, `clientSearchQuerySchema`, y los códigos `sku-duplicado`, `invalid-supplier`, `invalid-price-list`, `price-list-name-duplicado`, `price-list-limit`. |
| `index.ts` | Reexporta todo. |

Tests de contratos (no necesitan base): `packages/contracts/test/` (`contracts.test.ts`, `auth.test.ts`, `query.test.ts`, `masters.test.ts`, `catalog.test.ts`).

---

## 14. Migraciones

`drizzle/` — SQL numerado que se aplica **en orden** y **una sola vez** (el runner guarda un hash de cada una: si una ya aplicada cambia, falla).

| Migración | Qué hace |
|---|---|
| `0000_companies_branches` / `0001_rls_*` | Empresas y sucursales; su RLS. |
| `0002_mutations_infra` / `0003_rls_*` | `idempotency_keys`, `audit_log`, `document_counters`; su RLS. |
| `0004_identity` / `0005_rls_identity` | Usuarios, roles, permisos, refresh tokens e intentos de login; la 0005 trae su RLS y las funciones `SECURITY DEFINER`. |
| `0006_refresh_tokens_cleanup` | Política para la limpieza de refresh tokens vencidos. |
| `0007_masters` / `0008_rls_masters` | BE-2. |
| `0009_catalog` / `0010_rls_catalog` | **BE-3:** `price_lists`, `products`, `clients` y su RLS forzado. |

Reglas: se generan con `npm run db:generate -w @sdgpd/backend` (drizzle-kit, solo `generate`; **`push` está prohibido**); hay que sacarle `"public".` al SQL; la RLS va **en una migración aparte, escrita a mano**; una migración no puede nombrar el schema, el rol ni cambiar `search_path` (el runner lo rechaza). `meta/` tiene el diario (`_journal.json`) y las fotos del esquema de drizzle-kit.

---

## 15. Scripts de base

`scripts/db/` — corren con Node sin compilar (`npm run db:*`), nunca imprimen contraseñas.

| Script | Qué hace |
|---|---|
| `setup.ts` (`main :59`) | Como `postgres`: crea roles (`sdgpd_migrator`, `sdgpd_app`, `sdgpd_app_test`), schemas (`sdgpd`, `sdgpd_test`), privilegios, y genera los secretos de `.env`. Con `-- --secrets-only` solo genera secretos, sin conectarse. |
| `migrate.ts` (`main :92`) | Como migrador: aplica `drizzle/*.sql` a los dos schemas (`migrateSchema :54`), valida cada archivo (`loadMigrations :35`), y reaplica el endurecimiento (audit_log append-only, funciones definer). |
| `seed-dev.ts` | Como `sdgpd_app` sobre `sdgpd` (se niega con otra conexión): 2 empresas, sucursales del mock, 4 roles, un admin por empresa, los 18 motivos y **las 3 listas de precios** (BE-3). Idempotente: solo agrega lo que falta. Las credenciales quedan en `.env` (`SEED_*`). |
| `sql.ts` | `npm run db:sql -- <rol> [--tenant <uuid> [--commit]] "<sql>"`: SQL a mano sin psql; con `--tenant` corre en una transacción y hace rollback salvo `--commit`. |
| `lib.ts` | Utilidades: roles y schemas (`SCHEMAS`, `ROLES`), conexión (`connectAs`, `connectAdmin`), `.env` (`readEnvFile`, `writeEnvValues`), secretos (`ensureAppSecrets`), endurecimiento (`enforceAppendOnly :40`, `hardenDefinerFunctions :58`), `pgErrorText`. |
| `demo-ids.ts` / `demo-branches.ts` | Ids fijos de la empresa demo y de sus 4 sucursales (los mismos que el mock del frontend) y su migración si ya existían con otros ids. |

---

## 16. Tests

`test/` — corren con Vitest contra **`sdgpd_test`**, como `sdgpd_app_test`; el `globalSetup` (`test/setup/guard.ts`) se niega a arrancar con otra conexión. Un archivo a la vez (la base es remota). **Necesitan `BackEnd/.env` con `DATABASE_URL_TEST`.**

| Carpeta | Qué prueba |
|---|---|
| `test/db/` | `catalog.test.ts` (enumera las tablas desde el catálogo de Postgres: toda tabla de negocio tiene `empresa_id`, RLS forzado y política), `isolation.test.ts`, `definer.test.ts`, `idempotency*.test.ts`, `mutations.test.ts`, `pagination.test.ts`. |
| `test/auth/` | `auth.test.ts` (login, refresh, logout), `permissions.test.ts`, `be1b-backend.test.ts`. |
| `test/http/` | `error-filter.test.ts`, `health.test.ts`. |
| `test/config/` | `config.test.ts`. |
| `test/masters/` | `masters.test.ts`: BE-2 de punta a punta. |
| `test/catalog/` | `catalog.test.ts`: BE-3 de punta a punta (listas, productos, clientes, aislamiento entre empresas, permisos, búsqueda acotada). |
| `test/support/` | `auth-app.ts` (levanta `AppModule` real; `createFixtureCompany` crea una empresa con un admin y un usuario limitado; helpers `get`, `send`, `loginOk`), `db.ts` (`testConfig`, `rawTestClient`), `tenants.ts` (`createTestCompany`, **`removeTestCompany`**: borra los datos de la empresa de prueba en orden de claves foráneas; si agregás una tabla, agregala acá), `probe-app.ts`. |

---

## 17. Receta para un recurso nuevo

1. **Contrato** en `packages/contracts/src/<recurso>.ts` (schema de lectura, de alta, de edición con `version`, `ListSpec` con lista blanca, códigos de error) + exportarlo en `index.ts` + test en `packages/contracts/test/`.
2. **Tabla** en `src/db/schema/<modulo>.ts` (con `empresa_id`, `unique(empresa_id, id)`, `version`) y exportarla en `schema/index.ts`.
3. `npm run db:generate -w @sdgpd/backend --name <x>`; revisar el SQL y sacar `"public".`. Después `drizzle-kit generate --custom --name rls_<x>` y escribir el RLS forzado a mano (copiar `0010_rls_catalog.sql`).
4. **Controller** con `@RequirePermission` en cada ruta (copiar `products.controller.ts`), `<x>.queries.ts` con `auditedEntity` y el mapeo fila→DTO, y registrar el controller en un módulo importado por `AppModule`.
5. **Seed** si hace falta (`scripts/db/seed-dev.ts`) y **limpieza de tests** (`test/support/tenants.ts`).
6. **Tests de integración** en `test/<modulo>/`: alta, edición con `version` vieja (409), regla única (422), aislamiento (404 desde otra empresa), permiso (403).
7. Desde la raíz: `npm run typecheck`, `npm run lint`, `npm run build`, `npm test`.

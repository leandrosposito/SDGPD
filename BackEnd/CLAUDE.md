# CLAUDE.md (BackEnd)

Guía para Claude Code al trabajar en `BackEnd/`.

## Qué es esto

El backend de SDGPD: Node LTS + TypeScript + NestJS + PostgreSQL, multi-tenant con `empresa_id` y RLS, en el mismo monorepo que `FrontEnd/` (ADR-BE-001).

**BE-0a está hecha** (2026-10-08): esqueleto NestJS, `packages/contracts` base, Postgres en Supabase con RLS forzado (`companies`, `branches`) y suites de aislamiento. **BE-0b está hecha** (2026-10-09): `CommandInterceptor` (toda mutación es una transacción; POST exige `Idempotency-Key`), `CommandTx` (escrituras siempre auditadas, `version`, `nextNumber`), `audit_log` append-only, contadores por serie y helpers de paginación con listas blancas. **BE-1a está hecha** (2026-10-09): usuarios, roles y matriz módulo × acción, sucursales habilitadas, `/auth/*` (JWT de 15 min + refresh rotativo en cookie), guard global que llama a `bindActor`, permiso por endpoint (una ruta sin política hace fallar el arranque), gestión de usuarios y roles, y seed de desarrollo. **BE-1b está hecha** (2026-10-09): prefijo global `/api`, HMAC de idempotencia (`IDEMPOTENCY_HMAC_KEY`), guarda de último admin, limpieza de refresh tokens, ids fijos de la empresa demo; el frontend se conecta a auth, sesión, usuarios, roles y sucursales. **BE-2, parte backend, escrita (2026-11-24):** proveedores, vehículos, choferes y motivos (`src/masters/`, migraciones 0007 y 0008, contratos en `packages/contracts`); typecheck, lint, build y tests de contratos pasan, y las migraciones se probaron en un Postgres descartable, pero **sus tests contra `sdgpd_test` (`test/masters/`) todavía no corrieron** (falta el `.env` de Supabase en esta máquina) y **el frontend sigue en mock** para estos cuatro. **BE-3, parte backend, escrita (2026-11-25):** productos (`taxRateBp` 2100 por defecto, SKU único por empresa), clientes (sin `transactions` ni saldos) y listas de precios (porcentaje en basis points sobre el precio base); `src/catalog/`, migraciones 0009 y 0010, contratos en `packages/contracts`, seed de las 3 listas y tests en `test/catalog/`. Se escribió **sin base de datos en la máquina**: typecheck, lint, build y tests de contratos pasan, pero **las migraciones 0009/0010 no se aplicaron y `test/catalog/` no corrió**; hay que correr `db:migrate`, `db:seed-dev` y `npm test` en cuanto exista el `.env`. El frontend sigue en mock para estos recursos. Lo que sigue es cerrar BE-2 y BE-3 (correr los tests y conectar el frontend) y después **BE-4**.

**Decisiones de BE-3 tomadas al implementar (sin consulta, PROTOCOLO regla 2.9), para revisar:**
1. **Lista de precios = `percentBp`** (`10000` = 100 %): Minorista 10000, Mayorista 9000, Distribuidor 8000. Nombre único por empresa sin distinguir mayúsculas; sin borrado ni baja (los clientes las referencian); tope de 50 por empresa. `applyPriceList` (en `contracts`) es la única cuenta de precio, half-up con BigInt.
2. **Cliente sin saldos:** `totalDebit`, `totalCredit`, `currentBalance`, `daysOverdue` y `status` (`al-dia`/`con-deuda`) **no están en el DTO**: se derivan de movimientos de cuenta (BE-9). El frontend tendrá que dejar de mostrarlos o traerlos aparte hasta entonces. `priceListId` reemplaza al texto `priceList`; `creditLimit` es `Money`. El CUIT de cliente **no** es único (una cadena puede repetirlo).
3. **Producto sin stock, lotes ni márgenes:** `wholesaleMargin`/`distributorMargin`/`retailMargin` se reemplazan por las listas de precios; stock y lotes son de BE-4. `cost` y `price` son `Money` en la misma moneda (`currency char(3)` por producto). El SKU se normaliza a mayúsculas (`^[A-Z0-9][A-Z0-9._-]*$`) y es editable.
4. **Permisos:** productos y listas de precios viven en el módulo `inventory` (ver/crear/editar); clientes en `clients`. Consecuencia: quien arma un cliente necesita además `inventory.ver` para leer las listas de precios.
5. **Búsqueda acotada de ADR-016:** `GET /products/search` y `GET /clients/search` (`q`, `status` o `isActive`, `limit` hasta 50, por defecto 20), sin `total`. Los listados (`GET /products`, `GET /clients`) son offset con lista blanca. Los filtros se llaman como el campo (`status`, `isActive`).
6. **Estado:** `status: 'active'|'inactive'` en productos e `isActive` en clientes, con `POST /{id}/activate` y `/deactivate` como en BE-2; el `PUT` no cambia el estado.
7. **El seed solo siembra las 3 listas de precios**, no productos ni clientes de ejemplo (un producto necesita proveedor y no se siembran proveedores).
8. **Errores nuevos (422):** `sku-duplicado`, `invalid-supplier`, `invalid-price-list`, `price-list-name-duplicado`, `price-list-limit`.
9. **Búsqueda por texto sin índice trigram:** `ilike '%x%'` recorre las filas de la empresa. Está bien para miles de productos; con decenas de miles habrá que sumar `pg_trgm` (requiere una extensión).

Estructura: `docs/ARQUITECTURA.md`. Entorno: `docs/SETUP_SUPABASE.md`. Mapa del código: `docs/GUIA_CODIGO.md`.

## Comandos (desde la raíz del repo, con `-w @sdgpd/backend`)

- `npm ci`: instala los workspaces (`BackEnd` y `packages/*`). El lockfile está en la raíz.
- `npm run typecheck | lint | test | build`: en la raíz corren en todos los workspaces; con `-w @sdgpd/backend`, solo en el backend.
- `npm run start -w @sdgpd/backend`: levanta `dist/main.js` con `BackEnd/.env`.
- `npm run db:setup -w @sdgpd/backend`: roles, schemas, privilegios y `JWT_SECRET`. Es idempotente y corre como `postgres`. Con `-- --secrets-only`, solo genera los secretos que faltan en `.env`, sin conectarse.
- `npm run db:seed-dev -w @sdgpd/backend`: seed de desarrollo, solo contra `sdgpd` (2 empresas, sucursales del mock, 4 roles, un admin por empresa, motivos y las 3 listas de precios). Idempotente. Las credenciales quedan en `BackEnd/.env` (`SEED_*`).
- `npm run db:migrate -w @sdgpd/backend [-- sdgpd|sdgpd_test]`: migraciones, como `sdgpd_migrator`.
- `npm run db:generate -w @sdgpd/backend`: `drizzle-kit generate`. Después hay que revisar el SQL y sacar `"public".`. **`drizzle-kit push` está prohibido.**
- `npm run db:sql -w @sdgpd/backend -- <migrator|app|app_test> [--tenant <uuid> [--commit]] "<sql>" ...`: SQL a mano, sin psql.

Los tests corren contra `sdgpd_test` como `sdgpd_app_test`, y se niegan a arrancar con otra conexión.

## Qué leer antes de tocar algo

1. `BackEnd/docs/README.md`: los 11 ADRs, la trazabilidad de las 26 decisiones, los hallazgos y el plan de tandas BE-0 a BE-10.
2. Los ADRs `BackEnd/docs/adr/ADR-BE-0NN-*.md` que aplica la tanda (el plan dice cuáles). **Leé también sus secciones "Objeciones"**: están todas resueltas (2026-10-08), y cada resolución cambia algo del texto original del ADR. Ninguna bloquea ya el plan.
3. `docs/PROTOCOLO.md`: el proceso de trabajo (fases, gates, merge) vale también para el backend. Los gates propios de una tanda de backend están en ADR-BE-001.
4. Para la evidencia de cualquier decisión: `BackEnd/docs/auditoria-previa/` (auditoría del 2026-10-07; empezá por `00_RESUMEN.md`).

## Invariantes (no se reabren sin un ADR nuevo)

- El tenant sale de la sesión: **ningún request lleva `empresaId`** (ADR-BE-002).
- Ids UUID v7 generados por el servidor (ADR-BE-004).
- Dinero en centavos enteros más moneda; no hay floats en el contrato (ADR-BE-006).
- Rechazos en 4xx con `{code, message, details?}` (ADR-BE-004).
- Un comando es una transacción, con sus efectos cruzados (ADR-BE-005).
- El actor sale de la sesión (ADR-BE-003).
- Toda ruta declara su política de acceso (`@RequirePermission`, `@SessionOnly` o `@Public`), o la app no arranca (ADR-BE-003, sub-decisiones 6 y 16).
- Sin tenant, `users` y `refresh_tokens` solo se leen por las dos funciones `SECURITY DEFINER` (ADR-BE-002, sub-decisiones 16 a 18).
- Postgres es la única infraestructura obligatoria **hasta BE-6 inclusive**; desde BE-7 se suma un object storage S3-compatible, solo en producción (ADR-BE-001 §Decisión 2, ADR-BE-011 §Storage).

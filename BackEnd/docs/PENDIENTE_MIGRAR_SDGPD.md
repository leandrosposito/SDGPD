# Pendiente: migrar el schema `sdgpd` (desarrollo)

**Estado (2026-11-25):** `sdgpd_test` está al día (migraciones `0000` a `0021`) y todo lo probado pasa. `sdgpd` solo tiene aplicadas `0000` a `0010`. El entorno bloqueó migrarlo sin una regla de permiso explícita del usuario.

Migraciones que faltan en `sdgpd` (en `BackEnd/drizzle/`):

| Migración | Contenido |
|---|---|
| `0011_stock`, `0012_rls_stock` | BE-4: saldos, lotes, kardex (append-only), ajustes, reposición |
| `0013_fk_indexes` | índices de FK que faltaban (`audit_log.user`, `clients.price_list`, `drivers.usuario`, `products.supplier`, `user_branches.branch`, `users.role`) |
| `0014_rls_initplan` | RLS con `(select current_setting(...))` en las políticas existentes |
| `0015_orders`, `0016_rls_orders` | BE-5: pedidos, líneas, historial |
| `0017_deliveries`, `0018_rls_deliveries` | BE-6: entregas, remitos, devoluciones, reservas por línea |
| `0019_order_lines_version` | BE-6: `version` en `order_lines` |
| `0020_trips`, `0021_rls_trips` | BE-7: viajes, paradas, asignaciones, overrides, posiciones, POD y archivos |

`db:migrate` aplica solo las que faltan, en orden, y vuelve a revocar UPDATE/DELETE sobre las tablas append-only (`audit_log`, `inventory_movements`).

## Comandos, desde la raíz del repo y en este orden

1. `npm run db:migrate -w @sdgpd/backend -- sdgpd`: aplica 0011 hasta la última (`ls BackEnd/drizzle/*.sql`).
2. `npm run db:seed-dev -w @sdgpd/backend`: idempotente; siembra las 3 listas de precios y los motivos en las empresas demo.
3. `npm run db:sql -w @sdgpd/backend -- app "select policyname, tablename from pg_policies where schemaname = 'sdgpd' and (qual ~ 'current_setting' and qual !~* 'select \(?nullif' or with_check ~ 'current_setting' and with_check !~* 'select \(?nullif')"`: tiene que devolver 0 filas (ninguna política sin el `(select ...)`). Ya verificado en `sdgpd_test`.
4. `npx vitest run test/db/catalog.test.ts` (en `BackEnd/`): hoy falla 2 tests solo porque `sdgpd` no tiene las tablas nuevas (mismas tablas en los dos schemas; privilegios append-only de `inventory_movements`). Con el paso 1 tienen que pasar.

## Después

- El backend (`npm run start -w @sdgpd/backend`) ya sirve `/api/stock`, `/api/replenishment-requests`, `/api/orders`, `/api/deliveries` y `/api/delivery-notes`, `/api/trips`, `/api/uploads` y `/api/files`; el frontend puede conectar. Los archivos se guardan en el bucket privado `sdpi-files` de Supabase Storage.
- Cada tanda nueva agrega migraciones: repetir el paso 1 al cerrarla y actualizar esta tabla.

# SDPI — Sistema de Gestión para INNOV

Sistema privado de gestión de INNOV para clientes, oportunidades, presupuestos, contratos, proyectos, tareas, documentos y finanzas. El sistema real requiere iniciar sesión. La demo pública usa exclusivamente datos ficticios y no debe recibir información real.

**Stack:** TypeScript · React 19 · NestJS · PostgreSQL · Drizzle ORM · Zod · TanStack Query · Zustand · Vitest

## Qué tiene

- **Gestión de INNOV:** clientes y CRM, oportunidades, presupuestos, contratos, proyectos, finanzas, tareas, documentos, reportes y configuración.
- **Multi-empresa (multi-tenant):** cada distribuidora ve solo sus datos, con Row-Level Security en PostgreSQL y suites de tests que verifican el aislamiento.
- **Autenticación:** JWT con refresh token rotativo, usuarios, roles y matriz de permisos, y un guard global en la API.
- **Contrato de API compartido:** los schemas de Zod en `packages/contracts` los usan el backend y el frontend, así los dos validan lo mismo.
- **Frontend:** React 19 con TanStack Query y Zustand, formularios validados con Zod, paginación y exportación del lado del servidor, y code-splitting por ruta.
- **Robustez del backend:** idempotencia con HMAC, control de versión para escrituras concurrentes, auditoría y paginación.
- **27 decisiones de arquitectura documentadas (ADR):** 11 del backend y 16 del frontend.

## Demo pública

https://innov-sgpi-demo.innov-company10.workers.dev

La demo permite recorrer la interfaz con datos simulados; no tiene acceso a Supabase ni al backend real. Para publicarla, `npm run deploy:demo -w distribuidoragestion` compila y publica el Worker en modo demo, sin binding a la API privada.

## Preparación de producción en Cloudflare

La arquitectura separa el frontend público de la API privada: `innov-sdpi` reenvía `/api/*` mediante un service binding a `innov-sdpi-api`, que no expone una URL pública `workers.dev`. PostgreSQL y el almacenamiento de archivos usan Supabase; la API se conecta a PostgreSQL mediante Hyperdrive.

**Preparación remota completada:** se aplicaron las 26 migraciones locales (hasta `0025_rls_innov_conversions`) en `sdgpd` y `sdgpd_test`; existe el bucket privado `sdpi-files` en Supabase Storage; la Edge Function `password-hasher` está desplegada y verificada; y Hyperdrive `innov-sdpi-supabase-db` usa el rol restringido `sdgpd_app`, tiene un límite de 10 conexiones y la caché SQL desactivada. La API está configurada para ejecutarse en `aws:us-east-1`.

**No se desplegaron los Workers de la aplicación.** La base de producción todavía no tiene empresa, sucursal ni usuario administrador. El proyecto no implementa un alta inicial de producción segura ni un registro público; por eso no se debe publicar una aplicación sin una forma controlada de crear el primer administrador. `db:seed-dev` crea datos de demostración y no debe usarse en producción.

Para terminar el despliegue:

1. Completar `INITIAL_*` en `BackEnd/.env` con los datos reales de empresa, sucursal y administrador. Guarda la contraseña inicial en un gestor y ejecuta el comando desde la máquina local: `npm run db:bootstrap-production -w @sdgpd/backend -- --confirm-production`. El comando aborta si la base no está vacía y borra la contraseña del `.env` al completarse; no uses `db:seed-dev` en producción.
2. Cargar en Cloudflare los secretos `JWT_SECRET`, `IDEMPOTENCY_HMAC_KEY`, `SUPABASE_SECRET_KEY` y `PASSWORD_HASHER_HMAC_KEY` (el mismo valor configurado en la Edge Function).
3. Desplegar primero la API (`npm --prefix CloudflareApi run deploy`), verificar autenticación, permisos y solicitudes representativas, y medir el CPU. Luego desplegar el frontend (`npm run deploy:real -w distribuidoragestion`).

No guardar contraseñas, claves HMAC ni tokens en el repositorio ni compartirlos por chat. El plan Free de Supabase incluye 1 GB de almacenamiento de archivos; la capacidad es limitada y cualquier cambio a un plan pago debe revisarse antes. No se habilita R2.

**Límites gratuitos:** Workers Free permite 10 ms de CPU por solicitud. La API aún no se probó en producción y se debe medir antes de habilitar tráfico real; si supera ese límite, habrá que reducir el trabajo por solicitud o revisar el plan antes de abrir el sistema. Hyperdrive tiene la caché desactivada para que lecturas sensibles (autenticación, permisos y datos por empresa) siempre consulten PostgreSQL. Supabase Free incluye 1 GB de archivos. No se habilitó R2 ni se cambió a un plan pago.

## Estado

En desarrollo activo:

- **Backend:** base de datos con RLS, autenticación, usuarios, roles y sucursales.
- **Frontend:** en desarrollo sigue en mock salvo que se configure `VITE_HTTP_SERVICES`. En los builds de producción se conectan por HTTP todos los servicios que el backend declara disponibles; las pantallas sin endpoints conectados (por ejemplo dashboard, compras, caja y viajes) siguen usando mocks y necesitan su integración antes de considerar SDPI un sistema real completo.
- **Producción:** la base, el bucket, la función de contraseñas y Hyperdrive están preparados, pero los Workers de la aplicación no están desplegados. Falta definir el bootstrap seguro de empresa/sucursal/primer administrador y medir el límite de CPU. La demo pública no reemplaza el sistema protegido.

El plan de tandas del backend está en [`BackEnd/docs/README.md`](BackEnd/docs/README.md).

## Estructura

```
BackEnd/              API en NestJS + PostgreSQL (Drizzle ORM)
FrontEnd/             aplicación React (Vite)
packages/contracts/   contrato HTTP compartido (Zod)
docs/                 documentación transversal (protocolo de trabajo)
Documentacion/        visión de producto y especificación funcional del negocio
```

## Cómo correrlo

Requiere Node.js 24.

```bash
npm ci                                  # una sola vez, en la raíz
npm run dev:real -w distribuidoragestion  # frontend real (proxy a Nest en :3000)
npm run dev:demo -w distribuidoragestion  # demo aislada, solo datos mock
npm run start -w @sdgpd/backend         # backend, rutas bajo /api
npm test                                # tests de todos los workspaces
```

El modo `dev:real` requiere `FrontEnd/.env.local` con `VITE_HTTP_SERVICES` configurado y el backend levantado. No guarda datos mock en el proyecto real. La demo corre separada en otro puerto y no llama al backend.

Configurar la base de datos: [`BackEnd/docs/SETUP_SUPABASE.md`](BackEnd/docs/SETUP_SUPABASE.md).

## Documentación

- Arquitectura del frontend: [`FrontEnd/docs/ARQUITECTURA.md`](FrontEnd/docs/ARQUITECTURA.md)
- Decisiones del frontend: [`FrontEnd/docs/adr/`](FrontEnd/docs/adr/)
- Decisiones del backend: [`BackEnd/docs/adr/`](BackEnd/docs/adr/)
- Protocolo de trabajo: [`docs/PROTOCOLO.md`](docs/PROTOCOLO.md)
- Negocio y dominio: [`Documentacion/README.md`](Documentacion/README.md)

---

Desarrollado por [Leandro Sposito](https://www.linkedin.com/in/leandrosposito).

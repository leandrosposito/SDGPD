# INNOV Company — Guía Integral de Operación, Arquitectura y Despliegue (Sprint 03)

## 1. Arquitectura del Monorepo
- **`packages/contracts/` (`@sdgpd/contracts`)**: Esquemas Zod y tipos compartidos entre Frontend y Backend.
- **`FrontEnd/` (`distribuidoragestion`)**: React 19 + TypeScript (`verbatimModuleSyntax`), Vite 8, TanStack Query, Zustand, Zod 4, CSS tokens en `src/styles/variables.css`.
  - Módulos activos: `Dashboard`, `Clientes y CRM`, `Oportunidades`, `Presupuestos`, `Contratos`, `Proyectos`, `Finanzas y Caja`, `Tareas`, `Documentos`, `Reportes`, `Configuración`, `Buscador Global (Ctrl+K)`.
  - Capa de comunicación única (`httpClient` + `serviceModes.ts`): soporta modo local (`VITE_API_MODE=mock`) o modo conectado (`VITE_HTTP_SERVICES=auth,session,users,roles,branches,clients,innov`).
- **`BackEnd/` (`@sdgpd/backend`)**: NestJS + Drizzle ORM + PostgreSQL exclusivamente en Supabase. Docker Compose no levanta una base local: conecta a Supabase por el pooler de sesión.
  - Aislamiento multiempresa estricto: `Database.read(actor.empresaId, ...)` y `Database.command(actor, ...)` fijan `app.empresa_id` por transacción y todas las tablas poseen **Row-Level Security forzado** (`FORCE ROW LEVEL SECURITY`).
  - Todas las escrituras pasan por `CommandTx` y generan trazabilidad automática en `audit_log`.

---

## 2. Variables de Entorno

### Frontend (`FrontEnd/.env` — plantilla en `FrontEnd/.env.example`)
- `VITE_API_MODE`: `mock` (uso local Día 1 con `localStorage`) o `http`.
- `VITE_API_BASE_URL`: `/api` (en desarrollo usa proxy Vite; en Docker usa Nginx `/api/` → `backend:3000`).
- `VITE_HTTP_SERVICES`: lista separada por comas para modo mixto/conectado (ejemplo: `auth,session,users,roles,branches,clients,innov`).
- `VITE_API_DEBUG`: `false` (`true` para trazas de red en consola).

### Backend (`BackEnd/.env` — plantilla en `BackEnd/.env.example`)
- `PORT`: `3000`
- `DATABASE_URL`: URL PostgreSQL **sin parámetros `ssl`/`sslmode`** (el certificado se verifica mediante `DATABASE_CA_CERT`).
- `DATABASE_CA_CERT`: ruta local al archivo `.crt` de la CA de PostgreSQL / Supabase.
- `JWT_SECRET`: clave base64url de al menos 32 bytes.
- `IDEMPOTENCY_HMAC_KEY`: clave base64url de al menos 32 bytes.
- `SUPABASE_URL`: URL HTTPS del proyecto Supabase.
- `SUPABASE_SECRET_KEY`: clave `sb_secret_...` solo para el backend; nunca en el frontend ni en el repositorio.
- `SUPABASE_STORAGE_BUCKET`: bucket privado `sdpi-files`.
- **Opcionales (integraciones desacopladas):**
  - SMTP: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.

---

## 3. Ejecución Local

```powershell
cd C:\Users\leand\OneDrive\Desktop\Innov\Clientes\Innov\Proyecto\SDGPD
npm install

# Desarrollo Frontend (Día 1 localStorage)
npm run dev -w distribuidoragestion

# Verificaciones Frontend
npm run typecheck -w distribuidoragestion
npm run lint -w distribuidoragestion
npm run build -w distribuidoragestion
npm test -w distribuidoragestion
```

### Backend y Base de Datos
```powershell
npm run db:migrate -w @sdgpd/backend
npm run db:seed-dev -w @sdgpd/backend
npm run typecheck -w @sdgpd/backend
npm run lint -w @sdgpd/backend
npm test -w @sdgpd/backend
npm run start -w @sdgpd/backend
```

---

## 4. Ejecución con Docker Compose y base Supabase
Docker Compose solo levanta la API y el frontend; no crea ni mantiene otra base de datos. El backend se conecta a PostgreSQL de Supabase mediante el pooler de sesión (puerto 5432).

1. Configurar Supabase siguiendo [`BackEnd/docs/SETUP_SUPABASE.md`](../BackEnd/docs/SETUP_SUPABASE.md), con el `DATABASE_URL` generado para `sdgpd_app` en `BackEnd/.env`.
2. Definir `SUPABASE_CA_CERT` en PowerShell con la ruta local al certificado CA descargado de Supabase. Compose lo monta en modo solo lectura en el contenedor; no copies el certificado al repositorio.
3. Aplicar las migraciones explícitamente desde el host, con las credenciales de migrador configuradas:
```powershell
npm run db:migrate -w @sdgpd/backend
```
4. Construir y levantar los servicios de aplicación:
```powershell
$env:SUPABASE_CA_CERT = 'C:\ruta\fuera-del-repo\supabase-ca.crt'
docker compose up -d --build
```
5. Verificar salud:
   - Frontend: `http://localhost:8080`
   - Backend Healthcheck: `http://localhost:3000/api/health`

---

## 5. Migraciones Drizzle ORM y RLS
Las migraciones INNOV agregadas en `BackEnd/drizzle/`:
- `0022_innov_core.sql`: 12 tablas `innov_*` (`company_profiles`, `client_crm_profiles`, `opportunities`, `quotes`, `contracts`, `projects`, `tasks`, `documents`, `finance_accounts`, `finance_transactions`, `finance_receivables`, `finance_closings`).
- `0023_rls_innov.sql`: políticas `tenant_isolation` con `ENABLE` y `FORCE ROW LEVEL SECURITY`.
- `0024_innov_conversions.sql` y `0025_rls_innov_conversions.sql`: tabla `innov_finance_conversions` con aislamiento RLS.

---

## 6. Backups, Restauración y Migración `localStorage` → PostgreSQL
1. **Resguardo JSON v3** (Configuración → `BackupWidget`):
   - Exporta todos los módulos (clientes, CRM, oportunidades, presupuestos, contratos, proyectos, tareas, documentos, cuentas, movimientos, conversiones, cuentas por cobrar, cierres y preferencias).
   - Compatible hacia atrás con backups `v1` y `v2` mediante validación estricta Zod (`backupSchema.ts`).
2. **Migración controlada a PostgreSQL (`POST /api/innov/migrate-local`)**:
   - Descarga automáticamente un JSON preventivo antes de enviar datos.
   - Verifica IDs existentes en el servidor para evitar duplicados en reintentos.
   - Preserva los IDs originales y relaciones (`clientId`, `quoteId`, `contractId`, `projectId`, `accountId`).
   - **Nunca borra `localStorage` automáticamente** hasta validar los registros en PostgreSQL.
3. **Backup y restauración de PostgreSQL**:
   - Backup lógico: `pg_dump "$DATABASE_URL" --format=custom --file=innov_backup.dump`
   - Restauración: `pg_restore --clean --if-exists --dbname="$DATABASE_URL" innov_backup.dump`

---

## 7. Usuarios, Roles y Seguridad
- Autenticación JWT con `refresh tokens` rotativos en cookies `HttpOnly` y serialización multi-pestaña (`navigator.locks`).
- Matriz de permisos verificada en backend por `@RequirePermission(modulo, accion)`.
- Recuperación de contraseñas: un administrador puede restablecer claves desde **Configuración → Usuarios y Roles → Editar**. El envío autónomo de enlaces por email requiere configurar SMTP.

---

## 8. Procedimientos de Mantenimiento e Integraciones Pendientes
- Consultar estado real de integraciones en backend: `GET /api/innov/integrations/status` (reporta configuración SMTP y bucket de Supabase Storage).
- **Pendientes por requerir credenciales/infraestructura externa:**
  1. Transporte SMTP (`nodemailer` + variables `SMTP_*`) para envío automático de presupuestos y recuperación autónoma de contraseña.
  2. Certificados AFIP/ARCA `.crt`/`.key` en servidor para facturación fiscal electrónica.
  3. El bucket privado `sdpi-files` en Supabase Storage. El plan Free incluye 1 GB de almacenamiento; revisar cuotas y uso antes de subir archivos reales.

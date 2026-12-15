# Guía del código — SDGPD (índice del monorepo)

SDGPD es un ERP (Core, Comercial, Inventario, Logística, Caja, Analítica) armado como **monorepo de npm con tres workspaces** y un único `package-lock.json` en la raíz. Esta página es el mapa de entrada: dice qué hay en cada carpeta y a qué guía ir.

## Qué hay en cada carpeta

| Carpeta | Qué es | Guía para entenderla |
|---|---|---|
| `FrontEnd/` | La app React 19 + Vite + TypeScript (workspace `distribuidoragestion`). Hoy corre sobre datos de mentira (mock), salvo los services que ya se conectaron al backend. | [`FrontEnd/docs/GUIA_CODIGO.md`](../FrontEnd/docs/GUIA_CODIGO.md) |
| `BackEnd/` | La API NestJS + PostgreSQL (workspace `@sdgpd/backend`): autenticación, usuarios y roles, y los maestros de BE-2. Base en Supabase con RLS. | [`BackEnd/docs/GUIA_CODIGO.md`](../BackEnd/docs/GUIA_CODIGO.md) (la escribe el agente de backend; si todavía no existe el archivo, el punto de entrada es `BackEnd/docs/README.md`) |
| `packages/contracts/` | El **contrato HTTP compartido** (schemas Zod: ids, errores, paginación, dinero, auth, usuarios, proveedores, vehículos, choferes, motivos...). Lo consumen el backend y el frontend **desde sus fuentes** (condición de export `sdgpd-source`), así un cambio de contrato que rompe a uno falla en su `typecheck`. | Los archivos de `packages/contracts/src/` (cada uno es un recurso) |
| `Documentacion/` | Las especificaciones de negocio (Product Vision, Arquitectura Funcional, Modelo Funcional del Dominio) en `.docx`/`.pdf`. Es el vocabulario de dominio, en español. | `Documentacion/README.md` |
| `docs/` | `PROTOCOLO.md`: el proceso de trabajo (fases, gates, cuándo mergear), y esta guía. | `docs/PROTOCOLO.md` |

## Cómo se hablan el frontend y el backend

```
FrontEnd (React)  --HTTP /api-->  BackEnd (NestJS)  -->  PostgreSQL (Supabase, RLS)
        \                              /
         '---- @sdgpd/contracts ------'   (los mismos schemas Zod a los dos lados)
```

- En desarrollo, `npm run dev` del frontend hace **proxy de `/api`** al backend (por defecto `http://localhost:3000`).
- El frontend decide **service por service** si va al backend o al mock con `VITE_HTTP_SERVICES` (ver la sección 4 de la guía del frontend). En desarrollo/demo, sin esa variable todo es mock; el build `production` habilita por defecto todos los services que el backend declara disponibles. Los flujos que no están conectados siguen en mock.
- El backend saca la empresa (tenant) del token: el frontend no manda `empresaId` en los requests http.

## Comandos (siempre desde la raíz, `npm ci` una sola vez)

| Comando | Qué hace |
|---|---|
| `npm ci` | Instala todo el monorepo (un solo lockfile). |
| `npm run typecheck` / `lint` / `build` | Corre en los tres workspaces. |
| `npm test` | Tests del backend y de `contracts` (el frontend no tiene test runner). |
| `npm run dev -w distribuidoragestion` | Frontend en desarrollo (o `npm run dev` dentro de `FrontEnd/`). |
| `npm run start -w @sdgpd/backend` | Backend (todas sus rutas llevan el prefijo `/api`). |

## Por dónde seguir leyendo

- **Quiero entender el frontend:** [`FrontEnd/docs/GUIA_CODIGO.md`](../FrontEnd/docs/GUIA_CODIGO.md) (empezá por "Cómo viaja una pantalla de punta a punta") y después `FrontEnd/docs/ARQUITECTURA.md`.
- **Quiero entender el backend:** [`BackEnd/docs/GUIA_CODIGO.md`](../BackEnd/docs/GUIA_CODIGO.md), `BackEnd/docs/README.md` (plan de tandas BE-0 a BE-10) y los ADRs en `BackEnd/docs/adr/`.
- **Quiero saber en qué estado está el proyecto:** `FrontEnd/docs/ESTADO.md` y `FrontEnd/docs/PENDIENTES.md`.
- **Quiero saber el porqué de una decisión:** `FrontEnd/docs/DECISIONES_TECNICAS.md` y `FrontEnd/docs/adr/` (frontend); `BackEnd/docs/adr/` (backend).
- **Quiero las reglas de negocio:** `Documentacion/README.md`.

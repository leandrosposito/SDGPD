import { bindings, defineConfig, defineWorker, triggers } from 'cf/config'
import { env as cliEnv } from 'node:process'
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' }

export const apiWorker = defineWorker({
  name: 'innov-sdpi-api',
  compatibilityDate: '2026-12-14',
  entrypoint,
  workersDev: false,
  previewUrls: false,
  placement: { region: 'aws:us-east-1' },
  triggers: [triggers.scheduled({ schedule: '*/15 * * * *' })],
  env: {
    HYPERDRIVE: bindings.hyperdrive({
      id: cliEnv.SDPI_HYPERDRIVE_ID ?? '758dd24307134446ae934d9741440682',
      dev: {
        connectionString: cliEnv.DATABASE_URL ?? 'postgres://127.0.0.1:5432/postgres',
      },
    }),
    SUPABASE_URL: bindings.text(cliEnv.SDPI_SUPABASE_URL ?? 'https://ajtapxorklvuizxmokcz.supabase.co'),
    SUPABASE_SECRET_KEY: bindings.secret(),
    SUPABASE_STORAGE_BUCKET: bindings.text(cliEnv.SDPI_SUPABASE_STORAGE_BUCKET ?? 'sdpi-files'),
    JWT_SECRET: bindings.secret(),
    IDEMPOTENCY_HMAC_KEY: bindings.secret(),
    PASSWORD_HASHER_URL: bindings.text(
      cliEnv.SDPI_PASSWORD_HASHER_URL ?? 'https://ajtapxorklvuizxmokcz.supabase.co/functions/v1/password-hasher',
    ),
    PASSWORD_HASHER_HMAC_KEY: bindings.secret(),
  },
  observability: {
    enabled: true,
    logs: { enabled: true, headSamplingRate: 1 },
    traces: { enabled: true, headSamplingRate: 0.01 },
  },
})

export default defineConfig({ worker: apiWorker })

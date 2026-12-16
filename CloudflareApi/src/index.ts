import { env } from 'cloudflare:workers'
import { httpServerHandler } from 'cloudflare:node'
import type { INestApplication } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import 'reflect-metadata'
import { AppModule } from '../../BackEnd/src/app.module.ts'
import { RemotePasswordHasher } from '../../BackEnd/src/auth/remote-password-hasher.ts'
import { loadWorkerConfig } from '../../BackEnd/src/config/config.ts'
import { IdempotencyCleanupService } from '../../BackEnd/src/db/idempotency-cleanup.service.ts'
import { SupabaseFileStorage } from '../../BackEnd/src/files/storage.ts'
import { configureApp } from '../../BackEnd/src/http/api-prefix.ts'

interface WorkerRuntime {
  app: INestApplication
  httpHandler: ExportedHandler
}

let runtimePromise: Promise<WorkerRuntime> | undefined

async function getRuntime(): Promise<WorkerRuntime> {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      const config = loadWorkerConfig({
        databaseUrl: env.HYPERDRIVE.connectionString,
        jwtSecret: env.JWT_SECRET,
        idempotencyHmacKey: env.IDEMPOTENCY_HMAC_KEY,
        supabaseUrl: env.SUPABASE_URL,
        supabaseSecretKey: env.SUPABASE_SECRET_KEY,
        supabaseStorageBucket: env.SUPABASE_STORAGE_BUCKET,
      })

      const app = await NestFactory.create(
        AppModule.register(config, {
          passwordHasher: new RemotePasswordHasher(
            env.PASSWORD_HASHER_URL,
            env.PASSWORD_HASHER_HMAC_KEY,
          ),
          fileStorage: new SupabaseFileStorage(
            config.files.supabase.url,
            config.files.supabase.secretKey,
            config.files.supabase.bucket,
          ),
        }),
      )
      configureApp(app)
      await app.listen(8787)

      return {
        app,
        httpHandler: httpServerHandler({ port: 8787 }),
      }
    })()
  }
  return runtimePromise
}

export default {
  async fetch(request, workerEnv, ctx) {
    const runtime = await getRuntime()
    if (!runtime.httpHandler.fetch) {
      throw new Error('Cloudflare HTTP handler no disponible.')
    }
    return runtime.httpHandler.fetch(request, workerEnv, ctx)
  },
  async scheduled(_controller, _env, ctx): Promise<void> {
    const runtime = await getRuntime()
    ctx.waitUntil(runtime.app.get(IdempotencyCleanupService).runOnce())
  },
} satisfies ExportedHandler

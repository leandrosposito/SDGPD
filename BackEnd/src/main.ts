import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module.ts'
import { NodePasswordHasher } from './auth/node-password-hasher.ts'
import { ConfigError, loadConfig } from './config/config.ts'
import { SupabaseFileStorage } from './files/storage.ts'
import { configureApp } from './http/api-prefix.ts'

async function bootstrap(): Promise<void> {
  const config = loadConfig(process.env)
  const app = await NestFactory.create(
    AppModule.register(config, {
      passwordHasher: new NodePasswordHasher(),
      fileStorage: new SupabaseFileStorage(
        config.files.supabase.url,
        config.files.supabase.secretKey,
        config.files.supabase.bucket,
      ),
    }),
  )
  configureApp(app)
  app.enableShutdownHooks()
  await app.listen(config.port)
}

bootstrap().catch((err: unknown) => {
  console.error(err instanceof ConfigError ? err.message : err)
  process.exit(1)
})

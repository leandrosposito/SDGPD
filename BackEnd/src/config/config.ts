import { createHmac } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'

const postgresCredentialsUrlSchema = z
  .url({ protocol: /^postgres(ql)?$/ })
  .refine(u => {
    const url = new URL(u)
    return url.username !== '' && url.password !== ''
  }, 'la URL tiene que tener usuario y contraseña')

/** URL de Node: TLS queda configurado por el certificado de CA validado. */
export const postgresUrlSchema = postgresCredentialsUrlSchema.refine(
  u => !/[?&](sslmode|sslrootcert|sslcert|sslkey|ssl)=/i.test(u),
  'el SSL no va en la URL: lo fija DATABASE_CA_CERT',
)

/** Hyperdrive entrega su cadena de conexión y gestiona TLS fuera del proceso Worker. */
const hyperdriveUrlSchema = postgresCredentialsUrlSchema.refine(
  u => !/[?&](sslrootcert|sslcert|sslkey)=/i.test(u),
  'Hyperdrive no admite rutas a certificados locales en la URL',
)

/** Conexiones por proceso. La base es remota (pooler de Supabase en modo sesión): pocas. */
const DEFAULT_POOL_SIZE = 5

/**
 * Claves del servidor en base64url, de al menos 256 bits. Las genera db:setup (o `-- --secrets-only`):
 * JWT_SECRET firma el access token (ADR-BE-003, sub-decisión 2); IDEMPOTENCY_HMAC_KEY es la clave del
 * HMAC del payload de idempotencia (ADR-BE-005, BE-1b).
 */
const SECRET_MIN_BYTES = 32
const supabaseSecretKeySchema = z
  .string()
  .regex(/^sb_secret_[A-Za-z0-9_-]+$/, 'tiene que ser una clave secreta sb_secret_')
const secretKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]+$/, 'tiene que ser base64url')
  .transform(s => new Uint8Array(Buffer.from(s, 'base64url')))
  .refine(key => key.length >= SECRET_MIN_BYTES, `tiene que tener al menos ${SECRET_MIN_BYTES} bytes`)

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535),
  DATABASE_URL: postgresUrlSchema,
  DATABASE_CA_CERT: z.string().min(1).refine(p => existsSync(p), 'el archivo del certificado no existe'),
  JWT_SECRET: secretKeySchema,
  IDEMPOTENCY_HMAC_KEY: secretKeySchema,
  SUPABASE_URL: z.url({ protocol: /^https$/ }),
  SUPABASE_SECRET_KEY: supabaseSecretKeySchema,
  SUPABASE_STORAGE_BUCKET: z.string().min(1).default('sdpi-files'),
  /** Carpeta de storage usada por el adaptador local de los tests. */
  FILES_DIR: z.string().min(1).optional(),
})

type AppConfigCommon = {
  port: number
  /** Clave del access token. Vive solo en BackEnd/.env: nunca va a un log ni a una respuesta. */
  auth: { jwtSecret: Uint8Array }
  /** Clave del HMAC del payload de idempotencia. Vive solo en BackEnd/.env. */
  idempotency: { hmacKey: Uint8Array }
  /** Supabase Storage y clave de las URLs firmadas, derivada del secreto del JWT. */
  files: {
    dir: string
    signingKey: Uint8Array
    supabase: { url: string; secretKey: string; bucket: string }
  }
  runtime: { intervalCleanup: boolean }
}

export type AppConfig = AppConfigCommon & {
  database:
    | { url: string; caCert: string; maxConnections: number; mode: 'pool' }
    | { url: string; caCert: null; maxConnections: number; mode: 'hyperdrive' }
}
export type NodeAppConfig = AppConfigCommon & { database: Extract<AppConfig['database'], { mode: 'pool' }> }
export type WorkerAppConfig = AppConfigCommon & { database: Extract<AppConfig['database'], { mode: 'hyperdrive' }> }

/** Valida el entorno al arrancar (ADR-BE-001, sub-decisión 5): si falta una variable, el proceso no levanta. */
export function loadConfig(env: Record<string, string | undefined>): NodeAppConfig {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    // Nunca se incluye el valor recibido: puede ser una URL con contraseña.
    const problems = parsed.error.issues.map(i => `  - ${i.path.join('.')}: ${i.message}`).join('\n')
    throw new ConfigError(`Configuración inválida:\n${problems}`)
  }
  return {
    port: parsed.data.PORT,
    database: {
      url: parsed.data.DATABASE_URL,
      caCert: readFileSync(parsed.data.DATABASE_CA_CERT, 'utf8'),
      maxConnections: DEFAULT_POOL_SIZE,
      mode: 'pool',
    },
    auth: { jwtSecret: parsed.data.JWT_SECRET },
    idempotency: { hmacKey: parsed.data.IDEMPOTENCY_HMAC_KEY },
    files: {
      dir: resolve(parsed.data.FILES_DIR ?? '.data/files'),
      signingKey: new Uint8Array(createHmac('sha256', parsed.data.JWT_SECRET).update('sdgpd:files').digest()),
      supabase: {
        url: parsed.data.SUPABASE_URL,
        secretKey: parsed.data.SUPABASE_SECRET_KEY,
        bucket: parsed.data.SUPABASE_STORAGE_BUCKET,
      },
    },
    runtime: { intervalCleanup: true },
  }
}

const workerConfigSchema = z.object({
  DATABASE_URL: hyperdriveUrlSchema,
  JWT_SECRET: secretKeySchema,
  IDEMPOTENCY_HMAC_KEY: secretKeySchema,
  SUPABASE_URL: z.url({ protocol: /^https$/ }),
  SUPABASE_SECRET_KEY: supabaseSecretKeySchema,
  SUPABASE_STORAGE_BUCKET: z.string().min(1),
})

/** Configuración Worker: Hyperdrive conecta PostgreSQL y Supabase Storage guarda los archivos. */
export function loadWorkerConfig(input: {
  databaseUrl: string
  jwtSecret: string
  idempotencyHmacKey: string
  supabaseUrl: string
  supabaseSecretKey: string
  supabaseStorageBucket: string
}): WorkerAppConfig {
  const parsed = workerConfigSchema.safeParse({
    DATABASE_URL: input.databaseUrl,
    JWT_SECRET: input.jwtSecret,
    IDEMPOTENCY_HMAC_KEY: input.idempotencyHmacKey,
    SUPABASE_URL: input.supabaseUrl,
    SUPABASE_SECRET_KEY: input.supabaseSecretKey,
    SUPABASE_STORAGE_BUCKET: input.supabaseStorageBucket,
  })
  if (!parsed.success) {
    const problems = parsed.error.issues.map(i => `  - ${i.path.join('.')}: ${i.message}`).join('\n')
    throw new ConfigError(`Configuración inválida:\n${problems}`)
  }
  return {
    port: 0,
    database: { url: parsed.data.DATABASE_URL, caCert: null, maxConnections: 1, mode: 'hyperdrive' },
    auth: { jwtSecret: parsed.data.JWT_SECRET },
    idempotency: { hmacKey: parsed.data.IDEMPOTENCY_HMAC_KEY },
    files: {
      dir: '.data/files',
      signingKey: new Uint8Array(createHmac('sha256', parsed.data.JWT_SECRET).update('sdgpd:files').digest()),
      supabase: {
        url: parsed.data.SUPABASE_URL,
        secretKey: parsed.data.SUPABASE_SECRET_KEY,
        bucket: parsed.data.SUPABASE_STORAGE_BUCKET,
      },
    },
    runtime: { intervalCleanup: false },
  }
}

export class ConfigError extends Error {
  override readonly name = 'ConfigError'
}

/** Token de inyección de la configuración validada. */
export const APP_CONFIG = Symbol('APP_CONFIG')

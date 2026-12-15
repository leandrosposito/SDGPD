import { describe, expect, it } from 'vitest'
import { loadWorkerConfig, postgresUrlSchema } from '../../src/config/config.ts'

const secret = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

describe('Worker database configuration', () => {
  it('accepts Hyperdrive SSL mode while still rejecting local certificate paths', () => {
    const config = loadWorkerConfig({
      databaseUrl: 'postgres://worker:secret@localhost:5432/sgpi?sslmode=require',
      jwtSecret: secret,
      idempotencyHmacKey: secret,
      supabaseUrl: 'https://test-project.supabase.co',
      supabaseSecretKey: 'sb_secret_test',
      supabaseStorageBucket: 'sdpi-files',
    })
    expect(config.database.mode).toBe('hyperdrive')
    expect(postgresUrlSchema.safeParse('postgres://worker:secret@localhost:5432/sgpi?sslmode=require').success).toBe(false)
    expect(() =>
      loadWorkerConfig({
        databaseUrl: 'postgres://worker:secret@localhost:5432/sgpi?sslrootcert=C%3A%5Ccert.pem',
        jwtSecret: secret,
        idempotencyHmacKey: secret,
        supabaseUrl: 'https://test-project.supabase.co',
        supabaseSecretKey: 'sb_secret_test',
        supabaseStorageBucket: 'sdpi-files',
      }),
    ).toThrow('Hyperdrive no admite rutas a certificados locales en la URL')
  })
})

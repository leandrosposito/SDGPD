import { createHmac } from 'node:crypto'
import { z } from 'zod'
import type { PasswordHasher } from './password-hasher.ts'

const keySchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]+$/, 'tiene que ser base64url')
  .transform(value => new Uint8Array(Buffer.from(value, 'base64url')))
  .refine(key => key.length >= 32, 'tiene que tener al menos 256 bits')

const hasherUrlSchema = z.url({ protocol: /^https$/ })
const resultSchema = z.object({ result: z.unknown() }).strict()
const phcResultSchema = z.string().regex(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/)
const booleanResultSchema = z.boolean()

type HasherRequest =
  | { operation: 'hash'; password: string }
  | { operation: 'verify'; password: string; hash: string }
  | { operation: 'burnCheck'; password: string }

/** Argon2id remoto para Workers: los secretos nunca se incluyen en errores ni logs. */
export class RemotePasswordHasher implements PasswordHasher {
  readonly #url: string
  readonly #key: Uint8Array

  constructor(url: string, key: string) {
    const parsedUrl = hasherUrlSchema.safeParse(url)
    if (!parsedUrl.success) throw new Error('URL del servicio de contraseñas inválida')

    const parsedKey = keySchema.safeParse(key)
    if (!parsedKey.success) throw new Error('Clave HMAC del servicio de contraseñas inválida')

    this.#url = parsedUrl.data
    this.#key = parsedKey.data
  }

  async hash(password: string): Promise<string> {
    return this.#request({ operation: 'hash', password }, phcResultSchema)
  }

  verify(hash: string, password: string): Promise<boolean> {
    return this.#request({ operation: 'verify', hash, password }, booleanResultSchema)
  }

  async burnCheck(password: string): Promise<void> {
    const completed = await this.#request({ operation: 'burnCheck', password }, booleanResultSchema)
    if (!completed) throw new Error('el servicio de contraseñas no completó la comprobación')
  }

  async #request<T>(payload: HasherRequest, schema: z.ZodType<T>): Promise<T> {
    const body = JSON.stringify(payload)
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signature = createHmac('sha256', this.#key).update(`${timestamp}.${body}`).digest('base64url')
    const response = await fetch(this.#url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-sgpi-timestamp': timestamp,
        'x-sgpi-signature': signature,
      },
      body,
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`el servicio de contraseñas respondió HTTP ${response.status}`)

    const parsed = resultSchema.safeParse(await response.json())
    if (!parsed.success) throw new Error('respuesta inválida del servicio de contraseñas')

    const result = schema.safeParse(parsed.data.result)
    if (!result.success) throw new Error('resultado inválido del servicio de contraseñas')
    return result.data
  }
}

import { createHmac, timingSafeEqual } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

/** Interfaz única de almacenamiento de archivos (ADR-BE-011 §Storage). Los archivos nunca van a Postgres. */
export interface FileStorage {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>
  read(key: string): Promise<Buffer>
  remove(key: string): Promise<void>
}

export const FILE_STORAGE = Symbol('FILE_STORAGE')

const apikeyOnlyFetch: typeof fetch = (input, init) => {
  const headers = new Headers(input instanceof Request ? input.headers : undefined)
  new Headers(init?.headers).forEach((value, name) => headers.set(name, value))
  // Supabase secret keys are API keys, not JWTs; Storage rejects them as a Bearer token.
  headers.delete('authorization')
  return fetch(input, { ...init, headers })
}

export class SupabaseFileStorage implements FileStorage {
  private readonly client: ReturnType<typeof createClient>

  constructor(
    url: string,
    secretKey: string,
    private readonly bucketName: string,
  ) {
    this.client = createClient(url, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { fetch: apikeyOnlyFetch },
    })
  }

  async put(key: string, bytes: Buffer, contentType: string): Promise<void> {
    const { error } = await this.client.storage.from(this.bucketName).upload(key, bytes, { contentType, upsert: true })
    if (error) throw new Error('No se pudo guardar el archivo en Supabase Storage', { cause: error })
  }

  async read(key: string): Promise<Buffer> {
    const { data, error } = await this.client.storage.from(this.bucketName).download(key)
    if (error) throw new Error('No se pudo leer el archivo de Supabase Storage', { cause: error })
    return Buffer.from(await data.arrayBuffer())
  }

  async remove(key: string): Promise<void> {
    const { error } = await this.client.storage.from(this.bucketName).remove([key])
    if (error) throw new Error('No se pudo eliminar el archivo de Supabase Storage', { cause: error })
  }
}

export type SignedAction = 'put' | 'get'

/**
 * URLs firmadas del propio backend (desarrollo): `/api/files/<id>/content?e=<empresa>&a=<put|get>&x=<vencimiento>&s=<firma>`.
 * La firma es un HMAC-SHA256 de (empresa, archivo, acción, vencimiento), así que una URL de subida no sirve
 * para bajar, ni sirve para otro archivo, ni después de vencida.
 */
export class FileUrlSigner {
  constructor(private readonly key: Uint8Array) {}

  #signature(empresaId: string, fileId: string, action: SignedAction, expires: number): string {
    return createHmac('sha256', this.key).update(`${empresaId}:${fileId}:${action}:${expires}`).digest('base64url')
  }

  sign(empresaId: string, fileId: string, action: SignedAction, expires: Date): string {
    const x = Math.floor(expires.getTime() / 1000)
    const query = new URLSearchParams({ e: empresaId, a: action, x: String(x), s: this.#signature(empresaId, fileId, action, x) })
    return `/api/files/${fileId}/content?${query.toString()}`
  }

  /** `true` si la firma es válida para esa acción y no venció. */
  verify(fileId: string, action: SignedAction, params: { e?: string; a?: string; x?: string; s?: string }, now = new Date()): boolean {
    if (params.e === undefined || params.a !== action || params.x === undefined || params.s === undefined) return false
    const expires = Number(params.x)
    if (!Number.isSafeInteger(expires) || expires * 1000 < now.getTime()) return false
    const expected = Buffer.from(this.#signature(params.e, fileId, action, expires))
    const received = Buffer.from(params.s)
    return expected.length === received.length && timingSafeEqual(expected, received)
  }
}

import { createHmac } from 'node:crypto'
import { argon2id, argon2Verify } from 'hash-wasm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RemotePasswordHasher } from '../../src/auth/remote-password-hasher.ts'
import { hashPassword, verifyPassword } from '../../src/auth/passwords.ts'

const password = 'correct horse battery staple'
const key = Buffer.alloc(32, 7)
const keyBase64Url = key.toString('base64url')

afterEach(() => vi.unstubAllGlobals())

describe('Argon2id runtime compatibility', () => {
  it('verifies existing native hashes in the Edge Function implementation', async () => {
    const phc = await hashPassword(password)
    await expect(argon2Verify({ password, hash: phc })).resolves.toBe(true)
    await expect(argon2Verify({ password: 'wrong password', hash: phc })).resolves.toBe(false)
  })

  it('verifies Edge Function hashes in the existing native implementation', async () => {
    const phc = await argon2id({
      password,
      salt: crypto.getRandomValues(new Uint8Array(16)),
      parallelism: 1,
      iterations: 2,
      memorySize: 19_456,
      hashLength: 32,
      outputType: 'encoded',
    })
    await expect(verifyPassword(phc, password)).resolves.toBe(true)
    await expect(verifyPassword(phc, 'wrong password')).resolves.toBe(false)
  })
})

describe('RemotePasswordHasher', () => {
  it('signs the exact JSON request and validates the hasher response', async () => {
    const phc = await hashPassword(password)
    const fetchMock = vi.fn(async (_input: unknown, init?: { body?: unknown; headers?: Record<string, string> }) => {
      const body = String(init?.body)
      const headers = init?.headers ?? {}
      const timestamp = headers['x-sgpi-timestamp']
      expect(headers['content-type']).toBe('application/json')
      expect(headers['x-sgpi-signature']).toBe(createHmac('sha256', key).update(`${timestamp}.${body}`).digest('base64url'))
      expect(JSON.parse(body)).toEqual({ operation: 'hash', password })
      return new Response(JSON.stringify({ result: phc }), {
        headers: { 'content-type': 'application/json' },
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    const hasher = new RemotePasswordHasher('https://project.supabase.co/functions/v1/password-hasher', keyBase64Url)
    await expect(hasher.hash(password)).resolves.toBe(phc)
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('surfaces remote service failures without returning a successful fallback', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })))
    const hasher = new RemotePasswordHasher('https://project.supabase.co/functions/v1/password-hasher', keyBase64Url)

    await expect(hasher.verify('$argon2id$hash', password)).rejects.toThrow('HTTP 503')
  })
})

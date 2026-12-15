import { argon2id, argon2Verify } from 'npm:hash-wasm@4.13.0'

const MAX_BODY_BYTES = 8 * 1024
const MAX_PASSWORD_LENGTH = 1024
const MAX_CLOCK_SKEW_SECONDS = 60
const ARGON2_MEMORY_KIB = 19_456
const ARGON2_ITERATIONS = 2
const ARGON2_PARALLELISM = 1
const ARGON2_HASH_LENGTH = 32

type PasswordRequest =
  | { operation: 'hash'; password: string }
  | { operation: 'verify'; password: string; hash: string }
  | { operation: 'burnCheck'; password: string }

let dummyHash: Promise<string> | undefined

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('invalid base64url')
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0))
}

async function readBoundedBody(request: Request): Promise<string> {
  const reader = request.body?.getReader()
  if (!reader) throw new Error('missing body')

  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > MAX_BODY_BYTES) {
      await reader.cancel()
      throw new Error('body too large')
    }
    chunks.push(value)
  }

  const body = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.length
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(body)
}

async function isAuthorized(request: Request, body: string): Promise<boolean> {
  const secret = Deno.env.get('PASSWORD_HASHER_HMAC_KEY')
  const timestamp = request.headers.get('x-sgpi-timestamp')
  const signature = request.headers.get('x-sgpi-signature')
  if (!secret || !timestamp || !signature || !/^\d{10}$/.test(timestamp)) return false

  const seconds = Number(timestamp)
  if (Math.abs(Math.floor(Date.now() / 1000) - seconds) > MAX_CLOCK_SKEW_SECONDS) return false

  let keyBytes: Uint8Array
  let signatureBytes: Uint8Array
  try {
    keyBytes = decodeBase64Url(secret)
    signatureBytes = decodeBase64Url(signature)
  } catch {
    return false
  }
  if (keyBytes.length < 32 || signatureBytes.length !== 32) return false

  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const signedBytes = new TextEncoder().encode(`${timestamp}.${body}`)
  return crypto.subtle.verify('HMAC', key, signatureBytes, signedBytes)
}

function isPasswordRequest(value: unknown): value is PasswordRequest {
  if (typeof value !== 'object' || value === null || !('operation' in value) || !('password' in value)) return false
  if (typeof value.password !== 'string' || value.password.length < 1 || value.password.length > MAX_PASSWORD_LENGTH) return false
  if (value.operation === 'hash' || value.operation === 'burnCheck') return true
  return value.operation === 'verify' && 'hash' in value && typeof value.hash === 'string' && value.hash.length <= 512
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return argon2id({
    password,
    salt,
    parallelism: ARGON2_PARALLELISM,
    iterations: ARGON2_ITERATIONS,
    memorySize: ARGON2_MEMORY_KIB,
    hashLength: ARGON2_HASH_LENGTH,
    outputType: 'encoded',
  })
}

function validCurrentHash(hash: string): boolean {
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/.exec(hash)
  return match !== null && Number(match[1]) === ARGON2_MEMORY_KIB && Number(match[2]) === ARGON2_ITERATIONS && Number(match[3]) === ARGON2_PARALLELISM
}

async function burnCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword('sgpi:dummy-password-hash')
  await argon2Verify({ password, hash: await dummyHash })
}

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

Deno.serve(async request => {
  if (request.method !== 'POST' || request.headers.get('content-type')?.split(';', 1)[0] !== 'application/json') {
    return json({ error: 'invalid request' }, 405)
  }

  let body: string
  try {
    body = await readBoundedBody(request)
  } catch {
    return json({ error: 'invalid request' }, 413)
  }
  if (!(await isAuthorized(request, body))) return json({ error: 'unauthorized' }, 401)

  let payload: unknown
  try {
    payload = JSON.parse(body)
  } catch {
    return json({ error: 'invalid request' }, 400)
  }
  if (!isPasswordRequest(payload)) return json({ error: 'invalid request' }, 400)

  try {
    if (payload.operation === 'hash') return json({ result: await hashPassword(payload.password) })
    if (payload.operation === 'verify') {
      const valid = validCurrentHash(payload.hash) && await argon2Verify({ password: payload.password, hash: payload.hash })
      return json({ result: valid })
    }
    await burnCheck(payload.password)
    return json({ result: true })
  } catch {
    return json({ error: 'password operation failed' }, 500)
  }
})

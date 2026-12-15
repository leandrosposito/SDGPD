import { afterEach, describe, expect, it, vi } from 'vitest'
import { SupabaseFileStorage } from '../../src/files/storage.ts'

describe('SupabaseFileStorage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sube, descarga y elimina archivos del bucket configurado', async () => {
    const responses = [
      new Response(JSON.stringify({ Key: 'sdpi-files/company/file' }), { status: 200 }),
      new Response(Uint8Array.from([1, 2, 3]), { status: 200 }),
      new Response(JSON.stringify([]), { status: 200 }),
    ]
    const requests: Request[] = []
    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
      requests.push(new Request(input, init))
      const response = responses.shift()
      if (response === undefined) return Promise.reject(new Error('No hay respuesta de prueba disponible'))
      return Promise.resolve(response)
    })

    const storage = new SupabaseFileStorage('https://test-project.supabase.co', 'sb_secret_test', 'sdpi-files')
    await storage.put('company/file', Buffer.from([1, 2, 3]), 'image/png')
    await expect(storage.read('company/file')).resolves.toEqual(Buffer.from([1, 2, 3]))
    await storage.remove('company/file')

    expect(requests.map(request => request.method)).toEqual(['POST', 'GET', 'DELETE'])
    const [uploadRequest, , deleteRequest] = requests
    if (uploadRequest === undefined || deleteRequest === undefined) throw new Error('Faltan requests de prueba')
    expect(uploadRequest.url).toContain('/storage/v1/object/sdpi-files/company/file')
    expect(uploadRequest.headers.get('apikey')).toBe('sb_secret_test')
    expect(uploadRequest.headers.get('authorization')).toBeNull()
    expect(uploadRequest.headers.get('content-type')).toBe('image/png')
    expect(uploadRequest.headers.get('x-upsert')).toBe('true')
    expect(deleteRequest.url).toContain('/storage/v1/object/sdpi-files')
  })

  it('propaga errores del proveedor con un mensaje operativo explícito', async () => {
    vi.stubGlobal(
      'fetch',
      () => Promise.resolve(new Response(JSON.stringify({ message: 'Object not found' }), { status: 404 })),
    )
    const storage = new SupabaseFileStorage('https://test-project.supabase.co', 'sb_secret_test', 'sdpi-files')

    await expect(storage.read('company/missing')).rejects.toThrow('No se pudo leer el archivo de Supabase Storage')
  })
})

import { env } from 'cloudflare:workers'

export default {
  fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      if (!env.API) return Promise.resolve(new Response('API no disponible', { status: 503 }))
      return env.API.fetch(request)
    }
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler

import { defaultClientConditions, defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { cloudflare } from '@cloudflare/vite-plugin'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // El modo real usa el proxy de Vite hacia Nest; no inicia un Worker
  // que intercepte /api y requiera el service binding de Cloudflare.
  plugins: [...(mode === 'real' ? [] : [cloudflare()]), react()],
  server: {
    fs: {
      // Permite resolver ../packages/contracts/src incluso si vite corre directo desde FrontEnd/.
      allow: [fileURLToPath(new URL('..', import.meta.url))],
    },
    // BE-1b: /api va al backend en desarrollo, SIN reescribir la ruta (el
    // backend sirve todo bajo /api). Para el navegador es el mismo origen, asi
    // que la cookie de refresh (SameSite=Strict, Path=/api/auth/refresh) viaja
    // sin configuracion extra (ADR-BE-003, objecion 2). Destino:
    // VITE_DEV_PROXY_TARGET, o el backend local por defecto (PORT=3000).
    proxy: {
      '/api': {
        target: loadEnv(mode, process.cwd(), 'VITE_').VITE_DEV_PROXY_TARGET || 'http://localhost:3000',
        changeOrigin: false,
      },
    },
  },
  resolve: {
    // BE-1b (ADR-BE-001, sub-decision 8): @sdgpd/contracts se consume desde sus FUENTES, por la
    // condicion de export 'sdgpd-source', igual que el backend. Asi un cambio de contrato que rompe al
    // frontend falla en su tsc (customConditions en tsconfig.app.json) sin compilar contracts antes, y
    // Vite resuelve el mismo archivo. Las condiciones por defecto de Vite se conservan.
    conditions: ['sdgpd-source', ...defaultClientConditions],
    // BE-1c: una sola copia de zod en el bundle, aunque algun paquete del monorepo
    // resolviera otra (segunda barrera: el lockfile ya tiene una sola, en la raiz).
    dedupe: ['zod'],
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@sdgpd/contracts': fileURLToPath(
        new URL('../packages/contracts/src/index.ts', import.meta.url)
      ),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Tanda 10A (ADR-012): separa vendors estables del codigo de
        // la app para que el navegador los cachee entre deploys sin
        // volver a descargarlos. Esta version de Vite (8.x) corre
        // sobre Rolldown, no sobre Rollup: la opcion moderna es
        // `output.codeSplitting.groups` (`manualChunks` sigue
        // aceptada pero esta deprecada en Rolldown en favor de esta).
        // El code-splitting por ruta (React.lazy en AppRoutes.tsx) ya
        // separa cada modulo en su propio chunk sin esta config —
        // esto solo separa el vendor que quedaba pegado al chunk de
        // entrada (index-*.js: React + React DOM + TanStack Query).
        codeSplitting: {
          groups: [
            { name: 'vendor-react-dom', test: /node_modules[\\/]react-dom[\\/]/ },
            { name: 'vendor-react', test: /node_modules[\\/]react[\\/]/ },
            { name: 'vendor-tanstack', test: /node_modules[\\/]@tanstack[\\/]/ },
            { name: 'vendor-zod', test: /node_modules[\\/]zod[\\/]/ },
            { name: 'vendor-lucide', test: /node_modules[\\/]lucide-react[\\/]/ },
          ],
        },
      },
    },
  },
}))

import { bindings, defineConfig } from 'cf/config'
import * as entrypoint from './src/worker.ts' with { type: 'cf-worker' }

export default defineConfig(({ mode }) => {
  const demo = mode === 'demo'
  return {
    worker: {
      name: demo ? 'innov-sgpi-demo' : 'innov-sdpi',
      compatibilityDate: '2026-12-14',
      entrypoint,
      assets: {
        notFoundHandling: 'single-page-application',
        runWorkerFirst: true,
      },
      observability: {
        enabled: true,
        traces: { enabled: true },
      },
      env: {
        ASSETS: bindings.assets(),
        API: demo ? false : bindings.worker({ worker: 'innov-sdpi-api' }),
      },
    },
  }
})

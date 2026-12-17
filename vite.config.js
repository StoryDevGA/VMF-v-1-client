import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import { generateVersion } from './scripts/generate-version.mjs'

// Generate once per build. The bundle and public metadata must refer to the same instant.
function buildIdentity() {
  let metadata
  return {
    name: 'client-build-identity',
    apply: 'build',
    config() {
      metadata = generateVersion()
      const { version, builtAt, environment } = metadata
      return { define: {
        'import.meta.env.BUILD_VERSION': JSON.stringify(version),
        'import.meta.env.BUILD_TIMESTAMP': JSON.stringify(builtAt),
        'import.meta.env.BUILD_ENVIRONMENT': JSON.stringify(environment),
      } }
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(metadata, null, 2) + '\n' })
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    buildIdentity(),
    {
      name: 'verify-production-environment',
      apply: 'build',
      configResolved(config) {
        if (process.env.BUILD_ENV === 'prod' && (!config.isProduction || config.mode !== 'production')) {
          throw new Error('Production releases require production mode and NODE_ENV=production.')
        }
      },
    },
  ],
  build: { manifest: process.env.BUILD_ENV === 'prod' },

  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
      '/health': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
      '/metrics': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
})

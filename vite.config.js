import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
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
      '@': path.resolve(__dirname, 'src'),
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

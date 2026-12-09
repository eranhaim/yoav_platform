import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    // In development, forward API calls to the Express server. In production, Caddy does it (see Caddyfile).
    proxy: {
      '/api': process.env.API_PROXY ?? 'http://localhost:4100',
    },
  },
})

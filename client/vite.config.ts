import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    // In development, forward API calls to the Express server. In production, Caddy does it (see Caddyfile).
    proxy: {
      // xfwd passes X-Forwarded-Host, so the API's origin check sees the browser's host (localhost:5180).
      '/api': { target: process.env.API_PROXY ?? 'http://localhost:4100', xfwd: true, ws: true },
    },
  },
})

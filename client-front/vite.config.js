import { env } from 'node:process'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import tailwindcss from '@tailwindcss/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig } from 'vite'

dotenv.config({ path: fileURLToPath(new URL('./.env', import.meta.url)), quiet: true })
const apiUrl = env.API_URL?.trim()
const apiPath = '/api'

export default defineConfig(({ command }) => {
  const target = apiUrl && new URL(apiUrl)
  if (target && (!['http:', 'https:'].includes(target.protocol) || target.origin !== apiUrl.replace(/\/$/, ''))) {
    throw new Error('API_URL must be an HTTP or HTTPS origin')
  }

  return {
    // Keep requests same-origin in development. Static builds carry only the public API address.
    define: {
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(command === 'build' && target ? target.origin + apiPath : apiPath),
    },
    server: { port: 5174, proxy: target ? { [apiPath]: target.origin } : undefined },
    preview: { port: 4174 },
    plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
  }
})

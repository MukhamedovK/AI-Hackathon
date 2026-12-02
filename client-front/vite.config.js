import { existsSync, readFileSync } from 'node:fs'
import dotenv from 'dotenv'
import tailwindcss from '@tailwindcss/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig } from 'vite'

const envFile = new URL('./.env', import.meta.url)
if (!existsSync(envFile)) throw new Error('Create client-front/.env and set API_URL.')
const target = URL.parse(dotenv.parse(readFileSync(envFile)).API_URL?.trim() ?? '')
if (!target || !['http:', 'https:'].includes(target.protocol)
  || target.username || target.password || target.search || target.hash
  || !['/', '/api', '/api/'].includes(target.pathname)) {
  throw new Error('API_URL in client-front/.env must be an HTTP(S) origin or its /api URL.')
}

export default defineConfig(({ command }) => {
  return {
    // Keep requests same-origin in development. Static builds carry only the public API address.
    define: {
      'import.meta.env.API_URL': JSON.stringify(command === 'build' ? target.origin + '/api' : '/api'),
    },
    server: { port: 5174, proxy: { '/api': { target: target.origin, changeOrigin: true } } },
    preview: { port: 4174 },
    plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
  }
})

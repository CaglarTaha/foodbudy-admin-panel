import fs from 'node:fs'
import path from 'node:path'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { buildCsp, normalizeApiOrigin, renderHeaders } from './config/csp.ts'

const DEV_PORT = 5188
const LOCAL_API = 'http://localhost:4100'

/**
 * Güvenlik eklentisi: (1) index.html'deki CSP `<meta>` içeriğini üretir, (2) derlemede `dist/_headers` içindeki API kökeni
 * yer tutucusunu doldurur. Geliştirmede CSP gevşektir (HMR) ve yalnızca localhost'u içerir.
 */
function securityPlugin(apiOrigin: string): Plugin {
  let dev = false
  let outDir = 'dist'
  return {
    name: 'foodbudy-security',
    configResolved(config) {
      dev = config.command === 'serve'
      outDir = path.resolve(config.root, config.build.outDir)
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replace('__CSP_CONTENT__', buildCsp({ apiOrigin, dev })),
    },
    closeBundle() {
      if (dev) return
      const file = path.join(outDir, '_headers')
      if (!fs.existsSync(file)) return
      fs.writeFileSync(file, renderHeaders(fs.readFileSync(file, 'utf8'), apiOrigin))
    },
  }
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const dev = command === 'serve'
  const apiOrigin = normalizeApiOrigin(env.VITE_API_BASE, dev)
  // Geliştirmede /admin istekleri yerel API'ye vekillenir: tarayıcı aynı kökene bağlanır, CORS gerekmez.
  const proxy = { '/admin': { target: LOCAL_API, changeOrigin: true } }
  return {
    plugins: [securityPlugin(apiOrigin)],
    oxc: { jsx: { runtime: 'automatic' } },
    build: {
      outDir: 'dist',
      sourcemap: false,
      target: 'es2022',
      rolldownOptions: {
        // react-router paketleri "use client" yönergesini taşır; statik (SSR'siz) çıktıda anlamı yok, uyarı gürültü.
        onLog(level, log, handler) {
          if (log.code === 'MODULE_LEVEL_DIRECTIVE') return
          handler(level, log)
        },
      },
    },
    server: { port: DEV_PORT, strictPort: true, host: 'localhost', proxy },
    preview: { port: DEV_PORT, strictPort: true, host: 'localhost' },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./test/setup.ts'],
      css: false,
      include: ['test/**/*.test.{ts,tsx}'],
    },
  }
})

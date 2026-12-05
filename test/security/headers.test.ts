import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { API_ORIGIN_PLACEHOLDER, DEFAULT_API_BASE as CSP_DEFAULT_API_BASE, buildCsp, normalizeApiOrigin, renderHeaders } from '../../config/csp'
import { DEFAULT_API_BASE as CLIENT_DEFAULT_API_BASE, resolveApiBase } from '../../src/lib/config'

const ROOT = path.resolve(__dirname, '../..')
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8')
const API = 'https://api.foodbudy.com'

function directives(csp: string): Record<string, string[]> {
  return Object.fromEntries(
    csp.split(';').map((part) => {
      const [name, ...values] = part.trim().split(/\s+/)
      return [name!, values]
    }),
  )
}

describe('CSP (config/csp.ts)', () => {
  const prod = directives(buildCsp({ apiOrigin: API, header: true }))

  it('üretimde kısıtlayıcıdır: betik/stil yalnızca self, connect-src yalnızca API kökeni', () => {
    expect(prod['default-src']).toEqual(["'self'"])
    expect(prod['script-src']).toEqual(["'self'"])
    expect(prod['style-src']).toEqual(["'self'"])
    expect(prod['connect-src']).toEqual([API])
    expect(prod['img-src']).toEqual(["'self'", API])
    expect(prod['object-src']).toEqual(["'none'"])
    expect(prod['base-uri']).toEqual(["'none'"])
    expect(prod['frame-ancestors']).toEqual(["'none'"])
    expect(prod['frame-src']).toEqual(["'none'"])
    expect(prod['form-action']).toEqual(["'self'"])
  })

  it('üretim CSP si unsafe-inline, unsafe-eval, joker ya da data:/blob: içermez', () => {
    const text = buildCsp({ apiOrigin: API, header: true })
    expect(text).not.toMatch(/unsafe-inline|unsafe-eval|\*|data:|blob:/)
  })

  it('meta sürümünde frame-ancestors yoktur (meta içinde geçersiz); başlık sürümünde vardır', () => {
    expect(buildCsp({ apiOrigin: API })).not.toContain('frame-ancestors')
    expect(buildCsp({ apiOrigin: API, header: true })).toContain("frame-ancestors 'none'")
  })

  it('yalnızca geliştirmede satır içi stil (HMR) ve websocket açılır', () => {
    const dev = directives(buildCsp({ apiOrigin: '', dev: true }))
    expect(dev['style-src']).toContain("'unsafe-inline'")
    expect(dev['connect-src']).toEqual(expect.arrayContaining(["'self'", 'ws://localhost:5188']))
    expect(dev['script-src']).toEqual(["'self'"])
  })

  it('API kökeni boşken (üretim) bağlantı kapatılır, açık joker kalmaz', () => {
    expect(directives(buildCsp({ apiOrigin: '' }))['connect-src']).toEqual(["'none'"])
  })
})

describe('API kökeni doğrulaması', () => {
  it('varsayılan, yol atma, localhost http izni', () => {
    expect(normalizeApiOrigin(undefined, false)).toBe(API)
    expect(normalizeApiOrigin(undefined, true)).toBe('')
    expect(normalizeApiOrigin('https://api.example.com/v1/', false)).toBe('https://api.example.com')
    expect(normalizeApiOrigin('http://localhost:4100', true)).toBe('http://localhost:4100')
  })

  // VITE_API_BASE tanımsız üretim derlemesi: istemci (src/lib/config.ts) ve CSP/_headers (config/csp.ts → vite.config.ts) aynı
  // kökü kullanmalı; ikisi ayrı sabit olduğundan sapma olursa CSP istemcinin isteklerini engeller.
  it('VITE_API_BASE tanımsız üretim derlemesinde istemci ve CSP aynı varsayılanı kullanır: https://api.foodbudy.com', () => {
    expect(CLIENT_DEFAULT_API_BASE).toBe(API)
    expect(CSP_DEFAULT_API_BASE).toBe(API)
    expect(resolveApiBase(undefined, false)).toBe(API)
    expect(normalizeApiOrigin(undefined, false)).toBe(API)
  })

  it('düz http (uzak), geçersiz adres ve başka şemalar reddedilir', () => {
    expect(() => normalizeApiOrigin('http://api.example.com', false)).toThrow(/https/)
    expect(() => normalizeApiOrigin('api.example.com', false)).toThrow(/geçerli/)
    expect(() => normalizeApiOrigin('javascript:alert(1)', false)).toThrow()
  })
})

describe('public/_headers', () => {
  const template = read('public/_headers')
  const rendered = renderHeaders(template, API)

  it('CSP satırı config/csp.ts ile BİREBİR aynıdır (sapma olamaz)', () => {
    const line = rendered.split('\n').find((l) => l.trim().startsWith('Content-Security-Policy:'))
    expect(line?.trim()).toBe(`Content-Security-Policy: ${buildCsp({ apiOrigin: API, header: true })}`)
  })

  it('yer tutucu yalnızca şablonda vardır; doldurulunca kalmaz', () => {
    expect(template).toContain(API_ORIGIN_PLACEHOLDER)
    expect(rendered).not.toContain(API_ORIGIN_PLACEHOLDER)
  })

  it('zorunlu güvenlik başlıkları tanımlıdır', () => {
    expect(rendered).toMatch(/X-Content-Type-Options: nosniff/)
    expect(rendered).toMatch(/Referrer-Policy: no-referrer/)
    expect(rendered).toMatch(/X-Frame-Options: DENY/)
    expect(rendered).toMatch(/X-Robots-Tag: noindex/)
    expect(rendered).toMatch(/Cross-Origin-Opener-Policy: same-origin/)
    expect(rendered).toMatch(/Permissions-Policy: .*camera=\(\)/)
  })

  // (GI-2) Yönetici anahtarı bu sayfada yazılır: tarayıcı paneli yalnızca HTTPS'ten açmalı. Değer API ile aynı (1 yıl, alt alanlar); `preload`
  // kök alan adında yönetilir, alt alanın başlığına eklenmez.
  it('HSTS her yolda tanımlıdır: 1 yıl, includeSubDomains, preload yok', () => {
    const [all] = rendered.split(/^\/assets\/\*$/m)
    const lines = all!.split('\n').filter((l) => l.trim().startsWith('Strict-Transport-Security:'))
    expect(lines).toHaveLength(1)
    expect(lines[0]!.trim()).toBe('Strict-Transport-Security: max-age=31536000; includeSubDomains')
    expect(rendered).not.toMatch(/Strict-Transport-Security:.*preload/)
  })

  it('HTML (her yol) no-store, yalnızca sürümlü /assets/* uzun önbellek alır', () => {
    const [all, assets] = rendered.split(/^\/assets\/\*$/m)
    expect(all).toMatch(/\n\s+Cache-Control: no-store/)
    expect(assets).toMatch(/!\s*Cache-Control/)
    expect(assets).toMatch(/Cache-Control: public, max-age=31536000, immutable/)
  })
})

describe('index.html meta CSP', () => {
  it('şablon yer tutucusu üretilen politikayla doldurulur ve meta içinde geçerlidir', () => {
    const html = read('index.html')
    expect(html).toContain('content="__CSP_CONTENT__"')
    const filled = html.replace('__CSP_CONTENT__', buildCsp({ apiOrigin: API }))
    expect(filled).toContain("connect-src https://api.foodbudy.com")
    expect(filled).not.toContain('__CSP_CONTENT__')
  })
})

describe('robots ve wrangler.jsonc', () => {
  it('robots.txt tüm tarayıcıları engeller', () => {
    expect(read('public/robots.txt')).toMatch(/User-agent: \*\s+Disallow: \//)
  })

  const wrangler = JSON.parse(
    read('wrangler.jsonc')
      .split('\n')
      .filter((line) => !/^\s*\/\//.test(line))
      .join('\n'),
  ) as { name: string; assets: { directory: string; not_found_handling: string }; workers_dev: boolean; preview_urls: boolean; routes?: unknown }

  it('Workers statik varlıkları: ad, dist dizini, SPA yedeği, workers.dev kapalı', () => {
    expect(wrangler.name).toBe('foodbudy-backpanel')
    expect(wrangler.assets).toEqual({ directory: './dist', not_found_handling: 'single-page-application' })
    expect(wrangler.workers_dev).toBe(false)
    expect(wrangler.preview_urls).toBe(false)
  })

  // Canlıya alma için `routes` AÇIKTIR: panel yalnızca backpanel.foodbudy.com özel alan adından yayımlanır (workers.dev ve önizleme
  // kapalı olduğundan rota silinirse dağıtımın erişilebilir adresi kalmaz). Başka host ya da `custom_domain` olmayan rota reddedilir.
  const routesAllowed = (routes: unknown): boolean =>
    Array.isArray(routes) && routes.length === 1 && JSON.stringify(routes[0]) === JSON.stringify({ pattern: 'backpanel.foodbudy.com', custom_domain: true })

  it('özel alan adı: routes tam olarak backpanel.foodbudy.com custom_domain', () => {
    expect(wrangler.routes).toEqual([{ pattern: 'backpanel.foodbudy.com', custom_domain: true }])
    expect(routesAllowed(wrangler.routes)).toBe(true)
  })

  it('rota doğrulaması: eksik rota, başka host/seçenek ya da fazladan rota reddedilir', () => {
    expect(routesAllowed(undefined)).toBe(false)
    expect(routesAllowed([])).toBe(false)
    expect(routesAllowed([{ pattern: 'backpanel.foodbudy.com', custom_domain: true }])).toBe(true)
    expect(routesAllowed([{ pattern: 'evil.example.com', custom_domain: true }])).toBe(false)
    expect(routesAllowed([{ pattern: 'backpanel.foodbudy.com' }])).toBe(false)
    expect(routesAllowed([{ pattern: 'backpanel.foodbudy.com', custom_domain: false }])).toBe(false)
    expect(routesAllowed([{ pattern: 'backpanel.foodbudy.com', custom_domain: true }, { pattern: 'x.foodbudy.com', custom_domain: true }])).toBe(false)
  })
})

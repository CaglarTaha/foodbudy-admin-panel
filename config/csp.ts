// İçerik Güvenlik Politikası (CSP) tek kaynağı. index.html meta etiketi ve dağıtımdaki `_headers` aynı işlevden üretilir
// (vite.config.ts); testler ikisinin birbiriyle ve politikayla tutarlılığını denetler. Tarayıcıdan YALNIZCA API köküne
// bağlanılır; üçüncü taraf betik/yazı tipi/CDN yoktur.
//
// Görseller: `img-src` yalnızca API köküne açıktır; moderatör görselleri API'nin `PUBLIC_BASE_URL` kökeninden gelir. Bu iki köken
// AYNI olmalıdır (VITE_API_BASE = PUBLIC_BASE_URL); medya ayrı bir köken kullanırsa o köken `img-src`ye eklenmelidir. Ayrıca
// API'nin `/v1/media/*` yanıtları `Cross-Origin-Resource-Policy: cross-origin` taşımalıdır (README "Sorun giderme").

export const API_ORIGIN_PLACEHOLDER = '%API_ORIGIN%'
export const DEFAULT_API_BASE = 'https://api.foodbudy.com'
/** Geliştirmede (vekil üzerinden) yerel API: görseller `PUBLIC_BASE_URL` kökeninden gelir. */
export const DEV_API_ORIGINS = ['http://localhost:4100', 'http://127.0.0.1:4100']
export const DEV_SERVER_ORIGINS = ['ws://localhost:5188', 'ws://127.0.0.1:5188']

export interface CspOptions {
  /** API kökeni (yol yok). Geliştirmede boş olabilir (istekler vekille aynı kökene gider). */
  apiOrigin: string
  /** Geliştirme sunucusu: Vite HMR için `style-src 'unsafe-inline'` ve websocket gerekir; üretimde ASLA. */
  dev?: boolean
  /** `<meta>` etiketinde `frame-ancestors` ve `upgrade-insecure-requests` yok sayılır/anlamsızdır: yalnızca başlıkta. */
  header?: boolean
}

/** `https://api.foodbudy.com/` ya da `https://api.foodbudy.com/foo` → `https://api.foodbudy.com`; geçersiz/güvensiz kök FIRLATIR. */
export function normalizeApiOrigin(raw: string | undefined, dev: boolean): string {
  const value = (raw ?? '').trim()
  if (!value) return dev ? '' : DEFAULT_API_BASE
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error(`VITE_API_BASE geçerli bir adres olmalı: "${value}"`)
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error('VITE_API_BASE https:// ile başlamalı (yalnızca localhost için http serbest)')
  }
  return url.origin
}

export function buildCsp({ apiOrigin, dev = false, header = false }: CspOptions): string {
  const apiSources = apiOrigin ? [apiOrigin] : []
  const imgSources = ["'self'", ...apiSources, ...(dev ? DEV_API_ORIGINS : [])]
  // Üretimde yalnızca API kökeni; geliştirmede vekil için 'self' (+ HMR websocket).
  const connectSources = dev ? ["'self'", ...apiSources, ...DEV_SERVER_ORIGINS] : apiSources.length > 0 ? apiSources : ["'none'"]
  const directives: string[] = [
    "default-src 'self'",
    "script-src 'self'",
    dev ? "style-src 'self' 'unsafe-inline'" : "style-src 'self'",
    `img-src ${[...new Set(imgSources)].join(' ')}`,
    `connect-src ${[...new Set(connectSources)].join(' ')}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-src 'none'",
  ]
  if (header) directives.push("frame-ancestors 'none'", 'upgrade-insecure-requests')
  return directives.join('; ')
}

/** `_headers` şablonundaki yer tutucuyu gerçek API köküyle değiştirir. */
export function renderHeaders(template: string, apiOrigin: string): string {
  return template.split(API_ORIGIN_PLACEHOLDER).join(apiOrigin)
}

/** Sunucu kökeni ve oturum sabitleri. */

export const DEFAULT_API_BASE = 'https://api.foodbudy.com'

/** Yönetici API'sinin yol öneki (`app.ts`: `/admin/v1`). */
export const ADMIN_API_PREFIX = '/admin/v1'

/** Hareketsizlikte otomatik çıkış süresi (15 dakika). */
export const IDLE_TIMEOUT_MS = 15 * 60 * 1000

/** İstek zaman aşımı. */
export const REQUEST_TIMEOUT_MS = 30_000

/**
 * API kökü: `VITE_API_BASE` (sondaki `/` atılır). Boşsa: geliştirmede `''` (aynı köken, Vite vekili `/admin`i yerel API'ye
 * iletir, CORS gerekmez), üretimde `https://api.foodbudy.com`.
 */
export function resolveApiBase(raw: string | undefined, dev: boolean): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '')
  if (trimmed) return trimmed
  return dev ? '' : DEFAULT_API_BASE
}

export const API_BASE = resolveApiBase(import.meta.env.VITE_API_BASE, import.meta.env.DEV)

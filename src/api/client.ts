import { ADMIN_API_PREFIX, REQUEST_TIMEOUT_MS } from '../lib/config'

/**
 * Tek HTTP istemcisi. Kimlik iki biçimdedir (2026-12-15): kişi hesabı oturumu (`fbadm_` önekli belirteç → `Authorization: Bearer`) ya da
 * paylaşılan yönetici anahtarı (`X-Admin-Key`; acil durum/sahip). Kimlik URL'ye, gövdeye, günlüğe ve hata iletilerine ASLA yazılmaz.
 * Hata zarfı: `{ error: { code, message, details? } }` (docs/api-contract.md §2).
 */

/** Kişi hesabı oturum belirteci öneki (sunucu `modules/admin/accounts.ts`). */
export const SESSION_TOKEN_PREFIX = 'fbadm_'

export function authHeaders(credential: string): Record<string, string> {
  return credential.startsWith(SESSION_TOKEN_PREFIX) ? { Authorization: `Bearer ${credential}` } : { 'X-Admin-Key': credential }
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export type QueryValue = string | number | boolean | null | undefined

export interface RequestOptions {
  query?: Record<string, QueryValue>
  body?: unknown
  signal?: AbortSignal
  /** Anahtarı açıkça ver (giriş doğrulaması: henüz kaydedilmemiş anahtar). */
  key?: string
  /** `401` geldiğinde oturumu kapatma kancasını ÇAĞIRMA (giriş denemesi). */
  skipUnauthorizedHandler?: boolean
  /** Kimliksiz istek (kişi hesabı girişinin ilk iki adımı). */
  anonymous?: boolean
}

export interface HttpClientOptions {
  /** `''` = aynı köken (geliştirme vekili), aksi halde `https://api.foodbudy.com`. */
  baseUrl: string
  getKey: () => string | null
  /** Kimliği doğrulanmış bir istek `401` alınca (anahtar reddedildi / ağ izni yok) çağrılır. */
  onUnauthorized?: () => void
  /** `403 PASSWORD_CHANGE_REQUIRED`: geçici parolayla girildi, önce parola değişmeli. */
  onPasswordChangeRequired?: () => void
  timeoutMs?: number
}

export interface HttpClient {
  request<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, options?: RequestOptions): Promise<T>
}

const REDACTED = '[gizli]'

/** Sunucu iletisinde (olası) anahtar kalıntısını siler: hata iletileri anahtar göstermez. */
export function redactKey(text: string, key: string | null | undefined): string {
  if (!key) return text
  return text.split(key).join(REDACTED)
}

export function buildUrl(baseUrl: string, path: string, query?: Record<string, QueryValue>): string {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue
    params.set(name, String(value))
  }
  const qs = params.toString()
  return `${baseUrl}${ADMIN_API_PREFIX}${path}${qs ? `?${qs}` : ''}`
}

function parseErrorBody(status: number, text: string, key: string): ApiError {
  let code = `HTTP_${status}`
  let message = `HTTP ${status}`
  let details: Record<string, unknown> | undefined
  try {
    const json = JSON.parse(text) as { error?: { code?: unknown; message?: unknown; details?: unknown } }
    const err = json?.error
    if (err && typeof err === 'object') {
      if (typeof err.code === 'string' && err.code) code = err.code
      if (typeof err.message === 'string' && err.message) message = err.message
      if (err.details && typeof err.details === 'object') details = err.details as Record<string, unknown>
    }
  } catch {
    // JSON olmayan gövde (vekil/WAF sayfası): yalnızca durum kodu kullanılır, gövde gösterilmez.
  }
  return new ApiError(status, code, redactKey(message, key), details)
}

export function createHttpClient(options: HttpClientOptions): HttpClient {
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS

  async function request<T>(method: string, path: string, o: RequestOptions = {}): Promise<T> {
    const key = o.anonymous ? '' : (o.key ?? options.getKey())
    if (!key && !o.anonymous) {
      if (!o.skipUnauthorizedHandler) options.onUnauthorized?.()
      throw new ApiError(401, 'NO_KEY', 'Yönetici anahtarı yok')
    }

    const headers: Record<string, string> = { Accept: 'application/json', ...(key ? authHeaders(key) : {}) }
    let body: string | undefined
    if (o.body !== undefined) {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(o.body)
    }

    // Zaman aşımı + çağıranın iptali tek denetleyicide birleşir.
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    const onCallerAbort = () => controller.abort()
    if (o.signal) {
      if (o.signal.aborted) controller.abort()
      else o.signal.addEventListener('abort', onCallerAbort, { once: true })
    }

    try {
      let res: Response
      try {
        res = await fetch(buildUrl(options.baseUrl, path, o.query), {
          method,
          headers,
          body,
          signal: controller.signal,
          // Çerez yok (anahtar başlıkta), ağ/tarayıcı önbelleği yok, yönlendirme yok (başlık başka kökene sızmasın), yönlendiren yok.
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          mode: 'cors',
        })
      } catch {
        if (timedOut) throw new ApiError(0, 'TIMEOUT', 'İstek zaman aşımına uğradı')
        if (o.signal?.aborted) throw new ApiError(0, 'ABORTED', 'İstek iptal edildi')
        throw new ApiError(0, 'NETWORK', 'Sunucuya ulaşılamadı')
      }

      if (res.status === 204) return undefined as T
      const text = await res.text()
      if (!res.ok) {
        const error = parseErrorBody(res.status, text, key ?? '')
        if (res.status === 401 && !o.skipUnauthorizedHandler) options.onUnauthorized?.()
        if (res.status === 403 && error.code === 'PASSWORD_CHANGE_REQUIRED') options.onPasswordChangeRequired?.()
        throw error
      }
      if (!text) return undefined as T
      try {
        const json = JSON.parse(text) as { data?: T }
        // Başarılı yanıtlar `{ data }` zarfındadır.
        return (json && typeof json === 'object' && 'data' in json ? json.data : json) as T
      } catch {
        throw new ApiError(res.status, 'BAD_RESPONSE', 'Sunucu yanıtı okunamadı')
      }
    } finally {
      clearTimeout(timer)
      o.signal?.removeEventListener('abort', onCallerAbort)
    }
  }

  return { request: (method, path, o) => request(method, path, o) }
}

// ─── Kullanıcıya gösterilecek hata metni (Türkçe) ─────────────────────────────

export function isAbort(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'ABORTED'
}

/** İletiyi `code`/`status`a göre çevirir; sunucunun İngilizce geliştirici iletisi ve anahtar ASLA doğrudan gösterilmez. */
export function userMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Beklenmeyen bir hata oluştu.'
  switch (error.code) {
    case 'NETWORK':
      return 'Sunucuya ulaşılamadı. Bağlantını ve API adresini kontrol et; bu adrese izin verilmemiş (CORS) olabilir.'
    case 'TIMEOUT':
      return 'İstek zaman aşımına uğradı. Biraz sonra yeniden dene.'
    case 'ABORTED':
      return 'İstek iptal edildi.'
    case 'NO_KEY':
    case 'UNAUTHORIZED':
      return 'Yönetici anahtarı geçersiz ya da bu ağdan erişime izin yok.'
    case 'BAD_RESPONSE':
      return 'Sunucu yanıtı okunamadı.'
    case 'RATE_LIMITED':
      return 'Çok fazla istek gönderildi. Bir dakika bekleyip yeniden dene.'
    case 'VALIDATION_ERROR':
      return 'Gönderilen değerler geçersiz.'
    case 'INVALID_CREDENTIALS':
      return 'E-posta, parola ya da doğrulama kodu hatalı.'
    case 'PASSWORD_CHANGE_REQUIRED':
      return 'Devam etmeden önce geçici parolanı değiştirmelisin.'
    case 'SETTING_BLOCKED':
      return 'Bu özellik henüz açılamaz: önkoşullar eksik (ayrıntı aşağıda).'
    case 'FORBIDDEN':
      return 'Bu işlem için yetkin yok (yalnızca sahip rolündeki yöneticilere açık).'
    default:
      break
  }
  const { status } = error
  if (status === 401) return 'Yönetici anahtarı geçersiz ya da bu ağdan erişime izin yok.'
  if (status === 403) return 'Bu işlem için yetkin yok.'
  if (status === 404) return 'Kayıt bulunamadı (silinmiş ya da var olmayan bir kimlik olabilir).'
  if (status === 409) return 'İşlem kaydın şu anki durumuyla çakışıyor. Sayfayı yenileyip yeniden dene.'
  if (status === 429) return 'Çok fazla istek gönderildi. Bir dakika bekleyip yeniden dene.'
  if (status === 400 || status === 422) return 'Gönderilen değerler geçersiz.'
  if (status >= 500) return 'Sunucu hatası. Biraz sonra yeniden dene.'
  return 'İstek tamamlanamadı.'
}

/** Ayrıntı satırı (hata kodu ve durum): destek/ayıklama için, anahtar içermez. */
export function errorDetail(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null
  if (error.status === 0) return `Kod: ${error.code}`
  return `Kod: ${error.code} · Durum: ${error.status}`
}

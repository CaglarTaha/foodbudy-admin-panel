/**
 * Yönetici anahtarının TEK saklama yeri: `sessionStorage` (yalnızca bu sekmeye aittir; başka sekmeyle paylaşılmaz). Sekme
 * kapanınca silinmesi GARANTİ DEĞİLDİR: tarayıcılar kapatılan sekmeyi/pencereyi "geri yükleyebilir" ve `sessionStorage` da geri
 * gelir. Bu yüzden anahtarın yanına SON ETKİNLİK zamanı da yazılır; açılışta hareketsizlik süresinden eskiyse anahtar silinir
 * (`isStoredSessionExpired`). `localStorage`, çerez, URL ve günlük KULLANILMAZ. Depolama kapalıysa/özel modda hata fırlatabilir:
 * tüm erişimler korunur ve değerler yine de bellekte (sayfa ömrü boyunca) tutulur.
 */
export const SESSION_KEY = 'foodbudy.admin.key'
/** Son etkinlik zamanı (ms, Unix): hareketsizlik sayacının kalıcılığı. Sır DEĞİLDİR. */
export const ACTIVITY_KEY = 'foodbudy.admin.lastActive'

let memoryKey: string | null = null
let memoryActivity: number | null = null

function store(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

export function readKey(): string | null {
  try {
    const value = store()?.getItem(SESSION_KEY)
    if (value) return value
  } catch {
    // depolama okunamadı: bellekteki değere düş
  }
  return memoryKey
}

export function writeKey(key: string): void {
  memoryKey = key
  try {
    store()?.setItem(SESSION_KEY, key)
  } catch {
    // depolama dolu/kapalı: oturum yalnızca bu sayfa ömrü boyunca sürer
  }
  // Giriş de bir etkinliktir: sayaç buradan başlar.
  writeLastActivity(Date.now())
}

export function clearKey(): void {
  memoryKey = null
  try {
    store()?.removeItem(SESSION_KEY)
  } catch {
    // yok say
  }
  clearLastActivity()
}

/** Kalıcı son etkinlik zamanı; yoksa/bozuksa bellekteki değer, o da yoksa `null`. */
export function readLastActivity(): number | null {
  try {
    const raw = store()?.getItem(ACTIVITY_KEY)
    if (raw) {
      const value = Number(raw)
      if (Number.isFinite(value) && value > 0) return value
    }
  } catch {
    // depolama okunamadı: bellekteki değere düş
  }
  return memoryActivity
}

export function writeLastActivity(at: number): void {
  memoryActivity = at
  try {
    store()?.setItem(ACTIVITY_KEY, String(Math.trunc(at)))
  } catch {
    // depolama dolu/kapalı: sayaç yalnızca bu sayfa ömrü boyunca bellekte kalır
  }
}

export function clearLastActivity(): void {
  memoryActivity = null
  try {
    store()?.removeItem(ACTIVITY_KEY)
  } catch {
    // yok say
  }
}

/**
 * Açılışta: kayıtlı bir anahtar var VE son etkinlikten bu yana `timeoutMs` geçmişse `true` (oturum kapatılmalı). Etkinlik damgası
 * hiç yoksa (damga yazılmadan açılmış eski oturum) süresi dolmuş SAYILMAZ; sayaç o andan başlar. Saf okuma: silme çağırana aittir.
 */
export function isStoredSessionExpired(timeoutMs: number, now: number = Date.now()): boolean {
  if (!readKey()) return false
  const last = readLastActivity()
  return last !== null && now - last >= timeoutMs
}

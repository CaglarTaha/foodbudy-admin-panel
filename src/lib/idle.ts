/**
 * Hareketsizlik sayacı: kullanıcı etkinliği (işaretçi, klavye, kaydırma, dokunma) son etkinlik zamanını günceller; zamanlayıcı
 * son etkinlikten `timeoutMs` sonra `onTimeout`u çağırır. Zamanlayıcı kendini yeniden kurar (olay başına setTimeout yok).
 * Bilgisayar uyursa/sekme arka planda dondurulursa zamanlayıcı gecikir: sekme görünür olunca ve her etkinlikte GERÇEK
 * geçen süre (Date.now) denetlenir; süre dolmuşsa oturum, etkinlik sayılmadan kapanır.
 *
 * Kalıcılık: `persist` verilirse son etkinlik zamanı EN ÇOK `persistIntervalMs`de bir ona yazılır (işaretçi hareketi saniyede
 * onlarca olay üretir; her olayda depolamaya yazılmaz) ve sayfa gizlenirken/kapanırken kalan değer tek seferde yazılır.
 * `initialActivityAt` (kalıcı depodan okunan değer) verilirse sayaç ondan sürer: sayfa yenilense ya da kapatılan sekme geri
 * yüklense de hareketsizlik süresi sıfırlanmaz.
 */
export interface IdleTimerOptions {
  timeoutMs: number
  onTimeout: () => void
  now?: () => number
  /** Önceki son etkinlik zamanı (ms). Gelecekteki değer "şimdi"ye çekilir (saat geri alınmışsa süre uzamasın). */
  initialActivityAt?: number
  persist?: (at: number) => void
  persistIntervalMs?: number
}

/** Kalıcı yazımlar arasındaki en kısa süre. */
export const PERSIST_INTERVAL_MS = 10_000

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'] as const

export function startIdleTimer({ timeoutMs, onTimeout, now = Date.now, initialActivityAt, persist, persistIntervalMs = PERSIST_INTERVAL_MS }: IdleTimerOptions): () => void {
  let last = initialActivityAt === undefined ? now() : Math.min(initialActivityAt, now())
  // Başlangıç değeri zaten kalıcı depodan geldi (ya da yeni oturum: girişte yazıldı); yalnızca SONRAKİ etkinlikler yazılır.
  let lastPersisted = last
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  const stop = () => {
    if (stopped) return
    stopped = true
    if (timer !== undefined) clearTimeout(timer)
    for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, onActivity, true)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', flush)
  }

  /** Sınırlama yüzünden henüz yazılmamış son etkinliği yazar. */
  function flush() {
    if (stopped || !persist || last <= lastPersisted) return
    persist(last)
    lastPersisted = last
  }

  const expire = () => {
    stop()
    onTimeout()
  }

  const check = () => {
    if (stopped) return
    const idle = now() - last
    if (idle >= timeoutMs) {
      expire()
      return
    }
    timer = setTimeout(check, timeoutMs - idle)
  }

  function onActivity() {
    if (stopped) return
    // Süre zaten dolmuşsa (uyku/arka plan) etkinlik oturumu YENİLEMEZ.
    if (now() - last >= timeoutMs) {
      expire()
      return
    }
    last = now()
    if (persist && last - lastPersisted >= persistIntervalMs) flush()
  }

  function onVisibility() {
    if (stopped) return
    if (document.visibilityState !== 'visible') {
      flush()
      return
    }
    if (timer !== undefined) clearTimeout(timer)
    check()
  }

  for (const name of ACTIVITY_EVENTS) window.addEventListener(name, onActivity, { capture: true, passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', flush)
  // Kalıcı değerden devam ediliyorsa kalan süre kadar bekle (zaten dolmuşsa hemen denetle).
  timer = setTimeout(check, Math.max(0, timeoutMs - (now() - last)))
  return stop
}

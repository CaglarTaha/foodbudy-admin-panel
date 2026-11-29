import { describe, expect, it, vi } from 'vitest'
import { IDLE_TIMEOUT_MS, resolveApiBase } from '../../src/lib/config'
import { startIdleTimer } from '../../src/lib/idle'
import { ACTIVITY_KEY, SESSION_KEY, clearKey, isStoredSessionExpired, readKey, readLastActivity, writeKey, writeLastActivity } from '../../src/lib/session'

describe('anahtar yaşam döngüsü (sessionStorage)', () => {
  it('yazar, okur ve siler', () => {
    expect(readKey()).toBeNull()
    writeKey('secret-key-value')
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBe('secret-key-value')
    expect(readKey()).toBe('secret-key-value')
    clearKey()
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
    expect(readKey()).toBeNull()
  })

  it('localStorage, çerez ve URL KULLANILMAZ', () => {
    writeKey('secret-key-value')
    expect(window.localStorage.length).toBe(0)
    expect(document.cookie).not.toContain('secret-key-value')
    expect(window.location.href).not.toContain('secret-key-value')
    expect(JSON.stringify(Object.entries(window.localStorage))).not.toContain('secret-key-value')
  })

  it('sessionStorage hata fırlatırsa çökmez, anahtar yalnızca bellekte tutulur', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('dolu', 'QuotaExceededError')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('erişim yok', 'SecurityError')
    })
    expect(() => writeKey('k-in-memory')).not.toThrow()
    expect(readKey()).toBe('k-in-memory')
    clearKey()
    expect(readKey()).toBeNull()
  })
})

describe('son etkinlik damgası (sessionStorage, sayaç kalıcılığı)', () => {
  const FIFTEEN = 15 * 60 * 1000

  it('anahtar yazılınca damga da yazılır, anahtar silinince damga da silinir', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_800_000_000_000)
    writeKey('secret-key-value')
    expect(window.sessionStorage.getItem(ACTIVITY_KEY)).toBe('1800000000000')
    expect(readLastActivity()).toBe(1_800_000_000_000)
    clearKey()
    expect(window.sessionStorage.getItem(ACTIVITY_KEY)).toBeNull()
    expect(readLastActivity()).toBeNull()
  })

  it('damga yalnızca sessionStorage a yazılır (localStorage kullanılmaz); anahtar değeri içermez', () => {
    writeKey('secret-key-value')
    expect(window.localStorage.length).toBe(0)
    expect(window.sessionStorage.getItem(ACTIVITY_KEY)).not.toContain('secret-key-value')
  })

  it('süresi dolmuş mu: anahtar + eski damga → evet; taze damga → hayır', () => {
    const now = 1_800_000_000_000
    writeKey('k')
    writeLastActivity(now - FIFTEEN - 1)
    expect(isStoredSessionExpired(FIFTEEN, now)).toBe(true)
    writeLastActivity(now - FIFTEEN)
    expect(isStoredSessionExpired(FIFTEEN, now)).toBe(true)
    writeLastActivity(now - FIFTEEN + 1000)
    expect(isStoredSessionExpired(FIFTEEN, now)).toBe(false)
  })

  it('anahtar yoksa ya da damga hiç yazılmamışsa (eski oturum) süresi dolmuş sayılmaz', () => {
    const now = 1_800_000_000_000
    expect(isStoredSessionExpired(FIFTEEN, now)).toBe(false)
    window.sessionStorage.setItem(SESSION_KEY, 'k')
    expect(isStoredSessionExpired(FIFTEEN, now)).toBe(false)
  })

  it('bozuk damga yok sayılır (sayısal olmayan / sıfır)', () => {
    window.sessionStorage.setItem(ACTIVITY_KEY, 'abc')
    expect(readLastActivity()).toBeNull()
    window.sessionStorage.setItem(ACTIVITY_KEY, '0')
    expect(readLastActivity()).toBeNull()
  })

  it('sessionStorage hata fırlatırsa çökmez, damga yalnızca bellekte tutulur', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('dolu', 'QuotaExceededError')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('erişim yok', 'SecurityError')
    })
    expect(() => writeLastActivity(123_456)).not.toThrow()
    expect(readLastActivity()).toBe(123_456)
    clearKey()
    expect(readLastActivity()).toBeNull()
  })
})

describe('API kökü çözümü', () => {
  it('VITE_API_BASE yoksa geliştirmede aynı köken (vekil), üretimde api.foodbudy.com', () => {
    expect(resolveApiBase(undefined, true)).toBe('')
    expect(resolveApiBase('', false)).toBe('https://api.foodbudy.com')
    expect(resolveApiBase(' https://api.example.com/// ', false)).toBe('https://api.example.com')
  })
})

describe('hareketsizlikte otomatik çıkış', () => {
  const FIFTEEN = 15 * 60 * 1000

  it('varsayılan süre 15 dakikadır', () => {
    expect(IDLE_TIMEOUT_MS).toBe(FIFTEEN)
  })

  it('süre dolunca çağrılır, etkinlik süreyi yeniler', () => {
    vi.useFakeTimers()
    const onTimeout = vi.fn()
    startIdleTimer({ timeoutMs: FIFTEEN, onTimeout })

    vi.advanceTimersByTime(FIFTEEN - 60_000)
    window.dispatchEvent(new Event('keydown'))
    vi.advanceTimersByTime(FIFTEEN - 60_000)
    expect(onTimeout).not.toHaveBeenCalled()

    vi.advanceTimersByTime(60_000)
    expect(onTimeout).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(FIFTEEN * 2)
    expect(onTimeout).toHaveBeenCalledTimes(1)
  })

  it('her etkinlik türü (fare, dokunma, kaydırma) süreyi yeniler', () => {
    vi.useFakeTimers()
    const onTimeout = vi.fn()
    startIdleTimer({ timeoutMs: 1000, onTimeout })
    for (const name of ['pointermove', 'touchstart', 'scroll', 'wheel', 'pointerdown']) {
      vi.advanceTimersByTime(900)
      window.dispatchEvent(new Event(name))
    }
    expect(onTimeout).not.toHaveBeenCalled()
  })

  it('durdurulunca çağrılmaz', () => {
    vi.useFakeTimers()
    const onTimeout = vi.fn()
    const stop = startIdleTimer({ timeoutMs: 1000, onTimeout })
    stop()
    vi.advanceTimersByTime(5000)
    expect(onTimeout).not.toHaveBeenCalled()
  })

  it('uyku/arka plan sonrası dolmuş süre etkinlikle YENİLENMEZ: oturum kapanır', () => {
    vi.useFakeTimers()
    const onTimeout = vi.fn()
    startIdleTimer({ timeoutMs: FIFTEEN, onTimeout })
    // Zamanlayıcı çalışmadan saat 20 dakika ilerler (bilgisayar uyudu).
    vi.setSystemTime(Date.now() + 20 * 60 * 1000)
    window.dispatchEvent(new Event('pointermove'))
    expect(onTimeout).toHaveBeenCalledTimes(1)
  })

  it('sekme yeniden görünür olunca süre dolmuşsa hemen kapanır', () => {
    vi.useFakeTimers()
    const onTimeout = vi.fn()
    startIdleTimer({ timeoutMs: FIFTEEN, onTimeout })
    vi.setSystemTime(Date.now() + 16 * 60 * 1000)
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(onTimeout).toHaveBeenCalledTimes(1)
  })

  describe('kalıcı sayaç', () => {
    it('son etkinliği EN ÇOK 10 saniyede bir kalıcı depoya yazar (olay başına değil)', () => {
      vi.useFakeTimers()
      const start = Date.now()
      const persist = vi.fn()
      startIdleTimer({ timeoutMs: FIFTEEN, onTimeout: vi.fn(), persist })
      // 35 saniye boyunca her saniye işaretçi hareketi: 35 olay, ama yalnızca 3 yazım (10., 20., 30. sn).
      for (let i = 0; i < 35; i++) {
        vi.advanceTimersByTime(1000)
        window.dispatchEvent(new Event('pointermove'))
      }
      expect(persist.mock.calls.map((c) => c[0] as number)).toEqual([start + 10_000, start + 20_000, start + 30_000])
    })

    it('sayfa gizlenirken / kapanırken sınırlama yüzünden yazılmamış son etkinliği yazar', () => {
      vi.useFakeTimers()
      const start = Date.now()
      const persist = vi.fn()
      startIdleTimer({ timeoutMs: FIFTEEN, onTimeout: vi.fn(), persist })
      vi.advanceTimersByTime(3000)
      window.dispatchEvent(new Event('keydown'))
      expect(persist).not.toHaveBeenCalled()
      window.dispatchEvent(new Event('pagehide'))
      expect(persist).toHaveBeenCalledTimes(1)
      expect(persist).toHaveBeenLastCalledWith(start + 3000)

      vi.advanceTimersByTime(2000)
      window.dispatchEvent(new Event('keydown'))
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      expect(persist).toHaveBeenCalledTimes(2)
      expect(persist).toHaveBeenLastCalledWith(start + 5000)
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    })

    it('yeni etkinlik yoksa gizlenirken tekrar yazmaz; durdurulunca hiç yazmaz', () => {
      vi.useFakeTimers()
      const persist = vi.fn()
      const stop = startIdleTimer({ timeoutMs: FIFTEEN, onTimeout: vi.fn(), persist })
      window.dispatchEvent(new Event('pagehide'))
      expect(persist).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1000)
      window.dispatchEvent(new Event('keydown'))
      stop()
      window.dispatchEvent(new Event('pagehide'))
      expect(persist).not.toHaveBeenCalled()
    })

    it('kalıcı değerden devam eder: 14 dakika önceki etkinlikle 1 dakika sonra kapanır', () => {
      vi.useFakeTimers()
      const onTimeout = vi.fn()
      startIdleTimer({ timeoutMs: FIFTEEN, onTimeout, initialActivityAt: Date.now() - 14 * 60 * 1000 })
      vi.advanceTimersByTime(59_000)
      expect(onTimeout).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1_000)
      expect(onTimeout).toHaveBeenCalledTimes(1)
    })

    it('kalıcı değer zaten süresi dolmuşsa hemen kapanır', () => {
      vi.useFakeTimers()
      const onTimeout = vi.fn()
      startIdleTimer({ timeoutMs: FIFTEEN, onTimeout, initialActivityAt: Date.now() - 20 * 60 * 1000 })
      vi.advanceTimersByTime(1)
      expect(onTimeout).toHaveBeenCalledTimes(1)
    })

    it('gelecekteki kalıcı değer "şimdi"ye çekilir (süre uzamaz)', () => {
      vi.useFakeTimers()
      const onTimeout = vi.fn()
      startIdleTimer({ timeoutMs: FIFTEEN, onTimeout, initialActivityAt: Date.now() + 60 * 60 * 1000 })
      vi.advanceTimersByTime(FIFTEEN)
      expect(onTimeout).toHaveBeenCalledTimes(1)
    })
  })
})

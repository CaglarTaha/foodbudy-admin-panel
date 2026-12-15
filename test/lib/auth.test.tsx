import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from '../../src/lib/auth'
import { ACTIVITY_KEY, SESSION_KEY, readKey } from '../../src/lib/session'
import { BASE, TEST_KEY, fail, installFetch, ok } from '../helpers'

const STATS = ok({ users: { total: 1 } })

function Probe() {
  const { authenticated, login, logout, notice, api } = useAuth()
  return (
    <div>
      <p data-testid="state">{authenticated ? 'in' : 'out'}</p>
      <p data-testid="notice">{notice ?? 'none'}</p>
      <button onClick={() => void login(TEST_KEY).catch(() => undefined)}>giriş</button>
      <button onClick={() => void login('wrong-key-value').catch(() => undefined)}>yanlış</button>
      <button onClick={() => logout()}>çıkış</button>
      <button onClick={() => void api.stats().catch(() => undefined)}>sayaç</button>
    </div>
  )
}

const mount = (idleTimeoutMs?: number) =>
  render(
    <AuthProvider baseUrl={BASE} idleTimeoutMs={idleTimeoutMs}>
      <Probe />
    </AuthProvider>,
  )

describe('AuthProvider', () => {
  it('başarılı girişte anahtarı yalnızca sessionStorage a yazar', async () => {
    const f = installFetch({ 'GET /admin/v1/stats': STATS })
    mount()
    expect(screen.getByTestId('state').textContent).toBe('out')
    fireEvent.click(screen.getByText('giriş'))
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('in'))
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBe(TEST_KEY)
    expect(window.localStorage.length).toBe(0)
    expect(f.calls[0]!.headers.get('x-admin-key')).toBe(TEST_KEY)
  })

  it('reddedilen anahtar kaydedilmez ve oturum açılmaz', async () => {
    const f = installFetch({ 'GET /admin/v1/stats': fail(401, 'UNAUTHORIZED') })
    mount()
    fireEvent.click(screen.getByText('yanlış'))
    await waitFor(() => expect(f.fn).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.getByTestId('state').textContent).toBe('out')
    expect(readKey()).toBeNull()
    expect(screen.getByTestId('notice').textContent).toBe('none')
  })

  it('sessionStorage daki anahtarla açılır (sayfa yenileme)', () => {
    window.sessionStorage.setItem(SESSION_KEY, TEST_KEY)
    mount()
    expect(screen.getByTestId('state').textContent).toBe('in')
  })

  it('elle çıkış anahtarı siler, bildirim göstermez', () => {
    window.sessionStorage.setItem(SESSION_KEY, TEST_KEY)
    mount()
    fireEvent.click(screen.getByText('çıkış'))
    expect(screen.getByTestId('state').textContent).toBe('out')
    expect(readKey()).toBeNull()
    expect(screen.getByTestId('notice').textContent).toBe('none')
  })

  it('hareketsizlikte anahtarı siler ve "idle" bildirimi bırakır', () => {
    vi.useFakeTimers()
    window.sessionStorage.setItem(SESSION_KEY, TEST_KEY)
    mount(60_000)
    expect(screen.getByTestId('state').textContent).toBe('in')
    act(() => {
      vi.advanceTimersByTime(59_000)
    })
    expect(screen.getByTestId('state').textContent).toBe('in')
    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    expect(screen.getByTestId('state').textContent).toBe('out')
    expect(screen.getByTestId('notice').textContent).toBe('idle')
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('etkinlik hareketsizlik süresini yeniler', () => {
    vi.useFakeTimers()
    window.sessionStorage.setItem(SESSION_KEY, TEST_KEY)
    mount(60_000)
    act(() => {
      vi.advanceTimersByTime(50_000)
      window.dispatchEvent(new Event('keydown'))
      vi.advanceTimersByTime(50_000)
    })
    expect(screen.getByTestId('state').textContent).toBe('in')
  })

  it('API 401 dönerse oturum kapanır ve "unauthorized" bildirimi bırakılır', async () => {
    installFetch({ 'GET /admin/v1/stats': fail(401, 'UNAUTHORIZED') })
    window.sessionStorage.setItem(SESSION_KEY, TEST_KEY)
    mount()
    fireEvent.click(screen.getByText('sayaç'))
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('out'))
    expect(screen.getByTestId('notice').textContent).toBe('unauthorized')
    expect(readKey()).toBeNull()
  })

  it('her istekte güncel anahtar başlığı gider', async () => {
    const f = installFetch({ 'GET /admin/v1/stats': STATS })
    window.sessionStorage.setItem(SESSION_KEY, TEST_KEY)
    mount()
    fireEvent.click(screen.getByText('sayaç'))
    fireEvent.click(screen.getByText('sayaç'))
    await waitFor(() => expect(f.calls).toHaveLength(2))
    // `/auth/me` dahil HER istek aynı başlığı taşır.
    expect([...f.calls, ...f.background].every((c) => c.headers.get('x-admin-key') === TEST_KEY)).toBe(true)
    expect(f.background.map((c) => c.url.pathname)).toContain('/admin/v1/auth/me')
  })

  describe('hareketsizlik sayacı kalıcılığı', () => {
    const MIN = 60 * 1000

    it('açılışta son etkinlik süreden eskiyse anahtar silinir, oturum açılmaz ve "idle" bildirimi bırakılır', () => {
      window.sessionStorage.setItem(SESSION_KEY, TEST_KEY)
      window.sessionStorage.setItem(ACTIVITY_KEY, String(Date.now() - 16 * MIN))
      mount()
      expect(screen.getByTestId('state').textContent).toBe('out')
      expect(screen.getByTestId('notice').textContent).toBe('idle')
      expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
      expect(window.sessionStorage.getItem(ACTIVITY_KEY)).toBeNull()
      expect(readKey()).toBeNull()
    })

    it('açılışta etkinlik tazeyse oturum sürer ve sayaç KALAN süreden devam eder (yenileme sayacı sıfırlamaz)', () => {
      vi.useFakeTimers()
      window.sessionStorage.setItem(SESSION_KEY, TEST_KEY)
      window.sessionStorage.setItem(ACTIVITY_KEY, String(Date.now() - 14 * MIN))
      mount()
      expect(screen.getByTestId('state').textContent).toBe('in')
      act(() => {
        vi.advanceTimersByTime(59_000)
      })
      expect(screen.getByTestId('state').textContent).toBe('in')
      act(() => {
        vi.advanceTimersByTime(1_000)
      })
      expect(screen.getByTestId('state').textContent).toBe('out')
      expect(screen.getByTestId('notice').textContent).toBe('idle')
      expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
      expect(window.sessionStorage.getItem(ACTIVITY_KEY)).toBeNull()
    })

    it('damga hiç yoksa (eski oturum) oturum sürer ve sayaç o andan başlar', () => {
      window.sessionStorage.setItem(SESSION_KEY, TEST_KEY)
      mount()
      expect(screen.getByTestId('state').textContent).toBe('in')
    })

    it('girişte damga yazılır; etkinlik damgayı en çok 10 saniyede bir günceller', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(1_800_000_000_000)
      installFetch({ 'GET /admin/v1/stats': STATS })
      mount()
      fireEvent.click(screen.getByText('giriş'))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(screen.getByTestId('state').textContent).toBe('in')
      const loginAt = Number(window.sessionStorage.getItem(ACTIVITY_KEY))
      expect(loginAt).toBe(1_800_000_000_000)

      act(() => {
        vi.advanceTimersByTime(3_000)
        window.dispatchEvent(new Event('keydown'))
      })
      expect(Number(window.sessionStorage.getItem(ACTIVITY_KEY))).toBe(loginAt)
      act(() => {
        vi.advanceTimersByTime(8_000)
        window.dispatchEvent(new Event('keydown'))
      })
      expect(Number(window.sessionStorage.getItem(ACTIVITY_KEY))).toBe(loginAt + 11_000)
    })

    it('çıkışta damga da silinir', () => {
      window.sessionStorage.setItem(SESSION_KEY, TEST_KEY)
      window.sessionStorage.setItem(ACTIVITY_KEY, String(Date.now()))
      mount()
      fireEvent.click(screen.getByText('çıkış'))
      expect(window.sessionStorage.getItem(ACTIVITY_KEY)).toBeNull()
    })
  })
})

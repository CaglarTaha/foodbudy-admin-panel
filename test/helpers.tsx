import { act, render } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { vi } from 'vitest'
import { App } from '../src/App'
import type { AdminProfilePhoto, AdminReport, AdminUserDetail, AdminUserListItem } from '../src/api/types'
import { AuthProvider } from '../src/lib/auth'
import { SESSION_KEY } from '../src/lib/session'

export const BASE = 'https://api.test'
/** Testlerde anahtar sızıntısı denetlenebilsin diye ayırt edilebilir bir değer. */
export const TEST_KEY = 'test-admin-key-0123456789-abcdefghijklmnopqrstuvwxyz'

export interface Call {
  method: string
  url: URL
  headers: Headers
  body: unknown
  init: RequestInit | undefined
}

export type Reply = { status?: number; body?: unknown } | Response
export type Handler = Reply | ((call: Call) => Reply | Promise<Reply>)

function jsonResponse(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
}

export const ok = (data: unknown, status = 200): Reply => ({ status, body: { data } })
export const fail = (status: number, code: string, message = 'server message'): Reply => ({ status, body: { error: { code, message } } })
export const noContent: Reply = { status: 204 }

/**
 * Her oturumda kendiliğinden yapılan istekler (2026-12-15): kim olarak girildi (`/auth/me`; paylaşılan anahtar = sahip) ve sayaçlar
 * sayfasının günlük serisi. Test kendi yanıtını verirse o kullanılır.
 */
export const DEFAULT_ROUTES: Record<string, Handler> = {
  'GET /admin/v1/auth/me': ok({ via: 'key', role: 'owner', admin: null, keyName: 'test' }),
  'GET /admin/v1/stats/daily': ok({ days: [] }),
}


/** `fetch`i yerine koyar: `"METHOD /yol"` anahtarlı yanıt tablosu; eşleşmeyen istek 599 döner (test açıkça düşer). */
export function installFetch(routes: Record<string, Handler>) {
  const calls: Call[] = []
  const background: Call[] = []
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input))
    const method = (init?.method ?? 'GET').toUpperCase()
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined
    const call: Call = { method, url, headers: new Headers(init?.headers), body, init }
    const route = `${method} ${url.pathname}`
    // Kendiliğinden yapılan istekler (test yanıt vermediyse) `calls` dizisine girmez: sayım/indeks testleri yalnızca sayfanın isteklerini görür.
    if (!routes[route] && DEFAULT_ROUTES[route]) background.push(call)
    else calls.push(call)
    const handler = routes[route] ?? DEFAULT_ROUTES[route]
    if (!handler) return jsonResponse({ error: { code: 'NOT_MOCKED', message: `${method} ${url.pathname}` } }, 599)
    const reply = typeof handler === 'function' ? await handler(call) : handler
    if (reply instanceof Response) return reply
    if (reply.status === 204) return new Response(null, { status: 204 })
    return jsonResponse(reply.body ?? {}, reply.status ?? 200)
  })
  vi.stubGlobal('fetch', fn)
  return {
    fn,
    calls,
    background,
    find: (method: string, pathname: string) => calls.filter((c) => c.method === method && c.url.pathname === pathname),
  }
}

export interface RenderAppOptions {
  /** `null` = oturum yok. Varsayılan: oturum açık (`TEST_KEY`). */
  key?: string | null
  idleTimeoutMs?: number
  /** Geçmiş girdileri (çoklu girdi + `index`: geçmişte ileri/geri gezinme testleri). Varsayılan: yalnızca `path`. */
  entries?: string[]
  /** `entries` içinde başlangıç konumu (varsayılan: sonuncu). */
  index?: number
}

/** Yönlendirici içinde `navigate`i dışarı verir (testlerde `go(-1)` = tarayıcı geri tuşu). */
function NavProbe({ holder }: { holder: { go: (delta: number) => void } }) {
  const navigate = useNavigate()
  holder.go = (delta) => navigate(delta)
  return null
}

export function renderApp(path = '/', { key = TEST_KEY, idleTimeoutMs, entries, index }: RenderAppOptions = {}) {
  if (key !== null) window.sessionStorage.setItem(SESSION_KEY, key)
  const holder = { go: (_delta: number): void => {} }
  const result = render(
    <AuthProvider baseUrl={BASE} idleTimeoutMs={idleTimeoutMs}>
      <MemoryRouter initialEntries={entries ?? [path]} initialIndex={index}>
        <NavProbe holder={holder} />
        <App />
      </MemoryRouter>
    </AuthProvider>,
  )
  return { ...result, go: (delta: number) => act(() => holder.go(delta)) }
}

// ─── Örnek veriler ───────────────────────────────────────────────────────────

export const ID_A = '11111111-1111-4111-8111-111111111111'
export const ID_B = '22222222-2222-4222-8222-222222222222'
export const ID_C = '33333333-3333-4333-8333-333333333333'

export function makeReport(overrides: Partial<AdminReport> = {}): AdminReport {
  return {
    id: 'r0000000-0000-4000-8000-000000000001',
    status: 'open',
    reason: 'harassment',
    targetType: 'message',
    targetId: 'm0000000-0000-4000-8000-000000000001',
    action: null,
    createdAt: '2026-11-20T10:00:00.000Z',
    reviewedAt: null,
    reporter: { userId: ID_A, displayName: 'Ayşe' },
    target: { userId: ID_B, displayName: 'Berk', suspended: false },
    content: { type: 'message', id: 'm0000000-0000-4000-8000-000000000001', body: 'kötü bir mesaj', kind: 'text', removed: false },
    ...overrides,
  }
}

export function makeUserItem(overrides: Partial<AdminUserListItem> = {}): AdminUserListItem {
  return { id: ID_A, displayName: 'Ayşe', emailMasked: 'a***@gmail.com', status: 'active', createdAt: '2026-10-01T09:00:00.000Z', openReportCount: 2, matchCount: 5, ...overrides }
}

export function makeUserDetail(overrides: Partial<AdminUserDetail> = {}): AdminUserDetail {
  return {
    id: ID_A,
    displayName: 'Ayşe',
    emailMasked: 'a***@gmail.com',
    emailVerified: true,
    status: 'active',
    suspendedAt: null,
    createdAt: '2026-10-01T09:00:00.000Z',
    goal: 'lose_weight',
    dietStyle: 'balanced',
    language: 'tr',
    plan: 'free',
    avatarModerated: true,
    favoriteFoods: ['kebab', 'pizza'],
    photoCount: 2,
    counts: { matches: 5, messagesSent: 120, reportsAgainst: 1, reportsFiled: 0 },
    consents: [
      { kind: 'terms', grantedAt: '2026-10-01T09:00:00.000Z', revokedAt: null },
      { kind: 'chat_media_scanning', grantedAt: '2026-10-02T09:00:00.000Z', revokedAt: '2026-10-05T09:00:00.000Z' },
    ],
    recentReportsAgainst: [{ id: 'r1', reason: 'spam_or_fake', status: 'open', createdAt: '2026-11-19T10:00:00.000Z' }],
    ...overrides,
  }
}

export function makePhoto(overrides: Partial<AdminProfilePhoto> = {}): AdminProfilePhoto {
  return { id: 'p0000000-0000-4000-8000-000000000001', url: 'https://api.test/v1/media/profile-photos/x.jpg?sig=abc', width: 800, height: 1000, position: 0, ...overrides }
}

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ReportAgainst } from '../../src/api/types'
import { ID_A, installFetch, makePhoto, makeReport, makeUserDetail, ok, renderApp } from '../helpers'

const U = `/admin/v1/users/${ID_A}`

function recent(n: number): ReportAgainst[] {
  return Array.from({ length: n }, (_, i) => ({ id: `r${i}`, reason: 'spam_or_fake', status: 'open', createdAt: '2026-11-19T10:00:00.000Z' }))
}

function routes(reportsAgainst: number, recentCount: number) {
  return {
    [`GET ${U}`]: ok(makeUserDetail({ counts: { matches: 5, messagesSent: 120, reportsAgainst, reportsFiled: 0 }, recentReportsAgainst: recent(recentCount) })),
    [`GET ${U}/profile-photos`]: ok({ photos: [makePhoto()] }),
  }
}

const section = () => screen.getByRole('heading', { name: 'Hakkındaki son şikayetler' }).closest('section') as HTMLElement

describe('Kullanıcı ayrıntısı: hakkındaki şikayetlerin tamamına bağlantı', () => {
  it('sayaç (N) gösterilen son şikayetlerden fazlaysa "Tüm şikayetleri gör (N)" kullanıcı süzgeçli şikayetlere bağlanır', async () => {
    installFetch(routes(12, 10))
    renderApp(`/kullanicilar/${ID_A}`)
    await screen.findByRole('heading', { name: 'Ayşe' })
    const link = within(section()).getByRole('link', { name: 'Tüm şikayetleri gör (12)' })
    expect(link.getAttribute('href')).toBe(`/sikayetler?targetUserId=${ID_A}`)
    // Genel kuyruk bağlantısı da kalır.
    expect(within(section()).getByRole('link', { name: 'Şikayet kuyruğuna git' })).toBeTruthy()
  })

  it('N gösterilenlere eşitse (N ≤ 10) bağlantı yok', async () => {
    installFetch(routes(10, 10))
    renderApp(`/kullanicilar/${ID_A}`)
    await screen.findByRole('heading', { name: 'Ayşe' })
    expect(within(section()).queryByRole('link', { name: /Tüm şikayetleri gör/ })).toBeNull()
  })

  it('hiç şikayet yoksa bağlantı yok', async () => {
    installFetch(routes(0, 0))
    renderApp(`/kullanicilar/${ID_A}`)
    await screen.findByRole('heading', { name: 'Ayşe' })
    expect(within(section()).getByText('Şikayet yok.')).toBeTruthy()
    expect(within(section()).queryByRole('link', { name: /Tüm şikayetleri gör/ })).toBeNull()
  })

  it('bağlantı şikayetler sayfasını bu kullanıcıyla ve tüm durumlarla açar', async () => {
    const f = installFetch({
      ...routes(12, 10),
      'GET /admin/v1/reports': ok({ items: [makeReport({ target: { userId: ID_A, displayName: 'Ayşe', suspended: false } })], nextCursor: null }),
    })
    renderApp(`/kullanicilar/${ID_A}`)
    await screen.findByRole('heading', { name: 'Ayşe' })
    fireEvent.click(within(section()).getByRole('link', { name: 'Tüm şikayetleri gör (12)' }))
    await screen.findByRole('heading', { name: 'Şikayetler' })
    await waitFor(() => expect(f.find('GET', '/admin/v1/reports')).toHaveLength(1))
    const q = f.find('GET', '/admin/v1/reports')[0]!.url.searchParams
    expect(q.get('targetUserId')).toBe(ID_A)
    expect(q.has('status')).toBe(false)
    expect((screen.getByLabelText('Durum') as HTMLSelectElement).value).toBe('all')
  })
})

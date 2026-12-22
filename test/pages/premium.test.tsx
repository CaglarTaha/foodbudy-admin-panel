import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AdminPremiumGrant, AdminUserPremium, Entitlements } from '../../src/api/types'
import { ID_A, fail, installFetch, makeUserDetail, ok, renderApp } from '../helpers'

const HOUR = 3_600_000
const iso = (offsetHours: number) => new Date(Date.now() + offsetHours * HOUR).toISOString()
/** `datetime-local` biçimi (yerel saat). */
function localInput(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`
}

function ent(overrides: Partial<Entitlements> = {}): Entitlements {
  return {
    plan: 'free',
    status: null,
    endsAt: null,
    matchLimit: 2,
    matchSlotsUsed: 1,
    source: null,
    store: null,
    productId: null,
    willRenew: null,
    trial: { available: true, hours: 24 },
    overLimit: null,
    ...overrides,
  }
}

function grant(overrides: Partial<AdminPremiumGrant> = {}): AdminPremiumGrant {
  return {
    id: 'g0000000-0000-4000-8000-000000000001',
    source: 'admin',
    startsAt: iso(-24),
    endsAt: iso(24 * 29),
    revokedAt: null,
    productId: null,
    environment: null,
    grantedBy: 'moderator-1',
    createdAt: iso(-24),
    ...overrides,
  }
}

function makePremium(overrides: Partial<AdminUserPremium> = {}): AdminUserPremium {
  return { entitlements: ent(), subscriptions: [], grants: [], overLimit: null, ...overrides }
}

const U = `/admin/v1/users/${ID_A}`
const P = `${U}/premium`

function routes(premium: AdminUserPremium | undefined, extra: Record<string, unknown> = {}) {
  return {
    [`GET ${U}`]: ok(makeUserDetail(premium ? { premium } : {})),
    [`GET ${U}/profile-photos`]: ok({ photos: [] }),
    ...extra,
  } as never
}

const section = async () => (await screen.findByRole('heading', { name: 'Premium' })).closest('section')!

describe('Kullanıcı ayrıntısı: Premium bölümü', () => {
  it('hesaplanmış hakkı, mağaza aboneliklerini ve sunucu haklarını gösterir', async () => {
    installFetch(
      routes(
        makePremium({
          entitlements: ent({
            plan: 'member',
            status: 'active',
            endsAt: iso(24 * 20),
            matchLimit: null,
            matchSlotsUsed: 4,
            source: 'subscription',
            store: 'apple',
            productId: 'com.foodbudy.premium.monthly',
            willRenew: true,
            trial: { available: false, hours: 24 },
          }),
          subscriptions: [
            { provider: 'apple', status: 'active', productId: 'com.foodbudy.premium.monthly', environment: 'sandbox', startedAt: iso(-24 * 10), endsAt: iso(24 * 20), updatedAt: iso(-1) },
            { provider: 'google', status: 'expired', productId: 'premium:weekly', environment: 'production', startedAt: iso(-24 * 60), endsAt: iso(-24 * 40), updatedAt: iso(-24 * 40) },
          ],
          grants: [
            grant({ id: 'g1', endsAt: iso(24), revokedAt: iso(-2) }),
            grant({ id: 'g2', source: 'pass', productId: 'premium_day', environment: 'production', grantedBy: null, startsAt: iso(-48), endsAt: iso(-24) }),
            grant({ id: 'g3', source: 'trial', grantedBy: null, startsAt: iso(-24 * 30), endsAt: iso(-24 * 29) }),
          ],
        }),
      ),
    )
    renderApp(`/kullanicilar/${ID_A}`)
    const s = await section()
    const kv = within(s)
    // Hesaplanmış hak
    expect(kv.getAllByText('Premium').length).toBeGreaterThan(0)
    expect(kv.getAllByText('App Store').length).toBe(2)
    expect(kv.getAllByText('com.foodbudy.premium.monthly').length).toBe(2)
    expect(kv.getByText('4 / sınırsız')).toBeTruthy()
    expect(kv.getByText('Açık')).toBeTruthy()
    expect(kv.getByText('Kullanılamaz (kullanıldı ya da şu an Premium)')).toBeTruthy()
    // Abonelik satırları: ortam (sandbox/canlı) ve durum
    const subs = kv.getByRole('table', { name: 'Mağaza abonelikleri' })
    expect(within(subs).getByText('Sandbox (test)')).toBeTruthy()
    expect(within(subs).getByText('Google Play')).toBeTruthy()
    expect(within(subs).getByText('Süresi doldu')).toBeTruthy()
    expect(within(subs).getByText('premium:weekly')).toBeTruthy()
    // Hak satırları: geri alınmış yönetici hakkı (veren anahtar adı), geçiş ve deneme
    const grants = kv.getByRole('table', { name: 'Sunucu hakları' })
    expect(within(grants).getByText(/Geri alındı/)).toBeTruthy()
    expect(within(grants).getByText('moderator-1')).toBeTruthy()
    expect(within(grants).getByText('Mağaza satın alması')).toBeTruthy()
    expect(within(grants).getByText('Kullanıcı (uygulamadan)')).toBeTruthy()
    expect(within(grants).getByText('premium_day')).toBeTruthy()
    // Etkin yönetici hakkı yok, kaynak mağaza: geri alma düğmesi kapalı ve nedeni yazılı.
    expect((kv.getByRole('button', { name: "Admin Premium'unu geri al" }) as HTMLButtonElement).disabled).toBe(true)
    expect(kv.getByText('Geri alınacak etkin yönetici hakkı yok.')).toBeTruthy()
    // Özetteki plan Türkçe etiketlidir.
    expect(screen.getByText('Ücretsiz')).toBeTruthy()
  })

  it('bitişi geçmiş ama kayıtta active görünen abonelik "Etkin" değil "Süresi doldu" gösterilir (ham durum ayrıca yazılır)', async () => {
    installFetch(
      routes(
        makePremium({
          subscriptions: [
            { provider: 'apple', status: 'active', productId: 'com.foodbudy.premium.weekly', environment: 'production', startedAt: iso(-24 * 9), endsAt: iso(-24 * 2), updatedAt: iso(-24 * 9) },
          ],
        }),
      ),
    )
    renderApp(`/kullanicilar/${ID_A}`)
    const subs = within(await section()).getByRole('table', { name: 'Mağaza abonelikleri' })
    expect(within(subs).getByText('Süresi doldu')).toBeTruthy()
    expect(within(subs).queryByText('Etkin')).toBeNull()
    expect(within(subs).getByText('active')).toBeTruthy()
  })

  it('buddy seçimi bekliyorsa uyarı ve son tarih gösterilir', async () => {
    installFetch(
      routes(makePremium({ entitlements: ent({ overLimit: { keep: 2, activeCount: 5, deadline: iso(48) } }), overLimit: { startedAt: iso(-24), deadline: iso(48) } })),
    )
    renderApp(`/kullanicilar/${ID_A}`)
    const s = await section()
    expect(within(s).getByText('Buddy seçimi bekliyor.')).toBeTruthy()
    expect(within(s).getByText(/5 aktif buddy var, 2 tanesi kalabilir/)).toBeTruthy()
  })

  it('hazır süre (7 gün): onay penceresi, POST { hours: 168 }, başarı iletisi ve yeniden yükleme', async () => {
    const f = installFetch(routes(makePremium(), { [`POST ${P}`]: ok(makePremium({ entitlements: ent({ plan: 'member', source: 'admin' }), grants: [grant()] }), 201) }))
    renderApp(`/kullanicilar/${ID_A}`)
    const s = await section()
    fireEvent.click(within(s).getByLabelText('7 gün'))
    fireEvent.click(within(s).getByRole('button', { name: 'Premium ver' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Premium verilsin mi?' })
    expect(within(dialog).getByText(/Ayşe adlı kullanıcıya 7 gün \(168 saat\) yönetici Premium/)).toBeTruthy()
    // (2026-12-03) Onay metni yeni Premium faydalarını sayar.
    expect(within(dialog).getByText(/sınırsız buddy, Premium rozeti ve yapay zekâ\s+özellikleri: günde daha fazla öğün tahmini ve vücut tipi analizi/)).toBeTruthy()
    expect(within(dialog).getByText(/Geri alınabilir/)).toBeTruthy()
    expect(f.find('POST', P)).toHaveLength(0)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Premium ver' }))
    expect(await screen.findByText(/^Premium verildi \(bitiş: /)).toBeTruthy()
    expect(f.find('POST', P)).toHaveLength(1)
    expect(f.find('POST', P)[0]!.body).toEqual({ hours: 168 })
    await waitFor(() => expect(f.find('GET', U).length).toBe(2))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('özel süre: geçersiz değerde istek gitmez; geçerli değer { hours } olarak gider', async () => {
    const f = installFetch(routes(makePremium(), { [`POST ${P}`]: ok(makePremium(), 201) }))
    renderApp(`/kullanicilar/${ID_A}`)
    const s = await section()
    fireEvent.click(within(s).getByLabelText('Özel süre (saat)'))
    const input = within(s).getByLabelText('Saat (1–8784)') as HTMLInputElement
    for (const bad of ['0', '8785', '1,5']) {
      fireEvent.change(input, { target: { value: bad } })
      fireEvent.click(within(s).getByRole('button', { name: 'Premium ver' }))
      expect(within(s).getByRole('alert').textContent).toContain('1 ile 8784 arasında')
      expect(input.getAttribute('aria-invalid')).toBe('true')
      expect(screen.queryByRole('alertdialog')).toBeNull()
    }
    fireEvent.change(input, { target: { value: '48' } })
    fireEvent.click(within(s).getByRole('button', { name: 'Premium ver' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Premium ver' }))
    await waitFor(() => expect(f.find('POST', P)).toHaveLength(1))
    expect(f.find('POST', P)[0]!.body).toEqual({ hours: 48 })
  })

  it('bitiş tarihi: geçmiş tarih reddedilir; gelecekteki tarih saat dilimli ISO { until } olarak gider', async () => {
    const f = installFetch(routes(makePremium(), { [`POST ${P}`]: ok(makePremium(), 201) }))
    renderApp(`/kullanicilar/${ID_A}`)
    const s = await section()
    fireEvent.click(within(s).getByLabelText('Bitiş tarihine kadar'))
    const input = within(s).getByLabelText('Bitiş (bu bilgisayarın saat dilimiyle)') as HTMLInputElement
    fireEvent.change(input, { target: { value: localInput(new Date(Date.now() - 2 * HOUR)) } })
    fireEvent.click(within(s).getByRole('button', { name: 'Premium ver' }))
    expect(within(s).getByRole('alert').textContent).toBe('Bitiş tarihi gelecekte olmalı.')
    const value = localInput(new Date(Date.now() + 5 * 24 * HOUR))
    fireEvent.change(input, { target: { value } })
    fireEvent.click(within(s).getByRole('button', { name: 'Premium ver' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Premium verilsin mi?' })
    expect(within(dialog).getByText(/seçilen tarihe kadar/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Premium ver' }))
    await waitFor(() => expect(f.find('POST', P)).toHaveLength(1))
    expect(f.find('POST', P)[0]!.body).toEqual({ until: new Date(value).toISOString() })
  })

  it('verme hatasında pencere açık kalır ve Türkçe hata gösterir', async () => {
    installFetch(routes(makePremium(), { [`POST ${P}`]: fail(404, 'NOT_FOUND') }))
    renderApp(`/kullanicilar/${ID_A}`)
    const s = await section()
    fireEvent.click(within(s).getByRole('button', { name: 'Premium ver' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Premium ver' }))
    await waitFor(() => expect(within(screen.getByRole('alertdialog')).getByRole('alert').textContent).toContain('Kayıt bulunamadı'))
  })

  it("geri alma: yalnızca yönetici hakkını bitirdiği açıklanır; DELETE sonrası kalan kaynak bildirilir", async () => {
    const f = installFetch(
      routes(makePremium({ entitlements: ent({ plan: 'member', source: 'admin', status: 'active', endsAt: iso(24 * 29) }), grants: [grant()] }), {
        [`DELETE ${P}`]: ok(makePremium({ entitlements: ent({ plan: 'member', source: 'subscription', store: 'google' }), grants: [grant({ revokedAt: iso(0) })] })),
      }),
    )
    renderApp(`/kullanicilar/${ID_A}`)
    const s = await section()
    const button = within(s).getByRole('button', { name: "Admin Premium'unu geri al" }) as HTMLButtonElement
    expect(button.disabled).toBe(false)
    fireEvent.click(button)
    const dialog = screen.getByRole('alertdialog', { name: "Yönetici Premium'u geri alınsın mı?" })
    expect(within(dialog).getByText(/geri ALINMAZ/).textContent).toContain('Mağaza aboneliği (App Store / Google Play)')
    expect(f.find('DELETE', P)).toHaveLength(0)
    fireEvent.click(within(dialog).getByRole('button', { name: "Admin Premium'unu geri al" }))
    expect(await screen.findByText(/Kullanıcı başka bir kaynaktan \(Mağaza aboneliği\) Premium olmaya devam ediyor/)).toBeTruthy()
    expect(f.find('DELETE', P)).toHaveLength(1)
    await waitFor(() => expect(f.find('GET', U).length).toBe(2))
  })

  it('geri alma sonrası plan düşer ve buddy seçimi başlarsa bildirilir', async () => {
    installFetch(
      routes(makePremium({ entitlements: ent({ plan: 'member', source: 'admin' }), grants: [grant()] }), {
        [`DELETE ${P}`]: ok(makePremium({ entitlements: ent({ overLimit: { keep: 2, activeCount: 4, deadline: iso(72) } }), overLimit: { startedAt: iso(0), deadline: iso(72) } })),
      }),
    )
    renderApp(`/kullanicilar/${ID_A}`)
    const s = await section()
    fireEvent.click(within(s).getByRole('button', { name: "Admin Premium'unu geri al" }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: "Admin Premium'unu geri al" }))
    expect(await screen.findByText(/kullanıcı artık ücretsiz planda\. Buddy seçimi başladı/)).toBeTruthy()
  })

  it('eski sunucu (premium alanı yok): bilgi verilir, Premium eylemleri gösterilmez', async () => {
    installFetch(routes(undefined))
    renderApp(`/kullanicilar/${ID_A}`)
    const s = await section()
    expect(within(s).getByText(/Sunucu Premium bilgisini göndermedi/)).toBeTruthy()
    expect(within(s).queryByRole('button', { name: 'Premium ver' })).toBeNull()
    expect(within(s).queryByRole('button', { name: "Admin Premium'unu geri al" })).toBeNull()
  })
})

const BASE_STATS = {
  users: { total: 1234, verified: 1000, suspended: 3, last7dSignups: 42 },
  matches: { active: 300, pending: 12 },
  messages: { last24h: 5678 },
  reports: { open: 7 },
  explore: { posts: 90 },
  profilePhotos: { total: 410 },
}
const premiumStats = (paywallEnabled: boolean) => ({ members: 61, subscriptions: 52, passes: 13, trials: 24, admin: 5, overLimit: 9, paywallEnabled })
const STATS = '/admin/v1/stats'

describe('Sayaçlar: Premium ve satış durumu', () => {
  it('Premium sayaçlarını ve satış durumunu gösterir', async () => {
    installFetch({ [`GET ${STATS}`]: ok({ ...BASE_STATS, premium: premiumStats(true) }) })
    renderApp('/')
    const group = (await screen.findByRole('heading', { name: 'Premium' })).closest('section')!
    const rows: Array<[string, string]> = [
      ['Premium üye', '61'],
      ['Mağaza aboneliği', '52'],
      ['Günlük geçiş', '13'],
      ['Ücretsiz deneme', '24'],
      ['Yönetici hakkı', '5'],
      ['Buddy seçimi bekleyen', '9'],
    ]
    for (const [label, value] of rows) {
      expect(within(group).getByText(label).nextElementSibling?.textContent).toBe(value)
    }
    // Anahtar burada değil: durum yazar, sahibe Ayarlar bağlantısı verir.
    expect(group.textContent).toContain('Premium satışı: Açık')
    expect(within(group).getByRole('link', { name: 'Ayarlarda yönet' }).getAttribute('href')).toBe('/ayarlar')
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('satış kapalıyken durum "Kapalı"; moderatör Ayarlar bağlantısını görmez', async () => {
    installFetch({
      [`GET ${STATS}`]: ok({ ...BASE_STATS, premium: premiumStats(false) }),
      'GET /admin/v1/auth/me': ok({ via: 'session', role: 'moderator', admin: null }),
    })
    renderApp('/', { key: 'fbadm_test' })
    const group = (await screen.findByRole('heading', { name: 'Premium' })).closest('section')!
    expect(group.textContent).toContain('Premium satışı: Kapalı')
    expect(within(group).queryByRole('link', { name: 'Ayarlarda yönet' })).toBeNull()
  })

  it('eski sunucu (premium alanı yok): Premium grubu çizilmez', async () => {
    installFetch({ [`GET ${STATS}`]: ok(BASE_STATS) })
    renderApp('/')
    await screen.findByRole('heading', { name: 'Kullanıcılar' })
    expect(screen.queryByRole('heading', { name: 'Premium' })).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
  })
})

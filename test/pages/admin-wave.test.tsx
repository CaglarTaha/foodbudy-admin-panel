import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AdminAccount, AdminAnnouncement, AdminSetting } from '../../src/api/types'
import { niceMax, shortDay } from '../../src/components/DailyChart'
import { SESSION_KEY } from '../../src/lib/session'
import { passwordProblem } from '../../src/pages/AccountPage'
import { draftValid } from '../../src/pages/AnnouncementsPage'
import { groupSecret } from '../../src/pages/LoginPage'
import { formatSettingValue } from '../../src/pages/SettingsPage'
import { ID_A, ID_B, fail, installFetch, makeUserDetail, noContent, ok, renderApp } from '../helpers'

/** (2026-12-15) Kişi hesabı + iki adımlı giriş, roller, ayarlar, davet listesi, yöneticiler, duyurular, yorumlar, KVKK, telefon, günlük grafik. */

const SESSION = 'fbadm_session-token-0123456789abcdefghijklmnop'
const STATS = {
  users: { total: 10, verified: 8, suspended: 0, last7dSignups: 2 },
  matches: { active: 1, pending: 0 },
  messages: { last24h: 3 },
  reports: { open: 0 },
  explore: { posts: 1 },
  profilePhotos: { total: 4 },
}

function account(overrides: Partial<AdminAccount> = {}): AdminAccount {
  return {
    id: 'a0000000-0000-4000-8000-000000000001',
    email: 'mod@foodbudy.test',
    displayName: 'Mod',
    role: 'moderator',
    totpEnabled: true,
    mustChangePassword: false,
    disabled: false,
    lastLoginAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  }
}

const meSession = (admin: AdminAccount) => ok({ via: 'session', role: admin.role, admin })

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

describe('kişi hesabıyla giriş', () => {
  it('parola → kurulum anahtarı (4lü gruplar) → kod: belirteç kaydedilir, istekler Bearer ile gider; moderatör sahip menüsünü görmez', async () => {
    const mod = account()
    const f = installFetch({
      'POST /admin/v1/auth/login': ok({ step: 'enroll', challenge: 'challenge-0123456789', secret: 'ABCDEFGHIJKLMNOP', otpauthUrl: 'otpauth://totp/Foodbudy?secret=ABCDEFGHIJKLMNOP' }),
      'POST /admin/v1/auth/totp': ok({ token: SESSION, expiresAt: '2026-12-15T22:00:00.000Z', admin: mod }),
      'GET /admin/v1/auth/me': meSession(mod),
      'GET /admin/v1/stats': ok(STATS),
    })
    renderApp('/', { key: null })
    fill('E-posta', 'mod@foodbudy.test')
    fill('Parola', 'çok-gizli-parola-123')
    fireEvent.click(screen.getByRole('button', { name: 'Devam et' }))
    expect((await screen.findByTestId('totp-secret')).textContent).toBe('ABCD EFGH IJKL MNOP')
    const login = f.find('POST', '/admin/v1/auth/login')[0]!
    expect(login.headers.get('x-admin-key')).toBeNull()
    expect(login.headers.get('authorization')).toBeNull()
    expect(login.body).toEqual({ email: 'mod@foodbudy.test', password: 'çok-gizli-parola-123' })

    fill('Doğrulama kodu', '12a3456')
    expect((screen.getByLabelText('Doğrulama kodu') as HTMLInputElement).value).toBe('123456')
    fireEvent.click(screen.getByRole('button', { name: 'Doğrula ve giriş yap' }))
    expect(await screen.findByRole('heading', { name: 'Sayaçlar' })).toBeTruthy()
    expect(f.find('POST', '/admin/v1/auth/totp')[0]!.body).toEqual({ challenge: 'challenge-0123456789', code: '123456' })
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBe(SESSION)
    // Parola hiçbir yerde saklanmaz.
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain('çok-gizli')

    const stats = f.find('GET', '/admin/v1/stats')[0]!
    expect(stats.headers.get('authorization')).toBe(`Bearer ${SESSION}`)
    expect(stats.headers.get('x-admin-key')).toBeNull()

    const nav = screen.getByRole('navigation', { name: 'Ana menü' })
    await waitFor(() => expect(within(nav).queryByRole('link', { name: 'Yorumlar' })).toBeTruthy())
    const links = within(nav).getAllByRole('link').map((a) => a.textContent)
    expect(links).toEqual(['Sayaçlar', 'Şikayetler', 'Kullanıcılar', 'İçerik', 'Yorumlar'])
    expect(screen.getByRole('link', { name: /Mod/ }).getAttribute('href')).toBe('/hesabim')
  })

  it('yanlış kod: Türkçe hata, kod alanı temizlenir, oturum açılmaz ve "reddetti" bildirimi çıkmaz', async () => {
    installFetch({
      'POST /admin/v1/auth/login': ok({ step: 'totp', challenge: 'challenge-0123456789' }),
      'POST /admin/v1/auth/totp': fail(401, 'INVALID_CREDENTIALS'),
    })
    renderApp('/giris', { key: null })
    fill('E-posta', 'mod@foodbudy.test')
    fill('Parola', 'parola-parola-1')
    fireEvent.click(screen.getByRole('button', { name: 'Devam et' }))
    await screen.findByText('Doğrulayıcı uygulamandaki 6 haneli kodu gir.')
    fill('Doğrulama kodu', '000000')
    fireEvent.click(screen.getByRole('button', { name: 'Doğrula ve giriş yap' }))
    expect(await screen.findByText('E-posta, parola ya da doğrulama kodu hatalı.')).toBeTruthy()
    expect((screen.getByLabelText('Doğrulama kodu') as HTMLInputElement).value).toBe('')
    expect(screen.queryByText(/reddetti/)).toBeNull()
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('kilitlenme (429) Türkçe gösterilir', async () => {
    installFetch({ 'POST /admin/v1/auth/login': fail(429, 'RATE_LIMITED') })
    renderApp('/giris', { key: null })
    fill('E-posta', 'mod@foodbudy.test')
    fill('Parola', 'parola-parola-1')
    fireEvent.click(screen.getByRole('button', { name: 'Devam et' }))
    expect(await screen.findByText(/Çok fazla/)).toBeTruthy()
  })

  it('kişi oturumundan çıkış sunucuda da kapatır; anahtarla girişte logout çağrılmaz', async () => {
    const f = installFetch({ 'GET /admin/v1/auth/me': meSession(account({ role: 'owner' })), 'GET /admin/v1/stats': ok(STATS), 'POST /admin/v1/auth/logout': noContent })
    renderApp('/', { key: SESSION })
    await screen.findByRole('heading', { name: 'Sayaçlar' })
    fireEvent.click(screen.getByRole('button', { name: 'Çıkış yap' }))
    await waitFor(() => expect(f.find('POST', '/admin/v1/auth/logout')).toHaveLength(1))
    expect(f.find('POST', '/admin/v1/auth/logout')[0]!.headers.get('authorization')).toBe(`Bearer ${SESSION}`)
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()

    const g = installFetch({ 'GET /admin/v1/stats': ok(STATS) })
    renderApp('/')
    await screen.findAllByRole('heading', { name: 'Sayaçlar' })
    fireEvent.click(screen.getAllByRole('button', { name: 'Çıkış yap' }).at(-1)!)
    await screen.findAllByRole('heading', { name: 'Foodbudy Yönetim' })
    expect(g.find('POST', '/admin/v1/auth/logout')).toHaveLength(0)
  })
})

describe('geçici parola ve Hesabım', () => {
  it('mustChangePassword: her sayfa Hesabım\'a yönlenir; kural ve eşleşme denetlenir; değişince serbest kalır', async () => {
    let changed = false
    const admin = () => account({ mustChangePassword: !changed })
    const f = installFetch({
      'GET /admin/v1/auth/me': () => meSession(admin()),
      'POST /admin/v1/auth/password': () => {
        changed = true
        return ok(admin())
      },
      'GET /admin/v1/stats': ok(STATS),
    })
    renderApp('/kullanicilar', { key: SESSION })
    expect(await screen.findByText(/Geçici parolayla giriş yaptın/)).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Hesabım' })).toBeTruthy()

    fill('Şu anki parola', 'gecici-parola-xyz')
    fill('Yeni parola', 'kisa')
    fill('Yeni parola (tekrar)', 'kisa')
    fireEvent.click(screen.getByRole('button', { name: 'Parolayı değiştir' }))
    expect(screen.getByRole('alert').textContent).toMatch(/en az 12/)
    fill('Yeni parola', 'uzun-ve-guclu-parola-1')
    fireEvent.click(screen.getByRole('button', { name: 'Parolayı değiştir' }))
    expect(screen.getByRole('alert').textContent).toMatch(/eşleşmiyor/)
    expect(f.find('POST', '/admin/v1/auth/password')).toHaveLength(0)

    fill('Yeni parola (tekrar)', 'uzun-ve-guclu-parola-1')
    fireEvent.click(screen.getByRole('button', { name: 'Parolayı değiştir' }))
    expect(await screen.findByText(/Parolan değişti/)).toBeTruthy()
    expect(f.find('POST', '/admin/v1/auth/password')[0]!.body).toEqual({ currentPassword: 'gecici-parola-xyz', newPassword: 'uzun-ve-guclu-parola-1' })
    await waitFor(() => expect(screen.queryByText(/Geçici parolayla giriş yaptın/)).toBeNull())
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Ana menü' })).getByRole('link', { name: 'Sayaçlar' }))
    expect(await screen.findByRole('heading', { name: 'Sayaçlar' })).toBeTruthy()
  })

  it('sunucu 403 PASSWORD_CHANGE_REQUIRED derse Hesabım\'a yönlenir', async () => {
    installFetch({ 'GET /admin/v1/auth/me': meSession(account()), 'GET /admin/v1/stats': fail(403, 'PASSWORD_CHANGE_REQUIRED') })
    renderApp('/', { key: SESSION })
    expect(await screen.findByRole('heading', { name: 'Hesabım' })).toBeTruthy()
  })

  it('moderatör sahip sayfasını açarsa uyarı görür, veri istenmez', async () => {
    const f = installFetch({ 'GET /admin/v1/auth/me': meSession(account()) })
    renderApp('/ayarlar', { key: SESSION })
    expect(await screen.findByText('Bu sayfa yalnızca sahip rolündeki yöneticilere açık.')).toBeTruthy()
    expect(f.find('GET', '/admin/v1/settings')).toHaveLength(0)
  })
})

function setting(overrides: Partial<AdminSetting> & Pick<AdminSetting, 'key' | 'kind' | 'value'>): AdminSetting {
  return { envValue: overrides.value, override: null, updatedAt: null, blockers: [], notes: [], ...overrides }
}

describe('Ayarlar', () => {
  const SETTINGS = [
    setting({ key: 'paywall_enabled', kind: 'boolean', value: false, blockers: ['Apple mağaza anahtarı eksik'] }),
    setting({ key: 'signup_mode', kind: 'enum', values: ['open', 'allowlist'], value: 'open' }),
    setting({ key: 'free_match_limit', kind: 'int', min: 1, max: 20, value: 5, envValue: 3, override: 5, updatedAt: '2026-12-14T10:00:00.000Z' }),
  ]

  it('değerleri, kaynağı ve önkoşulları gösterir; değişiklik onaydan sonra gider; ortam değerine dönüş null yollar', async () => {
    const f = installFetch({
      'GET /admin/v1/settings': ok(SETTINGS),
      'GET /admin/v1/signup-allowlist': ok({ items: [], total: 0 }),
      'PUT /admin/v1/settings/signup_mode': ok(SETTINGS[1]),
      'PUT /admin/v1/settings/free_match_limit': ok(SETTINGS[2]),
    })
    renderApp('/ayarlar')
    const paywall = (await screen.findByRole('heading', { name: 'Premium satışı' })).closest('section')!
    expect(within(paywall).getByText('Apple mağaza anahtarı eksik')).toBeTruthy()
    expect(within(paywall).getByText('ortamdan')).toBeTruthy()
    const limit = screen.getByRole('heading', { name: 'Ücretsiz buddy sınırı' }).closest('section')!
    expect(within(limit).getByText('panelden')).toBeTruthy()

    fireEvent.click(screen.getByTestId('setting-signup_mode-allowlist'))
    const dialog = screen.getByRole('alertdialog', { name: 'Ayar değişsin mi?' })
    expect(dialog.textContent).toMatch(/Herkese açık → Yalnızca davetliler/)
    expect(f.find('PUT', '/admin/v1/settings/signup_mode')).toHaveLength(0)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Değiştir' }))
    await waitFor(() => expect(f.find('PUT', '/admin/v1/settings/signup_mode')).toHaveLength(1))
    expect(f.find('PUT', '/admin/v1/settings/signup_mode')[0]!.body).toEqual({ value: 'allowlist' })

    fireEvent.click(await screen.findByTestId('setting-free_match_limit-reset'))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Değiştir' }))
    await waitFor(() => expect(f.find('PUT', '/admin/v1/settings/free_match_limit')).toHaveLength(1))
    expect(f.find('PUT', '/admin/v1/settings/free_match_limit')[0]!.body).toEqual({ value: null })
  })

  const settingsRoutes = (items: AdminSetting[]) => ({
    'GET /admin/v1/settings': ok(items),
    'GET /admin/v1/signup-allowlist': ok({ items: [], total: 0 }),
  })

  it('önkoşulu eksik özellik açılamaz (anahtar kilitli, nedeni yazar); açık olan her zaman kapatılabilir', async () => {
    installFetch(
      settingsRoutes([
        SETTINGS[0]!,
        setting({ key: 'explore_enabled', kind: 'boolean', value: true, blockers: ['Vision hesabı eksik'] }),
        setting({ key: 'phone_verification', kind: 'enum', values: ['off', 'required'], value: 'off', blockers: ['SMS sağlayıcısı hazır değil'] }),
      ]),
    )
    renderApp('/ayarlar')
    expect(((await screen.findByTestId('setting-paywall_enabled-toggle')) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByTestId('setting-explore_enabled-toggle') as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByTestId('setting-phone_verification-required') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('SMS sağlayıcısı hazır değil')).toBeTruthy()
  })

  it('sunucu yine de reddederse (409 SETTING_BLOCKED) pencere açık kalır ve Türkçe neden gösterilir', async () => {
    installFetch({ ...settingsRoutes([setting({ key: 'explore_enabled', kind: 'boolean', value: false })]), 'PUT /admin/v1/settings/explore_enabled': fail(409, 'SETTING_BLOCKED') })
    renderApp('/ayarlar')
    fireEvent.click(await screen.findByTestId('setting-explore_enabled-toggle'))
    const dialog = screen.getByRole('alertdialog', { name: 'Keşfet açılsın mı?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Aç' }))
    expect(await within(dialog).findByText(/önkoşullar eksik/)).toBeTruthy()
  })

  it('uygulama içi afiş: açıkken kapatılır (kırmızı), kapalıyken açılır (yeşil); notu onay penceresinde yazar', async () => {
    let on = true
    const f = installFetch({
      ...settingsRoutes([]),
      'GET /admin/v1/settings': () => ok([setting({ key: 'promo_banner_enabled', kind: 'boolean', value: on, envValue: true, notes: ['Eski sürümlerde afiş görünmeye devam eder.'] })]),
      'PUT /admin/v1/settings/promo_banner_enabled': (call) => {
        on = (call.body as { value: boolean }).value
        return ok(setting({ key: 'promo_banner_enabled', kind: 'boolean', value: on }))
      },
    })
    renderApp('/ayarlar')
    const toggle = await screen.findByRole('switch', { name: 'Uygulama içi afiş' })
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    expect(within(screen.getByRole('heading', { name: 'Uygulama' }).closest('section')!).getByText(/Diyet programları listesinin sonundaki/)).toBeTruthy()
    fireEvent.click(toggle)
    const off = screen.getByRole('alertdialog', { name: 'Uygulama içi afiş kapatılsın mı?' })
    expect(within(off).getByText('Eski sürümlerde afiş görünmeye devam eder.')).toBeTruthy()
    expect(within(off).getByRole('button', { name: 'Kapat' }).className).toContain('btn-danger')
    fireEvent.click(within(off).getByRole('button', { name: 'Kapat' }))
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Uygulama içi afiş' }).getAttribute('aria-checked')).toBe('false'))
    fireEvent.click(screen.getByRole('switch', { name: 'Uygulama içi afiş' }))
    const open = within(screen.getByRole('alertdialog', { name: 'Uygulama içi afiş açılsın mı?' })).getByRole('button', { name: 'Aç' })
    expect(open.className).toContain('btn-primary')
    fireEvent.click(open)
    await waitFor(() => expect(f.find('PUT', '/admin/v1/settings/promo_banner_enabled').map((c) => c.body)).toEqual([{ value: false }, { value: true }]))
  })

  it('Premium satışını kapatmak "anladım" işaretlenmeden onaylanamaz; açmada kutu yoktur', async () => {
    const f = installFetch({
      ...settingsRoutes([setting({ key: 'paywall_enabled', kind: 'boolean', value: true, notes: ['Eksik: webhook'] })]),
      'PUT /admin/v1/settings/paywall_enabled': ok(setting({ key: 'paywall_enabled', kind: 'boolean', value: false })),
    })
    renderApp('/ayarlar')
    fireEvent.click(await screen.findByRole('switch', { name: 'Premium satışı' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Premium satışı kapatılsın mı?' })
    const confirm = within(dialog).getByRole('button', { name: 'Kapat' }) as HTMLButtonElement
    expect(within(dialog).getByText(/Mevcut aboneler/)).toBeTruthy()
    expect(confirm.disabled).toBe(true)
    fireEvent.click(confirm)
    expect(f.find('PUT', '/admin/v1/settings/paywall_enabled')).toHaveLength(0)
    fireEvent.click(within(dialog).getByLabelText(/gizleneceğini anladım/))
    fireEvent.click(confirm)
    await waitFor(() => expect(f.find('PUT', '/admin/v1/settings/paywall_enabled')[0]?.body).toEqual({ value: false }))
  })

  it('ortamda kapalı bir özelliğin panel değerini kaldırmak da "kapatma" sayılır: satışta kutu istenir, düğme kırmızı', async () => {
    installFetch(settingsRoutes([setting({ key: 'paywall_enabled', kind: 'boolean', value: true, envValue: false, override: true })]))
    renderApp('/ayarlar')
    fireEvent.click(await screen.findByTestId('setting-paywall_enabled-reset'))
    const confirm = within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Değiştir' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    expect(confirm.className).toContain('btn-danger')
  })

  it('ayarlar gruplanır; tanınmayan anahtar "Diğer"de görünür; sınırda geçersiz ya da aynı değer kaydedilemez', async () => {
    installFetch(settingsRoutes([...SETTINGS, setting({ key: 'yeni_ayar', kind: 'boolean', value: false })]))
    renderApp('/ayarlar')
    await screen.findByRole('heading', { name: 'yeni_ayar' })
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent?.trim()).slice(0, 3)).toEqual(['Üyelik ve güvenlik', 'Sınırlar', 'Diğer'])
    const save = screen.getByRole('button', { name: 'Kaydet' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    fill('Ücretsiz buddy sınırı: yeni değer', '99')
    expect(save.disabled).toBe(true)
    fill('Ücretsiz buddy sınırı: yeni değer', '7')
    expect(save.disabled).toBe(false)
  })

  it('davet listesi: ekler, onayla çıkarır', async () => {
    const f = installFetch({
      'GET /admin/v1/settings': ok(SETTINGS),
      'GET /admin/v1/signup-allowlist': ok({ items: [{ email: 'ece@example.test', note: 'beta', addedBy: 'owner@x', createdAt: '2026-12-10T10:00:00.000Z' }], total: 1 }),
      'POST /admin/v1/signup-allowlist': ok({ email: 'yeni@example.test', note: null, addedBy: 'key', createdAt: '2026-12-15T10:00:00.000Z' }, 201),
      'POST /admin/v1/signup-allowlist/remove': noContent,
    })
    renderApp('/ayarlar')
    expect(await screen.findByText('ece@example.test')).toBeTruthy()
    fill('E-posta', ' yeni@example.test ')
    fireEvent.click(screen.getByRole('button', { name: 'Ekle' }))
    await waitFor(() => expect(f.find('POST', '/admin/v1/signup-allowlist')).toHaveLength(1))
    expect(f.find('POST', '/admin/v1/signup-allowlist')[0]!.body).toEqual({ email: 'yeni@example.test' })

    fireEvent.click(screen.getByRole('button', { name: 'ece@example.test adresini listeden çıkar' }))
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Listeden çıkarılsın mı?' })).getByRole('button', { name: 'Çıkar' }))
    await waitFor(() => expect(f.find('POST', '/admin/v1/signup-allowlist/remove')).toHaveLength(1))
    expect(f.find('POST', '/admin/v1/signup-allowlist/remove')[0]!.body).toEqual({ email: 'ece@example.test' })
  })
})

describe('Yöneticiler', () => {
  it('yeni hesap geçici parolayı bir kez gösterir; kendini devre dışı bırakma düğmesi yoktur; sıfırlama onayla gider', async () => {
    const self = account({ id: 'a0000000-0000-4000-8000-0000000000aa', role: 'owner', displayName: 'Taha', email: 'owner@foodbudy.test' })
    const other = account()
    const f = installFetch({
      'GET /admin/v1/auth/me': meSession(self),
      'GET /admin/v1/admins': ok([self, other]),
      'POST /admin/v1/admins': ok({ admin: account({ id: 'a0000000-0000-4000-8000-0000000000bb', email: 'yeni@foodbudy.test', mustChangePassword: true, totpEnabled: false }), temporaryPassword: 'Gecici-Parola-987654' }, 201),
      [`POST /admin/v1/admins/${other.id}/reset`]: ok({ admin: other, temporaryPassword: null }),
    })
    renderApp('/yoneticiler', { key: SESSION })
    const selfRow = (await screen.findByText('owner@foodbudy.test')).closest('tr')!
    expect(within(selfRow).queryByRole('button', { name: 'Devre dışı bırak' })).toBeNull()
    expect(within(selfRow).queryByRole('button', { name: 'Moderatör yap' })).toBeNull()
    const otherRow = screen.getByText('mod@foodbudy.test').closest('tr')!
    expect(within(otherRow).getByRole('button', { name: 'Devre dışı bırak' })).toBeTruthy()

    fill('E-posta', 'yeni@foodbudy.test')
    fill('Ad', 'Yeni')
    fireEvent.click(screen.getByRole('button', { name: 'Hesap aç' }))
    expect((await screen.findByTestId('temp-password')).textContent).toBe('Gecici-Parola-987654')
    expect(f.find('POST', '/admin/v1/admins')[0]!.body).toEqual({ email: 'yeni@foodbudy.test', displayName: 'Yeni', role: 'moderator' })
    fireEvent.click(screen.getByRole('button', { name: 'Tamam, ilettim' }))
    expect(screen.queryByTestId('temp-password')).toBeNull()

    fireEvent.click(within(otherRow).getByRole('button', { name: '2 adımı sıfırla' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toMatch(/iki adımlı giriş yeniden kurulur/)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Onayla' }))
    await waitFor(() => expect(f.find('POST', `/admin/v1/admins/${other.id}/reset`)).toHaveLength(1))
    expect(f.find('POST', `/admin/v1/admins/${other.id}/reset`)[0]!.body).toEqual({ password: false, totp: true })
  })
})

function announcement(overrides: Partial<AdminAnnouncement> = {}): AdminAnnouncement {
  return {
    id: 'n0000000-0000-4000-8000-000000000001',
    titleTr: 'Yeni özellik',
    bodyTr: 'Keşfet yenilendi',
    titleEn: 'New',
    bodyEn: 'Explore refreshed',
    createdBy: 'owner@x',
    status: 'queued',
    recipients: 0,
    delivered: 0,
    createdAt: '2026-12-15T09:00:00.000Z',
    startedAt: null,
    finishedAt: null,
    ...overrides,
  }
}

describe('Duyurular', () => {
  it('dört alan dolmadan gönderilemez; onaydan sonra kırpılmış gövde gider; sıradaki durdurulabilir', async () => {
    const f = installFetch({
      'GET /admin/v1/announcements': ok([announcement(), announcement({ id: 'n0000000-0000-4000-8000-000000000002', status: 'done', recipients: 120, delivered: 118 })]),
      'POST /admin/v1/announcements': ok(announcement(), 201),
      'POST /admin/v1/announcements/n0000000-0000-4000-8000-000000000001/cancel': ok(announcement({ status: 'cancelled' })),
    })
    renderApp('/duyurular')
    expect(await screen.findByText('120 / 118')).toBeTruthy()
    const send = screen.getByRole('button', { name: 'Gönder…' }) as HTMLButtonElement
    fill('Başlık', ' Merhaba ')
    fill('Metin', 'Yeni sürüm çıktı')
    fill('Title', 'Hello')
    expect(send.disabled).toBe(true)
    fill('Body', 'New version')
    expect(send.disabled).toBe(false)
    fireEvent.click(send)
    const dialog = screen.getByRole('alertdialog', { name: 'Duyuru herkese gönderilsin mi?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gönder' }))
    expect(await screen.findByText(/sıraya alındı/)).toBeTruthy()
    expect(f.find('POST', '/admin/v1/announcements')[0]!.body).toEqual({ titleTr: 'Merhaba', bodyTr: 'Yeni sürüm çıktı', titleEn: 'Hello', bodyEn: 'New version' })

    fireEvent.click(screen.getByRole('button', { name: 'Durdur' }))
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Gönderim durdurulsun mu?' })).getByRole('button', { name: 'Durdur' }))
    await waitFor(() => expect(f.find('POST', '/admin/v1/announcements/n0000000-0000-4000-8000-000000000001/cancel')).toHaveLength(1))
  })
})

describe('Yorumlar', () => {
  const COMMENT_ID = 'c0000000-0000-4000-8000-000000000001'
  it('Keşfet yorumunu onayla kaldırır; öğün yorumu yalnızca geçerli kimlikle kaldırılır', async () => {
    const f = installFetch({
      'GET /admin/v1/explore/comments': ok({ items: [{ id: COMMENT_ID, postId: 'p1', parentId: null, authorId: ID_A, authorDisplayName: 'Ayşe', body: 'kaba yorum', status: 'published', removedReason: null, createdAt: '2026-12-15T09:00:00.000Z' }], nextCursor: null }),
      [`DELETE /admin/v1/explore/comments/${COMMENT_ID}`]: noContent,
      [`DELETE /admin/v1/meal-comments/${ID_B}`]: noContent,
    })
    renderApp('/yorumlar')
    expect(await screen.findByText('kaba yorum')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Kaldır' }))
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Yorum kaldırılsın mı?' })).getByRole('button', { name: 'Kaldır' }))
    await waitFor(() => expect(screen.queryByText('kaba yorum')).toBeNull())
    expect(f.find('DELETE', `/admin/v1/explore/comments/${COMMENT_ID}`)).toHaveLength(1)

    const submit = screen.getByRole('button', { name: 'Kaldır…' }) as HTMLButtonElement
    fill('Yorum kimliği', 'gecersiz')
    expect(submit.disabled).toBe(true)
    fill('Yorum kimliği', ` ${ID_B.toUpperCase()} `)
    fireEvent.click(submit)
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Öğün yorumu kaldırılsın mı?' })).getByRole('button', { name: 'Kaldır' }))
    expect(await screen.findByText('Yorum kaldırıldı.')).toBeTruthy()
    expect(f.find('DELETE', `/admin/v1/meal-comments/${ID_B}`)).toHaveLength(1)
  })
})

describe('Kullanıcı ayrıntısı: telefon, oturumlar, KVKK', () => {
  const U = `/admin/v1/users/${ID_A}`
  const detail = makeUserDetail({
    phone: { verified: true, masked: '+90 5** *** ** 67', verifiedAt: '2026-12-14T10:00:00.000Z' },
    authMethods: ['password', 'google'],
    sessions: [{ platform: 'ios', startedAt: '2026-12-14T10:00:00.000Z', lastRefreshAt: '2026-12-15T08:00:00.000Z' }],
    devices: [{ platform: 'android', lastSeenAt: '2026-12-15T08:00:00.000Z' }],
    purchaseAcknowledgements: [{ productId: 'foodbudy_premium_monthly', version: '2026-11-29', platform: 'ios', appVersion: '1.2.0', acceptedAt: '2026-12-01T10:00:00.000Z' }],
  })

  it('sahip: hesap bilgileri görünür; telefon sıfırlanır; döküm indirilir; silme yalnızca kimlik aynen yazılınca açılır', async () => {
    const createUrl = vi.fn(() => 'blob:x')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }))
    const f = installFetch({
      [`GET ${U}`]: ok(detail),
      [`GET ${U}/profile-photos`]: ok({ photos: [] }),
      [`POST ${U}/reset-phone`]: noContent,
      [`GET ${U}/export`]: ok({ hesap: { id: ID_A } }),
      [`POST ${U}/delete`]: ok({ storageFailures: 0 }),
      'GET /admin/v1/users': ok({ items: [], nextCursor: null }),
    })
    renderApp(`/kullanicilar/${ID_A}`)
    const account = (await screen.findByRole('heading', { name: 'Hesap ve giriş' })).closest('section')!
    expect(within(account).getByText('+90 5** *** ** 67')).toBeTruthy()
    expect(within(account).getByText('E-posta + parola, Google')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Açık oturumlar (1)' })).toBeTruthy()
    expect(screen.getByText('foodbudy_premium_monthly')).toBeTruthy()

    fireEvent.click(within(account).getByRole('button', { name: 'Telefonu sıfırla' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sıfırla' }))
    await waitFor(() => expect(f.find('POST', `${U}/reset-phone`)).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Veri dökümünü indir (JSON)' }))
    expect(await screen.findByText(/Veri dökümü indirildi/)).toBeTruthy()
    expect(createUrl).toHaveBeenCalledTimes(1)

    const del = screen.getByRole('button', { name: 'Hesabı sil…' }) as HTMLButtonElement
    expect(del.disabled).toBe(true)
    fill('Kullanıcı kimliği', ID_B)
    expect(del.disabled).toBe(true)
    fill('Kullanıcı kimliği', ID_A)
    fireEvent.change(screen.getByLabelText('Neden'), { target: { value: 'email_request' } })
    fireEvent.click(del)
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Hesap kalıcı olarak silinsin mi?' })).getByRole('button', { name: 'Kalıcı olarak sil' }))
    expect(await screen.findByText('Hesap ve verileri silindi.')).toBeTruthy()
    expect(f.find('POST', `${U}/delete`)[0]!.body).toEqual({ confirmUserId: ID_A, reason: 'email_request' })
  })

  it('moderatör: KVKK bölümü ve telefon sıfırlama görünmez', async () => {
    installFetch({ 'GET /admin/v1/auth/me': meSession(account()), [`GET ${U}`]: ok(detail), [`GET ${U}/profile-photos`]: ok({ photos: [] }) })
    renderApp(`/kullanicilar/${ID_A}`, { key: SESSION })
    await screen.findByRole('heading', { name: 'Hesap ve giriş' })
    expect(screen.queryByRole('heading', { name: 'KVKK işlemleri' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Telefonu sıfırla' })).toBeNull()
  })

  it('eski sunucu yeni alanları vermezse bölümler çizilmez', async () => {
    installFetch({ [`GET ${U}`]: ok(makeUserDetail()), [`GET ${U}/profile-photos`]: ok({ photos: [] }) })
    renderApp(`/kullanicilar/${ID_A}`)
    await screen.findByRole('heading', { name: 'Ayşe' })
    expect(screen.queryByRole('heading', { name: 'Hesap ve giriş' })).toBeNull()
    expect(screen.queryByRole('heading', { name: /Açık oturumlar/ })).toBeNull()
  })
})

describe('Sayaçlar: telefon kartı ve günlük grafik', () => {
  it('SMS sayaçları, sağlayıcı notu ve 30 günlük seri (sekme değişince toplam değişir)', async () => {
    installFetch({
      'GET /admin/v1/stats': ok({ ...STATS, phone: { sms24h: 4, verifiedUsers: 9, provider: 'verimor', smsBalance: 1500 } }),
      'GET /admin/v1/stats/daily': ok({
        days: [
          { day: '2026-12-14', signups: 2, meals: 5, messages: 7, matches: 1 },
          { day: '2026-12-15', signups: 3, meals: 1, messages: 0, matches: 0 },
        ],
      }),
    })
    renderApp('/')
    const phone = (await screen.findByRole('heading', { name: 'Telefon doğrulaması' })).closest('section')!
    expect(within(phone).getByText('1.500')).toBeTruthy()
    expect(within(phone).getByText(/Verimor/)).toBeTruthy()
    const chart = (await screen.findByRole('heading', { name: 'Son 2 gün' })).closest('section')!
    expect(within(chart).getByRole('img').getAttribute('aria-label')).toBe('Yeni kayıt, son 2 gün, toplam 5')
    fireEvent.click(within(chart).getByRole('tab', { name: 'Paylaşılan öğün' }))
    expect(within(chart).getByRole('img').getAttribute('aria-label')).toBe('Paylaşılan öğün, son 2 gün, toplam 6')
  })
})

describe('yardımcılar', () => {
  it('groupSecret, passwordProblem, niceMax, shortDay, formatSettingValue, draftValid', () => {
    expect(groupSecret('ABCDEFGHIJ')).toBe('ABCD EFGH IJ')
    expect(passwordProblem('kisa', 'a@b.c')).toMatch(/12/)
    expect(passwordProblem('taha-cok-uzun-parola', 'taha@foodbudy.com')).toMatch(/e-posta/)
    expect(passwordProblem('cok-uzun-ve-guclu-1', 'taha@foodbudy.com')).toBeNull()
    expect([niceMax(0), niceMax(1), niceMax(7), niceMax(13), niceMax(240), niceMax(1001)]).toEqual([1, 1, 10, 20, 250, 2000])
    expect(shortDay('2026-12-05')).toBe('05.12')
    expect([formatSettingValue(true), formatSettingValue(false), formatSettingValue('allowlist'), formatSettingValue(3), formatSettingValue(null)]).toEqual(['Açık', 'Kapalı', 'Yalnızca davetliler', '3', '—'])
    expect(draftValid({ titleTr: 'a', bodyTr: 'b', titleEn: 'c', bodyEn: ' ' })).toBe(false)
    expect(draftValid({ titleTr: 'a', bodyTr: 'b', titleEn: 'c', bodyEn: 'd' })).toBe(true)
    expect(draftValid({ titleTr: 'x'.repeat(81), bodyTr: 'b', titleEn: 'c', bodyEn: 'd' })).toBe(false)
  })
})

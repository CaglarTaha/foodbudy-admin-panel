import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ACTIVITY_KEY, SESSION_KEY } from '../../src/lib/session'
import { TEST_KEY, fail, installFetch, ok, renderApp } from '../helpers'

const STATS = {
  users: { total: 1234, verified: 1000, suspended: 3, last7dSignups: 42 },
  matches: { active: 300, pending: 12 },
  messages: { last24h: 5678 },
  reports: { open: 7 },
  explore: { posts: 90 },
  profilePhotos: { total: 410 },
}

/** Giriş ekranı varsayılan olarak kişi hesabı sekmesiyle açılır (2026-12-15); anahtar alanı için ikinci sekmeye geçilir. */
function keyField(): HTMLInputElement {
  const tab = screen.queryByRole('tab', { name: /Yönetici anahtarıyla/ })
  if (tab && tab.getAttribute('aria-selected') !== 'true') fireEvent.click(tab)
  return screen.getByLabelText('Yönetici anahtarı') as HTMLInputElement
}

describe('Giriş sayfası', () => {
  it('oturum yokken korumalı sayfalardan giriş ekranına yönlendirir', () => {
    renderApp('/kullanicilar', { key: null })
    expect(screen.getByRole('heading', { name: 'Foodbudy Yönetim' })).toBeTruthy()
    expect(keyField()).toBeTruthy()
  })

  it('anahtar alanı parola türündedir, otomatik tamamlama kapalıdır', () => {
    renderApp('/giris', { key: null })
    const input = keyField()
    expect(input.type).toBe('password')
    expect(input.getAttribute('autocomplete')).toBe('off')
    expect(input.getAttribute('spellcheck')).toBe('false')
  })

  it('yanlış anahtarda Türkçe hata gösterir, anahtarı ekranda ve depoda tutmaz', async () => {
    installFetch({ 'GET /admin/v1/stats': fail(401, 'UNAUTHORIZED', 'Invalid admin key') })
    const { container } = renderApp('/giris', { key: null })
    fireEvent.change(keyField(), { target: { value: TEST_KEY } })
    fireEvent.click(screen.getByRole('button', { name: 'Giriş yap' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Yönetici anahtarı geçersiz ya da bu ağdan erişime izin yok.')
    expect(alert.textContent).not.toContain('Invalid admin key')
    expect(container.textContent).not.toContain(TEST_KEY)
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('ağ hatasında anahtarın reddedildiği söylenmez', async () => {
    installFetch({ 'GET /admin/v1/stats': () => Promise.reject(new TypeError('Failed to fetch')) })
    renderApp('/giris', { key: null })
    fireEvent.change(keyField(), { target: { value: TEST_KEY } })
    fireEvent.click(screen.getByRole('button', { name: 'Giriş yap' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Sunucuya ulaşılamadı')
  })

  it('doğru anahtarla girer, sayaçlar sayfasını açar ve anahtarı yalnızca sessionStorage a yazar', async () => {
    installFetch({ 'GET /admin/v1/stats': ok(STATS) })
    renderApp('/giris', { key: null })
    fireEvent.change(keyField(), { target: { value: `  ${TEST_KEY}  ` } })
    fireEvent.click(screen.getByRole('button', { name: 'Giriş yap' }))
    expect(await screen.findByRole('heading', { name: 'Sayaçlar' })).toBeTruthy()
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBe(TEST_KEY)
    expect(window.localStorage.length).toBe(0)
  })

  it('anahtar boşken gönder düğmesi kapalıdır', () => {
    renderApp('/giris', { key: null })
    keyField()
    expect((screen.getByRole('button', { name: 'Giriş yap' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('sunucu anahtarı sonradan reddederse giriş ekranına döner ve nedeni söyler', async () => {
    installFetch({ 'GET /admin/v1/stats': fail(401, 'UNAUTHORIZED') })
    renderApp('/')
    expect(await screen.findByText(/Sunucu oturumu ya da yönetici anahtarını reddetti/)).toBeTruthy()
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('çıkış yap düğmesi anahtarı siler ve giriş ekranına döner', async () => {
    installFetch({ 'GET /admin/v1/stats': ok(STATS) })
    renderApp('/')
    await screen.findByRole('heading', { name: 'Sayaçlar' })
    fireEvent.click(screen.getByRole('button', { name: 'Çıkış yap' }))
    expect(await screen.findByRole('heading', { name: 'Foodbudy Yönetim' })).toBeTruthy()
    expect(keyField()).toBeTruthy()
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })
})

describe('Sayaçlar sayfası', () => {
  it('tüm sayaç gruplarını gösterir', async () => {
    installFetch({ 'GET /admin/v1/stats': ok(STATS) })
    renderApp('/')
    expect(await screen.findByRole('heading', { name: 'Kullanıcılar' })).toBeTruthy()
    const users = screen.getByRole('heading', { name: 'Kullanıcılar' }).closest('section')!
    expect(within(users).getByText('1.234')).toBeTruthy()
    expect(within(users).getByText('Son 7 günde kayıt')).toBeTruthy()
    expect(within(users).getByText('42')).toBeTruthy()
    for (const name of ['Eşleşmeler', 'Mesajlar', 'Şikayetler', 'Keşfet', 'Profil fotoğrafları']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy()
    }
    expect(screen.getByText('5.678')).toBeTruthy()
    expect(screen.getByRole('link', { name: '7' }).getAttribute('href')).toBe('/sikayetler')
  })

  it('yapay zekâ kartı (2026-12-03): son 24 saat sayaçları ve anlamı; kart adı başlıktan gelir', async () => {
    installFetch({
      'GET /admin/v1/stats': ok({ ...STATS, ai: { mealEstimates24h: 37, bodyTypes24h: 4, inputTokens24h: 123456, outputTokens24h: 7890 } }),
    })
    renderApp('/')
    const card = (await screen.findByRole('heading', { name: 'Yapay zekâ (24 saat)' })).closest('section')!
    const rows: Array<[string, string]> = [
      ['Öğün tahmini', '37'],
      ['Vücut tipi analizi', '4'],
      ['Giriş token', '123.456'],
      ['Çıkış token', '7.890'],
    ]
    for (const [label, value] of rows) {
      expect(within(card).getByText(label).nextElementSibling?.textContent).toBe(value)
    }
    expect(within(card).getByText(/Kullanıcı ve içerik bilgisi gösterilmez/)).toBeTruthy()
    // Kart kimlikleri boşluk içermez: boşluklu başlıklarda da `aria-labelledby` kartı adlandırır.
    expect(screen.getByRole('region', { name: 'Yapay zekâ (24 saat)' })).toBe(card)
    expect(screen.getByRole('region', { name: 'Profil fotoğrafları' })).toBeTruthy()
  })

  it('eski sunucu (ai alanı yok): yapay zekâ kartı çizilmez', async () => {
    installFetch({ 'GET /admin/v1/stats': ok(STATS) })
    renderApp('/')
    await screen.findByRole('heading', { name: 'Kullanıcılar' })
    expect(screen.queryByRole('heading', { name: 'Yapay zekâ (24 saat)' })).toBeNull()
  })

  it('hatada Türkçe bildirim ve "Yeniden dene" gösterir; yeniden denemek yükler', async () => {
    let attempt = 0
    installFetch({ 'GET /admin/v1/stats': () => (++attempt === 1 ? fail(500, 'INTERNAL') : ok(STATS)) })
    renderApp('/')
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Sunucu hatası')
    expect(alert.textContent).toContain('Kod: INTERNAL')
    fireEvent.click(within(alert).getByRole('button', { name: 'Yeniden dene' }))
    expect(await screen.findByText('1.234')).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('gezinti bağlantıları ve atlama bağlantısı vardır; geçerli sayfa işaretlenir', async () => {
    installFetch({ 'GET /admin/v1/stats': ok(STATS) })
    renderApp('/')
    await screen.findByRole('heading', { name: 'Sayaçlar' })
    const nav = screen.getByRole('navigation', { name: 'Ana menü' })
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Sayaçlar', 'Şikayetler', 'Kullanıcılar', 'İçerik', 'Yorumlar', 'Duyurular', 'Ayarlar', 'Yöneticiler', 'Denetim izi'])
    expect(within(nav).getByRole('link', { name: 'Sayaçlar' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'İçeriğe geç' }).getAttribute('href')).toBe('#main')
  })
})

describe('Geri yüklenen eski oturum', () => {
  it('süresi dolmuş oturum (kapatılan sekme geri yüklendi): giriş ekranı hareketsizlik bildirimiyle açılır, anahtar silinir', () => {
    window.sessionStorage.setItem(SESSION_KEY, TEST_KEY)
    window.sessionStorage.setItem(ACTIVITY_KEY, String(Date.now() - 16 * 60 * 1000))
    const f = installFetch({})
    renderApp('/kullanicilar', { key: null })
    expect(keyField()).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Hareketsizlik nedeniyle oturum kapatıldı')
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
    expect(f.fn).not.toHaveBeenCalled()
  })
})

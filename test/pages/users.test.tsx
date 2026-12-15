import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ID_A, ID_B, fail, installFetch, makeUserDetail, makePhoto, makeUserItem, noContent, ok, renderApp } from '../helpers'

const LIST = 'GET /admin/v1/users'

describe('Kullanıcılar sayfası', () => {
  it('listeyi maskeli e-postayla gösterir ve ayrıntı bağlantısı verir', async () => {
    const f = installFetch({
      [LIST]: ok({ items: [makeUserItem(), makeUserItem({ id: ID_B, displayName: 'Berk', status: 'suspended', emailMasked: 'b***@example.com' })], nextCursor: null }),
    })
    renderApp('/kullanicilar')
    const table = await screen.findByRole('table', { name: 'Kullanıcı listesi' })
    expect(f.calls[0]!.url.searchParams.get('limit')).toBe('25')
    expect(within(table).getByRole('link', { name: 'Ayşe' }).getAttribute('href')).toBe(`/kullanicilar/${ID_A}`)
    expect(within(table).getByText('a***@gmail.com')).toBeTruthy()
    expect(within(table).getByText('Askıda')).toBeTruthy()
    expect(within(table).getByText('Etkin')).toBeTruthy()
    // Düz e-posta hiçbir yerde yoktur ve e-posta ile arama yapılamayacağı belirtilir.
    // Paylaşılan anahtar = sahip: KVKK başvurusu için tam e-posta/telefonla arama ipucu görünür.
    expect(screen.getByText(/TAM e-posta ya da telefon/)).toBeTruthy()
  })

  it('arama: sorguyu kırpıp gönderir, durum süzgecini ekler, sonuç yoksa boş durum gösterir', async () => {
    const f = installFetch({ [LIST]: ok({ items: [], nextCursor: null }) })
    renderApp('/kullanicilar')
    await screen.findByText('Sonuç bulunamadı.')
    fireEvent.change(screen.getByLabelText('Ara'), { target: { value: '  ay  ' } })
    fireEvent.change(screen.getByLabelText('Durum'), { target: { value: 'suspended' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ara' }))
    await waitFor(() => {
      const last = f.calls.at(-1)!.url.searchParams
      expect(last.get('query')).toBe('ay')
      expect(last.get('status')).toBe('suspended')
    })
  })

  it('"Daha fazla yükle" imleci gönderir ve sonuçları ekler', async () => {
    const f = installFetch({
      [LIST]: (call) =>
        call.url.searchParams.get('cursor') === 'c2'
          ? ok({ items: [makeUserItem({ id: ID_B, displayName: 'Berk' })], nextCursor: null })
          : ok({ items: [makeUserItem()], nextCursor: 'c2' }),
    })
    renderApp('/kullanicilar')
    fireEvent.click(await screen.findByRole('button', { name: 'Daha fazla yükle' }))
    expect(await screen.findByRole('link', { name: 'Berk' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ayşe' })).toBeTruthy()
    expect(f.calls[1]!.url.searchParams.get('cursor')).toBe('c2')
    expect(screen.queryByRole('button', { name: 'Daha fazla yükle' })).toBeNull()
  })

  it('liste hatasında Türkçe bildirim gösterir', async () => {
    installFetch({ [LIST]: fail(429, 'RATE_LIMITED') })
    renderApp('/kullanicilar')
    expect((await screen.findByRole('alert')).textContent).toContain('Çok fazla istek')
  })
})

describe('Kullanıcı ayrıntısı', () => {
  const U = `/admin/v1/users/${ID_A}`
  const base = (extra: Record<string, never> = {}) => ({
    [`GET ${U}`]: ok(makeUserDetail()),
    [`GET ${U}/profile-photos`]: ok({ photos: [makePhoto(), makePhoto({ id: 'p0000000-0000-4000-8000-000000000002', position: 1 })] }),
    ...extra,
  })

  it('özet, sayaçlar, yemekler, rızalar, şikayetler ve fotoğraf küçük resimlerini gösterir', async () => {
    installFetch(base())
    const { container } = renderApp(`/kullanicilar/${ID_A}`)
    expect(await screen.findByRole('heading', { name: 'Ayşe' })).toBeTruthy()
    expect(screen.getByText('a***@gmail.com')).toBeTruthy()
    expect(screen.getByText('Doğrulanmış')).toBeTruthy()
    expect(screen.getByText('120')).toBeTruthy()
    expect(screen.getByText('kebab')).toBeTruthy()
    expect(screen.getByText('Kullanım koşulları')).toBeTruthy()
    expect(screen.getByText(/Geri alındı/)).toBeTruthy()
    expect(screen.getByText(/Spam \/ sahte/)).toBeTruthy()
    const imgs = container.querySelectorAll('main img')
    expect(imgs).toHaveLength(2)
    expect(imgs[0]!.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(imgs[0]!.getAttribute('loading')).toBe('lazy')
    expect(imgs[0]!.getAttribute('alt')).toBe('Profil fotoğrafı 1')
    // Doğum yılı/cinsiyet ya da düz e-posta gösterilmez.
    expect(container.textContent).not.toMatch(/birthYear|gender|@gmail.com.*@/)
  })

  it('geçersiz kimlikte istek göndermez', () => {
    const f = installFetch({})
    renderApp('/kullanicilar/bu-bir-kimlik-degil')
    expect(screen.getByText('Geçersiz kullanıcı kimliği.')).toBeTruthy()
    expect(f.calls).toHaveLength(0)
  })

  it('kullanıcı bulunamazsa Türkçe hata gösterir', async () => {
    installFetch({ [`GET ${U}`]: fail(404, 'NOT_FOUND'), [`GET ${U}/profile-photos`]: fail(404, 'NOT_FOUND') })
    renderApp(`/kullanicilar/${ID_A}`)
    await waitFor(() => expect(screen.getAllByRole('alert')[0]!.textContent).toContain('Kayıt bulunamadı'))
  })

  it('fotoğraf yüklenemezse hata yalnızca fotoğraf bölümünde görünür', async () => {
    installFetch({ [`GET ${U}`]: ok(makeUserDetail()), [`GET ${U}/profile-photos`]: fail(500, 'INTERNAL') })
    renderApp(`/kullanicilar/${ID_A}`)
    expect(await screen.findByText('Fotoğraflar yüklenemedi')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Ayşe' })).toBeTruthy()
  })

  it('fotoğraf kaldırma: onay penceresi sonra DELETE, ardından yeniden yükleme', async () => {
    const photoId = 'p0000000-0000-4000-8000-000000000001'
    const f = installFetch(base({ [`DELETE ${U}/profile-photos/${photoId}`]: noContent } as never))
    renderApp(`/kullanicilar/${ID_A}`)
    fireEvent.click(await screen.findByRole('button', { name: 'Profil fotoğrafı 1 kaldır' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Profil fotoğrafı kaldırılsın mı?' })
    expect(within(dialog).getByText('Bu işlem geri alınamaz.')).toBeTruthy()
    expect(f.calls.some((c) => c.method === 'DELETE')).toBe(false)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fotoğrafı kaldır' }))
    expect(await screen.findByText('Fotoğraf kaldırıldı.')).toBeTruthy()
    expect(f.calls.filter((c) => c.method === 'DELETE')).toHaveLength(1)
    await waitFor(() => expect(f.find('GET', `${U}/profile-photos`).length).toBe(2))
    expect(f.find('GET', U).length).toBe(2)
  })

  it('askıya alma: onay sonrası POST suspend ve ayrıntı yeniden yüklenir', async () => {
    const f = installFetch(base({ [`POST ${U}/suspend`]: noContent } as never))
    renderApp(`/kullanicilar/${ID_A}`)
    fireEvent.click(await screen.findByRole('button', { name: 'Askıya al' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Hesap askıya alınsın mı?' })
    expect(within(dialog).getByText(/Geri alınabilir/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Askıya al' }))
    expect(await screen.findByText('Hesap askıya alındı.')).toBeTruthy()
    expect(f.find('POST', `${U}/suspend`)).toHaveLength(1)
    await waitFor(() => expect(f.find('GET', U).length).toBe(2))
  })

  it('askıdaki hesapta "Askıyı kaldır" gösterilir ve POST unsuspend gönderir', async () => {
    const f = installFetch({
      [`GET ${U}`]: ok(makeUserDetail({ status: 'suspended', suspendedAt: '2026-11-22T10:00:00.000Z' })),
      [`GET ${U}/profile-photos`]: ok({ photos: [] }),
      [`POST ${U}/unsuspend`]: noContent,
    })
    renderApp(`/kullanicilar/${ID_A}`)
    await screen.findByRole('heading', { name: 'Ayşe' })
    expect(screen.queryByRole('button', { name: 'Askıya al' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Askıyı kaldır' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Askıyı kaldır' }))
    expect(await screen.findByText('Askı kaldırıldı.')).toBeTruthy()
    expect(f.find('POST', `${U}/unsuspend`)).toHaveLength(1)
  })

  it('oturum iptali: onay penceresi sonra POST revoke-sessions', async () => {
    const f = installFetch(base({ [`POST ${U}/revoke-sessions`]: noContent } as never))
    renderApp(`/kullanicilar/${ID_A}`)
    fireEvent.click(await screen.findByRole('button', { name: 'Oturumları iptal et' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Tüm oturumlar iptal edilsin mi?' })
    expect(within(dialog).getByText(/tüm cihazlardaki oturumları kapatılır/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Oturumları iptal et' }))
    expect(await screen.findByText('Tüm oturumlar iptal edildi.')).toBeTruthy()
    expect(f.find('POST', `${U}/revoke-sessions`)).toHaveLength(1)
  })

  it('eylem hatasında pencere açık kalır ve Türkçe hata gösterir', async () => {
    installFetch(base({ [`POST ${U}/revoke-sessions`]: fail(403, 'FORBIDDEN') } as never))
    renderApp(`/kullanicilar/${ID_A}`)
    fireEvent.click(await screen.findByRole('button', { name: 'Oturumları iptal et' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Oturumları iptal et' }))
    await waitFor(() => expect(within(screen.getByRole('alertdialog')).getByRole('alert').textContent).toContain('yetkin yok'))
  })

  it('geçmişte B → A atlayınca B\'nin verisi ekranda kalmaz; eylem A\'yı hedefler', async () => {
    const UA = `/admin/v1/users/${ID_A}`
    const UB = `/admin/v1/users/${ID_B}`
    let releaseA!: () => void
    const gateA = new Promise<void>((resolve) => {
      releaseA = resolve
    })
    const f = installFetch({
      [`GET ${UB}`]: ok(makeUserDetail({ id: ID_B, displayName: 'Berk' })),
      [`GET ${UB}/profile-photos`]: ok({ photos: [makePhoto({ url: 'https://api.test/v1/media/profile-photos/berk.jpg?sig=1' })] }),
      [`POST ${UB}/revoke-sessions`]: noContent,
      // A'nın yanıtları, B'nin verisi hâlâ ekrandayken beklemede tutulur.
      [`GET ${UA}`]: async () => {
        await gateA
        return ok(makeUserDetail({ displayName: 'Ayşe' }))
      },
      [`GET ${UA}/profile-photos`]: async () => {
        await gateA
        return ok({ photos: [] })
      },
      [`POST ${UA}/suspend`]: noContent,
    })
    const { container, go } = renderApp(undefined, { entries: [`/kullanicilar/${ID_A}`, `/kullanicilar/${ID_B}`], index: 1 })

    // B'de bir eylem yap: başarı iletisi B'ye aittir.
    expect(await screen.findByRole('heading', { name: 'Berk' })).toBeTruthy()
    await waitFor(() => expect(container.querySelector('main img')?.getAttribute('src')).toContain('berk.jpg'))
    fireEvent.click(screen.getByRole('button', { name: 'Oturumları iptal et' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Oturumları iptal et' }))
    expect(await screen.findByText('Tüm oturumlar iptal edildi.')).toBeTruthy()

    // Geçmişte geri: A yüklenirken B'nin adı, özeti, fotoğrafları, iletisi ve eylem düğmeleri GÖRÜNMEZ.
    go(-1)
    expect(screen.queryByRole('heading', { name: 'Berk' })).toBeNull()
    expect(screen.queryByText('Tüm oturumlar iptal edildi.')).toBeNull()
    expect(container.querySelector('main img')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Askıya al' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Oturumları iptal et' })).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('Yükleniyor')

    releaseA()
    expect(await screen.findByRole('heading', { name: 'Ayşe' })).toBeTruthy()
    expect(container.textContent).not.toContain('Berk')
    fireEvent.click(screen.getByRole('button', { name: 'Askıya al' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Hesap askıya alınsın mı?' })
    expect(within(dialog).getByText(/Ayşe askıya alınır/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Askıya al' }))
    expect(await screen.findByText('Hesap askıya alındı.')).toBeTruthy()
    expect(f.find('POST', `${UA}/suspend`)).toHaveLength(1)
    expect(f.find('POST', `${UB}/suspend`)).toHaveLength(0)
  })
})

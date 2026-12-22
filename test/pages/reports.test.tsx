import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { offsetCursor } from '../../src/api/endpoints'
import { ID_B, fail, installFetch, makeReport, noContent, ok, renderApp } from '../helpers'

const LIST = 'GET /admin/v1/reports'

describe('Şikayetler sayfası', () => {
  it('varsayılan olarak açık şikayetleri yükler ve bağlamı gösterir', async () => {
    const f = installFetch({ [LIST]: ok([makeReport()]) })
    renderApp('/sikayetler')
    const card = await screen.findByRole('article', { name: 'Taciz şikayeti' })
    expect(f.calls[0]!.url.searchParams.get('status')).toBe('open')
    expect(within(card).getByText('Açık')).toBeTruthy()
    expect(within(card).getByText('kötü bir mesaj')).toBeTruthy()
    expect(within(card).getByRole('link', { name: 'Berk' }).getAttribute('href')).toBe(`/kullanicilar/${ID_B}`)
    expect(within(card).getByRole('button', { name: 'İncelendi' })).toBeTruthy()
  })

  it('içerik metnini HTML olarak yorumlamaz (XSS)', async () => {
    const payload = '<img src="x" onerror="alert(1)"><script>alert(2)</script>'
    installFetch({ [LIST]: ok([makeReport({ content: { type: 'message', id: 'm', body: payload, removed: false } })]) })
    const { container } = renderApp('/sikayetler')
    await screen.findByText(payload)
    expect(container.querySelector('img[src="x"]')).toBeNull()
    expect(container.querySelector('script')).toBeNull()
  })

  it('kullanıcı şikayetinde içerik olmaması olağandır; "hesap silinmiş" yalnız hedef yoksa söylenir', async () => {
    installFetch({
      [LIST]: ok([
        makeReport({ targetType: 'user', content: null }),
        makeReport({ id: 'r0000000-0000-4000-8000-000000000002', targetType: 'user', target: null, targetId: null, content: null }),
      ]),
    })
    renderApp('/sikayetler')
    expect(await screen.findByText('Kişinin kendisi şikayet edildi; ekli bir içerik yok.')).toBeTruthy()
    expect(screen.getAllByText(/hedef hesap silinmiş olabilir/)).toHaveLength(1)
  })

  it('kaldırılmış içeriği belirtir ve "İçeriği kaldır" düğmesini göstermez', async () => {
    installFetch({ [LIST]: ok([makeReport({ content: { type: 'message', id: 'm', removed: true } })]) })
    renderApp('/sikayetler')
    expect(await screen.findByText(/zaten kaldırılmış/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'İçeriği kaldır' })).toBeNull()
  })

  it('"Reddet" onaysız uygulanır: PATCH { status: dismissed } ve rozet güncellenir', async () => {
    const f = installFetch({ [LIST]: ok([makeReport()]), 'PATCH /admin/v1/reports/r0000000-0000-4000-8000-000000000001': ok(makeReport({ status: 'dismissed', reviewedAt: '2026-11-21T10:00:00.000Z' })) })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'Reddet' }))
    expect(await screen.findByText('Şikayet güncellendi: Reddedildi.')).toBeTruthy()
    const patch = f.calls.find((c) => c.method === 'PATCH')!
    expect(patch.body).toEqual({ status: 'dismissed' })
    const card = screen.getByRole('article', { name: 'Taciz şikayeti' })
    expect(within(card).getByText('Reddedildi')).toBeTruthy()
    expect(within(card).queryByRole('button', { name: 'Reddet' })).toBeNull()
  })

  it('"İçeriği kaldır" önce onay ister (ne olacak + geri alınamaz); vazgeçilirse PATCH yok', async () => {
    const f = installFetch({ [LIST]: ok([makeReport()]) })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'İçeriği kaldır' }))
    const dialog = screen.getByRole('alertdialog', { name: 'İçerik kaldırılsın mı?' })
    expect(within(dialog).getByText(/görsel dosyası silinir/)).toBeTruthy()
    expect(within(dialog).getByText('Bu işlem geri alınamaz.')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(f.calls.some((c) => c.method === 'PATCH')).toBe(false)
  })

  it('onaylanınca PATCH { status: actioned, action: remove_content } gönderir', async () => {
    const id = 'r0000000-0000-4000-8000-000000000001'
    const f = installFetch({ [LIST]: ok([makeReport()]), [`PATCH /admin/v1/reports/${id}`]: ok(makeReport({ status: 'actioned', action: 'remove_content' })) })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'İçeriği kaldır' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'İçeriği kaldır' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(f.calls.find((c) => c.method === 'PATCH')!.body).toEqual({ status: 'actioned', action: 'remove_content' })
    expect(within(screen.getByRole('article', { name: 'Taciz şikayeti' })).getByText('İşlem yapıldı')).toBeTruthy()
  })

  it('askıya alma onayı geri alma yolunu söyler ve suspend_user gönderir', async () => {
    const id = 'r0000000-0000-4000-8000-000000000001'
    const f = installFetch({ [LIST]: ok([makeReport()]), [`PATCH /admin/v1/reports/${id}`]: ok(makeReport({ status: 'actioned', action: 'suspend_user' })) })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'Kullanıcıyı askıya al' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Kullanıcı askıya alınsın mı?' })
    expect(within(dialog).getByText(/Geri alınabilir/)).toBeTruthy()
    expect(within(dialog).queryByText('Bu işlem geri alınamaz.')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Askıya al' }))
    await waitFor(() => expect(f.calls.some((c) => c.method === 'PATCH')).toBe(true))
    expect(f.calls.find((c) => c.method === 'PATCH')!.body).toEqual({ status: 'actioned', action: 'suspend_user' })
  })

  it('hedef zaten askıdaysa askıya alma düğmesi yoktur', async () => {
    installFetch({ [LIST]: ok([makeReport({ target: { userId: ID_B, displayName: 'Berk', suspended: true } })]) })
    renderApp('/sikayetler')
    await screen.findByRole('article', { name: 'Taciz şikayeti' })
    expect(screen.queryByRole('button', { name: 'Kullanıcıyı askıya al' })).toBeNull()
    expect(screen.getByText('Askıda')).toBeTruthy()
  })

  it('PATCH hatasında pencere açık kalır ve Türkçe hata gösterir', async () => {
    const id = 'r0000000-0000-4000-8000-000000000001'
    installFetch({ [LIST]: ok([makeReport()]), [`PATCH /admin/v1/reports/${id}`]: fail(404, 'NOT_FOUND') })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'İçeriği kaldır' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'İçeriği kaldır' }))
    const dialog = await screen.findByRole('alertdialog')
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain('Kayıt bulunamadı'))
  })

  it('durum süzgecini değiştirince yeniden yükler; "Tümü" durum parametresi göndermez', async () => {
    const f = installFetch({ [LIST]: ok([]) })
    renderApp('/sikayetler')
    await screen.findByText('Bu süzgeçte şikayet yok.')
    fireEvent.change(screen.getByLabelText('Durum'), { target: { value: 'dismissed' } })
    await waitFor(() => expect(f.calls.at(-1)!.url.searchParams.get('status')).toBe('dismissed'))
    fireEvent.change(screen.getByLabelText('Durum'), { target: { value: 'all' } })
    await waitFor(() => expect(f.calls.at(-1)!.url.searchParams.has('status')).toBe(false))
  })

  it('"Daha fazla yükle" sonraki ofseti ister; kararı değişen şikayet ofseti kaydırır', async () => {
    const page1 = Array.from({ length: 25 }, (_, i) => makeReport({ id: `a${String(i).padStart(7, '0')}-0000-4000-8000-000000000000` }))
    const page2 = [makeReport({ id: 'b0000000-0000-4000-8000-000000000000' })]
    const f = installFetch({
      [LIST]: (call) => ok(call.url.searchParams.get('offset') ? page2 : page1),
      'PATCH /admin/v1/reports/a0000000-0000-4000-8000-000000000000': ok({ ...page1[0]!, status: 'dismissed' }),
    })
    renderApp('/sikayetler')
    await screen.findAllByRole('article')
    // İlk şikayeti reddet: süzgeç "açık" olduğundan sunucudaki ofset 1 kayar.
    fireEvent.click(within(screen.getAllByRole('article')[0]!).getByRole('button', { name: 'Reddet' }))
    await screen.findByText('Şikayet güncellendi: Reddedildi.')
    fireEvent.click(screen.getByRole('button', { name: 'Daha fazla yükle' }))
    await waitFor(() => expect(f.calls.filter((c) => c.method === 'GET').length).toBe(2))
    expect(f.calls.filter((c) => c.method === 'GET')[1]!.url.searchParams.get('offset')).toBe(String(24))
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(26))
    expect(screen.queryByRole('button', { name: 'Daha fazla yükle' })).toBeNull()
  })

  it('kayma yoksa ofset imleci olduğu gibi kullanılır', async () => {
    const page1 = Array.from({ length: 25 }, (_, i) => makeReport({ id: `a${String(i).padStart(7, '0')}-0000-4000-8000-000000000000` }))
    const f = installFetch({ [LIST]: (call) => ok(call.url.searchParams.get('offset') ? [] : page1) })
    renderApp('/sikayetler')
    await screen.findAllByRole('article')
    fireEvent.click(screen.getByRole('button', { name: 'Daha fazla yükle' }))
    await waitFor(() => expect(f.calls).toHaveLength(2))
    expect(f.calls[1]!.url.searchParams.get('offset')).toBe(offsetCursor(25).slice(2))
  })
})

describe('Şikayetler: tam kimlik ve mesaj kaldırma bağlantısı', () => {
  const MSG_ID = 'a1b2c3d4-0000-4000-8000-00000000abcd'
  const POST_ID = 'e0000000-0000-4000-8000-000000000001'
  const messageReport = (extra: Parameters<typeof makeReport>[0] = {}) =>
    makeReport({ targetId: MSG_ID, content: { type: 'message', id: MSG_ID, body: 'kötü bir mesaj', kind: 'text', removed: false }, ...extra })

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('mesaj şikayetinde TAM mesaj kimliğini (kısaltmadan) ve kopyala düğmesini gösterir', async () => {
    installFetch({ [LIST]: ok([messageReport()]) })
    renderApp('/sikayetler')
    const card = await screen.findByRole('article', { name: 'Taciz şikayeti' })
    expect(within(card).getByText(MSG_ID).tagName).toBe('CODE')
    expect(within(card).getByRole('button', { name: 'Mesaj kimliği kopyala' })).toBeTruthy()
  })

  it('Kopyala: panoya tam kimliği yazar ve durumu duyurur', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    installFetch({ [LIST]: ok([messageReport()]) })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'Mesaj kimliği kopyala' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(MSG_ID))
    await waitFor(() => expect(screen.getByText('Kopyalandı.').getAttribute('role')).toBe('status'))
  })

  it('pano yoksa/reddedilirse kimlik seçilir ve elle kopyalama yönergesi verilir', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new DOMException('izin yok', 'NotAllowedError')
        },
      },
      configurable: true,
    })
    installFetch({ [LIST]: ok([messageReport()]) })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'Mesaj kimliği kopyala' }))
    expect(await screen.findByText(/Otomatik kopyalanamadı/)).toBeTruthy()
    expect(window.getSelection()?.toString()).toBe(MSG_ID)
  })

  it('Keşfet gönderisi şikayetinde tam gönderi kimliğini gösterir; "Bu mesajı kaldır" bağlantısı YOK', async () => {
    installFetch({
      [LIST]: ok([makeReport({ targetType: 'explore_post', targetId: POST_ID, content: { type: 'explore_post', id: POST_ID, caption: 'çorba', removed: false } })]),
    })
    renderApp('/sikayetler')
    const card = await screen.findByRole('article')
    expect(within(card).getByText(POST_ID)).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'Gönderi kimliği kopyala' })).toBeTruthy()
    expect(within(card).queryByRole('link', { name: 'Bu mesajı kaldır' })).toBeNull()
  })

  it('kaldırılmış mesajda kimlik ve kaldırma bağlantısı gösterilmez', async () => {
    installFetch({ [LIST]: ok([messageReport({ content: { type: 'message', id: MSG_ID, removed: true } })]) })
    renderApp('/sikayetler')
    await screen.findByText(/zaten kaldırılmış/)
    expect(screen.queryByText(MSG_ID)).toBeNull()
    expect(screen.queryByRole('link', { name: 'Bu mesajı kaldır' })).toBeNull()
  })

  it('"Bu mesajı kaldır" İçerik sayfasını kimlik dolu ve onay penceresi açık getirir; onayla DELETE gider', async () => {
    const f = installFetch({
      [LIST]: ok([messageReport()]),
      [`DELETE /admin/v1/messages/${MSG_ID}`]: noContent,
    })
    renderApp('/sikayetler')
    const link = await screen.findByRole('link', { name: 'Bu mesajı kaldır' })
    expect(link.getAttribute('href')).toBe(`/icerik?mesaj=${MSG_ID}`)
    fireEvent.click(link)

    const dialog = await screen.findByRole('alertdialog', { name: 'Mesaj kaldırılsın mı?' })
    expect(within(dialog).getByText(MSG_ID)).toBeTruthy()
    expect(within(dialog).getByText('Bu işlem geri alınamaz.')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Mesaj kaldır' }).getAttribute('aria-selected')).toBe('true')
    expect((screen.getByLabelText('Mesaj kimliği') as HTMLInputElement).value).toBe(MSG_ID)
    // Onaydan ÖNCE hiçbir kaldırma isteği gitmez.
    expect(f.calls.some((c) => c.method === 'DELETE')).toBe(false)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Mesajı kaldır' }))
    expect(await screen.findByText('Mesaj kaldırıldı.')).toBeTruthy()
    expect(f.calls.filter((c) => c.method === 'DELETE').map((c) => c.url.pathname)).toEqual([`/admin/v1/messages/${MSG_ID}`])
  })

  it('geçersiz ya da eksik "mesaj" parametresi yok sayılır: Keşfet sekmesi, onay penceresi yok', async () => {
    installFetch({ 'GET /admin/v1/explore/posts': ok({ items: [], nextCursor: null }) })
    renderApp('/icerik?mesaj=bu-bir-kimlik-degil')
    expect((await screen.findByRole('tab', { name: 'Keşfet gönderileri' })).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('pencere Vazgeç ile kapanır ve sekme değiştirip dönünce yeniden AÇILMAZ', async () => {
    installFetch({ 'GET /admin/v1/explore/posts': ok({ items: [], nextCursor: null }) })
    renderApp(`/icerik?mesaj=${MSG_ID}`)
    const dialog = await screen.findByRole('alertdialog', { name: 'Mesaj kaldırılsın mı?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Keşfet gönderileri' }))
    fireEvent.click(await screen.findByRole('tab', { name: 'Mesaj kaldır' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('yardım metni kimliğin nerede göründüğünü ve şikayeti kapatmadığını doğru söyler', async () => {
    installFetch({ 'GET /admin/v1/explore/posts': ok({ items: [], nextCursor: null }) })
    renderApp('/icerik')
    fireEvent.click(await screen.findByRole('tab', { name: 'Mesaj kaldır' }))
    const help = screen.getByText(/Şikayetler sayfasında/)
    expect(help.textContent).toContain('Mesaj kimliği')
    expect(help.textContent).toContain('şikayet durumunu DEĞİŞTİRMEZ')
  })
})

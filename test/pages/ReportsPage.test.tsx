import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AdminReport } from '../../src/api/types'
import { ID_A, ID_B, installFetch, makeReport, ok, renderApp } from '../helpers'

const LIST = 'GET /admin/v1/reports'

function reports(n: number, prefix = 'a', target = ID_B): AdminReport[] {
  return Array.from({ length: n }, (_, i) =>
    makeReport({ id: `${prefix}${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`, target: { userId: target, displayName: 'Berk', suspended: false } }),
  )
}

const gets = (f: ReturnType<typeof installFetch>) => f.calls.filter((c) => c.method === 'GET' && c.url.pathname === '/admin/v1/reports')
const statusSelect = () => screen.getByLabelText('Durum') as HTMLSelectElement

describe('Şikayetler: kullanıcıya göre süzgeç (adresten)', () => {
  it('targetUserId adresten okunur, isteğe eklenir; tüm durumlar gösterilir ve çip görünür', async () => {
    const f = installFetch({ [LIST]: ok({ items: reports(1), nextCursor: null }) })
    renderApp(`/sikayetler?targetUserId=${ID_B}`)
    await screen.findByRole('article')
    const q = gets(f)[0]!.url.searchParams
    expect(q.get('targetUserId')).toBe(ID_B)
    expect(q.has('status')).toBe(false)
    expect(statusSelect().value).toBe('all')
    expect(screen.getByText(/Kullanıcıya göre süzülü/)).toBeTruthy()
    // Çipteki ad yüklenen şikayetten gelir ve kullanıcı ayrıntısına bağlanır.
    const chip = screen.getByText(/Kullanıcıya göre süzülü/)
    expect(within(chip).getByRole('link', { name: 'Berk' }).getAttribute('href')).toBe(`/kullanicilar/${ID_B}`)
  })

  it('büyük harfli kimlik küçük harfe çevrilir', async () => {
    const f = installFetch({ [LIST]: ok({ items: [], nextCursor: null }) })
    renderApp(`/sikayetler?targetUserId=${ID_B.toUpperCase()}`)
    await screen.findByText('Bu kullanıcı hakkında bu süzgeçte şikayet yok.')
    expect(gets(f)[0]!.url.searchParams.get('targetUserId')).toBe(ID_B)
  })

  it('çipteki "Kaldır" süzgeci kaldırır: liste varsayılan açık kuyrukla TEK istekte yeniden yüklenir, odak durum süzgecine geçer', async () => {
    const f = installFetch({ [LIST]: ok({ items: reports(1), nextCursor: null }) })
    renderApp(`/sikayetler?targetUserId=${ID_B}`)
    await screen.findByRole('article')
    fireEvent.click(screen.getByRole('button', { name: 'Kullanıcı süzgecini kaldır' }))
    await waitFor(() => expect(gets(f)).toHaveLength(2))
    const q = gets(f)[1]!.url.searchParams
    expect(q.has('targetUserId')).toBe(false)
    // "Tümü"yü kullanıcı süzgeci seçmişti: süzgeç kalkınca açık kuyruğa dönülür.
    expect(q.get('status')).toBe('open')
    expect(statusSelect().value).toBe('open')
    expect(screen.queryByText(/Kullanıcıya göre süzülü/)).toBeNull()
    expect(document.activeElement).toBe(statusSelect())
    await screen.findByRole('article')
    expect(gets(f)).toHaveLength(2)
  })

  it('yönetici durumu elle seçtiyse "Kaldır" o seçimi korur', async () => {
    const f = installFetch({ [LIST]: ok({ items: [], nextCursor: null }) })
    renderApp(`/sikayetler?targetUserId=${ID_B}`)
    await screen.findByText('Bu kullanıcı hakkında bu süzgeçte şikayet yok.')
    fireEvent.change(statusSelect(), { target: { value: 'dismissed' } })
    await waitFor(() => expect(gets(f).at(-1)!.url.searchParams.get('status')).toBe('dismissed'))
    fireEvent.click(screen.getByRole('button', { name: 'Kullanıcı süzgecini kaldır' }))
    await waitFor(() => expect(gets(f).at(-1)!.url.searchParams.has('targetUserId')).toBe(false))
    expect(gets(f).at(-1)!.url.searchParams.get('status')).toBe('dismissed')
    expect(statusSelect().value).toBe('dismissed')
  })

  it('durum süzgeci değişince liste sıfırlanır ve kullanıcı süzgeci korunur', async () => {
    const f = installFetch({
      [LIST]: (call) => ok({ items: call.url.searchParams.get('status') === 'dismissed' ? [] : reports(2), nextCursor: null }),
    })
    renderApp(`/sikayetler?targetUserId=${ID_B}`)
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2))
    fireEvent.change(statusSelect(), { target: { value: 'dismissed' } })
    await screen.findByText('Bu kullanıcı hakkında bu süzgeçte şikayet yok.')
    expect(screen.queryAllByRole('article')).toHaveLength(0)
    const q = gets(f).at(-1)!.url.searchParams
    expect(q.get('status')).toBe('dismissed')
    expect(q.get('targetUserId')).toBe(ID_B)
  })

  it('geçersiz kimlik uygulanmaz: istek süzgeçsiz (açık kuyruk) gider ve uyarı gösterilir', async () => {
    const f = installFetch({ [LIST]: ok({ items: [], nextCursor: null }) })
    renderApp('/sikayetler?targetUserId=bu-bir-kimlik-degil')
    await screen.findByText('Bu süzgeçte şikayet yok.')
    const q = gets(f)[0]!.url.searchParams
    expect(q.has('targetUserId')).toBe(false)
    expect(q.get('status')).toBe('open')
    expect(screen.getByText(/kullanıcı süzgeci uygulanmadı/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Adresten kaldır' }))
    await waitFor(() => expect(screen.queryByText(/kullanıcı süzgeci uygulanmadı/)).toBeNull())
  })

  it('sayfa açıkken adres süzgeçli girdiye geçerse (geri/ileri) kullanıcı süzgeci tüm durumlarla uygulanır, geri gelince önceki durum döner', async () => {
    const f = installFetch({ [LIST]: ok({ items: [], nextCursor: null }) })
    const view = renderApp('/sikayetler', { entries: ['/sikayetler', `/sikayetler?targetUserId=${ID_B}`], index: 0 })
    await screen.findByText('Bu süzgeçte şikayet yok.')
    expect(gets(f)[0]!.url.searchParams.get('status')).toBe('open')
    fireEvent.change(statusSelect(), { target: { value: 'reviewed' } })
    await waitFor(() => expect(gets(f).at(-1)!.url.searchParams.get('status')).toBe('reviewed'))
    view.go(1)
    await waitFor(() => expect(gets(f).at(-1)!.url.searchParams.get('targetUserId')).toBe(ID_B))
    expect(gets(f).at(-1)!.url.searchParams.has('status')).toBe(false)
    expect(statusSelect().value).toBe('all')
    view.go(-1)
    await waitFor(() => expect(gets(f).at(-1)!.url.searchParams.has('targetUserId')).toBe(false))
    expect(gets(f).at(-1)!.url.searchParams.get('status')).toBe('reviewed')
    expect(statusSelect().value).toBe('reviewed')
  })
})

describe('Şikayetler: gerçek imleç ve "Daha fazla"', () => {
  it('nextCursor null ise "Daha fazla yükle" görünmez ve fazladan istek gitmez', async () => {
    const f = installFetch({ [LIST]: ok({ items: reports(25), nextCursor: null }) })
    renderApp('/sikayetler')
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(25))
    expect(screen.queryByRole('button', { name: 'Daha fazla yükle' })).toBeNull()
    expect(gets(f)).toHaveLength(1)
  })

  it('imleç varken "Daha fazla yükle" görünür; son sayfadan sonra gizlenir', async () => {
    const f = installFetch({
      [LIST]: (call) => ok(call.url.searchParams.get('cursor') === 'CUR1' ? { items: reports(1, 'b'), nextCursor: null } : { items: reports(2), nextCursor: 'CUR1' }),
    })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'Daha fazla yükle' }))
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(3))
    expect(screen.queryByRole('button', { name: 'Daha fazla yükle' })).toBeNull()
    expect(gets(f)).toHaveLength(2)
  })

  it('gerçek imleçte PATCH sonrası ofset telafisi UYGULANMAZ: imleç olduğu gibi gider, offset gitmez', async () => {
    const page1 = reports(25)
    const f = installFetch({
      [LIST]: (call) => ok(call.url.searchParams.get('cursor') === 'CUR1' ? { items: reports(1, 'b'), nextCursor: null } : { items: page1, nextCursor: 'CUR1' }),
      'PATCH /admin/v1/reports/a0000000-0000-4000-8000-000000000000': ok({ ...page1[0]!, status: 'dismissed' }),
    })
    renderApp('/sikayetler')
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(25))
    fireEvent.click(within(screen.getAllByRole('article')[0]!).getByRole('button', { name: 'Reddet' }))
    await screen.findByText('Şikayet güncellendi: Reddedildi.')
    fireEvent.click(screen.getByRole('button', { name: 'Daha fazla yükle' }))
    await waitFor(() => expect(gets(f)).toHaveLength(2))
    const q = gets(f)[1]!.url.searchParams
    expect(q.get('cursor')).toBe('CUR1')
    expect(q.has('offset')).toBe(false)
    expect(q.get('status')).toBe('open')
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(26))
  })
})

describe('Şikayetler: eski sunucu (o: ofset) yedeği', () => {
  it('telafi yalnız imleç istendikten SONRA süzgeçten çıkanlar kadardır (sayfalar boyunca çift sayılmaz)', async () => {
    const page1 = reports(25)
    const f = installFetch({
      [LIST]: (call) => {
        const offset = call.url.searchParams.get('offset')
        if (offset === '24') return ok(reports(25, 'b'))
        if (offset === '49') return ok(reports(2, 'c'))
        return ok(page1)
      },
      'PATCH /admin/v1/reports/a0000000-0000-4000-8000-000000000000': ok({ ...page1[0]!, status: 'dismissed' }),
    })
    renderApp('/sikayetler')
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(25))
    fireEvent.click(within(screen.getAllByRole('article')[0]!).getByRole('button', { name: 'Reddet' }))
    await screen.findByText('Şikayet güncellendi: Reddedildi.')
    // 1 şikayet süzgeçten çıktı: ofset 25 → 24.
    fireEvent.click(screen.getByRole('button', { name: 'Daha fazla yükle' }))
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(50))
    expect(gets(f)[1]!.url.searchParams.get('offset')).toBe('24')
    // Yeni değişiklik yok: sunucunun verdiği o:49 olduğu gibi kullanılır (48 DEĞİL).
    fireEvent.click(screen.getByRole('button', { name: 'Daha fazla yükle' }))
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(52))
    expect(gets(f)[2]!.url.searchParams.get('offset')).toBe('49')
    expect(screen.queryByRole('button', { name: 'Daha fazla yükle' })).toBeNull()
  })

  it('kullanıcı süzgeci istemcide uygulanır; telafi gizlenen satırları da sayan HAM ofsetten yapılır', async () => {
    const mine = reports(3, 'a', ID_B)
    const page1 = [...mine, ...reports(22, 'c', ID_A)]
    const f = installFetch({
      [LIST]: (call) => ok(call.url.searchParams.get('offset') ? reports(1, 'd', ID_B) : page1),
      'PATCH /admin/v1/reports/a0000000-0000-4000-8000-000000000000': ok({ ...mine[0]!, status: 'dismissed' }),
    })
    renderApp(`/sikayetler?targetUserId=${ID_B}`)
    // Önce açık kuyruğa geç: telafi yalnız durum süzgecinde anlamlı.
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(3))
    fireEvent.change(statusSelect(), { target: { value: 'open' } })
    await waitFor(() => expect(gets(f).at(-1)!.url.searchParams.get('status')).toBe('open'))
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(3))
    fireEvent.click(within(screen.getAllByRole('article')[0]!).getByRole('button', { name: 'Reddet' }))
    await screen.findByText('Şikayet güncellendi: Reddedildi.')
    fireEvent.click(screen.getByRole('button', { name: 'Daha fazla yükle' }))
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(4))
    // 25 ham satır yüklendi, 1'i süzgeçten çıktı → 24 (görünen 3 öğeden hesaplansaydı 2 olurdu).
    expect(gets(f).at(-1)!.url.searchParams.get('offset')).toBe('24')
  })

  it('seyrek sayfa: eşleşmesiz dolu ham sayfada "şikayet yok" denmez; uyarı çıkar, devamı yüklenince eşleşme görünür', async () => {
    const f = installFetch({
      [LIST]: (call) => ok(call.url.searchParams.get('offset') === '25' ? reports(1, 'd', ID_B) : reports(25, 'c', ID_A)),
    })
    renderApp(`/sikayetler?targetUserId=${ID_B}`)
    await screen.findByText(/Şu ana kadar yüklenen sayfalarda bu kullanıcı hakkında şikayet yok/)
    expect(screen.queryByText('Bu kullanıcı hakkında bu süzgeçte şikayet yok.')).toBeNull()
    expect(screen.getByText(/Sunucu kullanıcıya göre süzmeyi henüz desteklemiyor/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Daha fazla yükle' }))
    await screen.findByRole('article')
    expect(gets(f).at(-1)!.url.searchParams.get('offset')).toBe('25')
    expect(screen.queryByText(/Şu ana kadar yüklenen sayfalarda/)).toBeNull()
    // Son ham sayfa dolu değildi: devamı yok.
    expect(screen.queryByRole('button', { name: 'Daha fazla yükle' })).toBeNull()
  })

  it('kullanıcı süzgeci yokken eski sunucuda da istemci süzgeci uyarısı çıkmaz', async () => {
    installFetch({ [LIST]: ok(reports(2)) })
    renderApp('/sikayetler')
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2))
    expect(screen.queryByText(/Sunucu kullanıcıya göre süzmeyi henüz desteklemiyor/)).toBeNull()
  })
})

describe('Şikayetler: yeni sunucuda kullanıcı süzgeci', () => {
  it('istemci süzgeci uyarısı çıkmaz; boş sonuçta "şikayet yok" denir', async () => {
    installFetch({ [LIST]: ok({ items: [], nextCursor: null }) })
    renderApp(`/sikayetler?targetUserId=${ID_B}`)
    await screen.findByText('Bu kullanıcı hakkında bu süzgeçte şikayet yok.')
    expect(screen.queryByText(/Sunucu kullanıcıya göre süzmeyi henüz desteklemiyor/)).toBeNull()
  })
})

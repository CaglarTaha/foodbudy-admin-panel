import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AdminReport, ReportContent } from '../../src/api/types'
import { isReplyContent, knowsReplies, removeNote, replyParent, threadNote } from '../../src/lib/replyContext'
import { ID_B, installFetch, makeReport, ok, renderApp } from '../helpers'

// Yorum yanıtları (2026-12-06, YAN; foodbudy-backend docs/api-contract.md §8.6, §6.4): yanıt yeni bir hedef türü değildir;
// `comment` / `explore_comment` içeriğinde `parentId` doluysa kart "Yanıt" etiketi ve yanıtlanan yorumun kısa alıntısını gösterir.
const LIST = 'GET /admin/v1/reports'
const REPORT_ID = 'r0000000-0000-4000-8000-000000000001'
const REPLY_ID = 'c0000000-0000-4000-8000-0000000000d1'
const ROOT_ID = 'c0000000-0000-4000-8000-0000000000c1'
const POST_ID = 'e0000000-0000-4000-8000-000000000001'
const MEAL_ID = 'f0000000-0000-4000-8000-000000000001'
const MATCH_ID = 'a0000000-0000-4000-8000-0000000000aa'

const exploreReply = (content: Partial<ReportContent> = {}) =>
  makeReport({
    targetType: 'explore_comment',
    targetId: REPLY_ID,
    content: {
      type: 'explore_comment',
      id: REPLY_ID,
      postId: POST_ID,
      authorId: ID_B,
      body: '@Ece kaba bir yanıt',
      createdAt: '2026-12-06T09:00:00.000Z',
      removed: false,
      parentId: ROOT_ID,
      parentExcerpt: 'Bu tarif harika görünüyor',
      parentRemoved: false,
      ...content,
    },
  })

const mealComment = (content: Partial<ReportContent> = {}) =>
  makeReport({
    targetType: 'comment',
    targetId: REPLY_ID,
    content: {
      type: 'comment',
      id: REPLY_ID,
      mealId: MEAL_ID,
      matchId: MATCH_ID,
      authorId: ID_B,
      body: 'kaba bir öğün yanıtı',
      createdAt: '2026-12-06T09:00:00.000Z',
      parentId: ROOT_ID,
      parentExcerpt: 'Afiyet olsun!',
      parentRemoved: false,
      ...content,
    },
  })

const card = () => screen.findByRole('article', { name: 'Taciz şikayeti' })

describe('Şikayetler: Keşfet yorumu yanıtı', () => {
  it('"Yanıt" etiketi, yanıtlanan yorumun alıntısı, yanıtın metni ve TAM yanıt/kök/gönderi/yazar kimlikleri', async () => {
    installFetch({ [LIST]: ok([exploreReply()]) })
    renderApp('/sikayetler')
    const c = await card()
    expect(within(c).getByText('Yanıt')).toBeTruthy()
    expect(within(c).getByText('Yanıtlanan yorum:')).toBeTruthy()
    const quote = within(c).getByText('Bu tarif harika görünüyor')
    expect(quote.tagName).toBe('BLOCKQUOTE')
    expect(within(c).getByText('@Ece kaba bir yanıt')).toBeTruthy()
    for (const [id, label] of [
      [REPLY_ID, 'Yorum kimliği'],
      [ROOT_ID, 'Yanıtlanan yorum kimliği'],
      [POST_ID, 'Gönderi kimliği'],
      [ID_B, 'Yazar kimliği'],
    ] as const) {
      expect(within(c).getByText(id).tagName).toBe('CODE')
      expect(within(c).getByRole('button', { name: `${label} kopyala` })).toBeTruthy()
    }
    expect(within(c).queryByText(/Yanıtlanan yorum silinmiş/)).toBeNull()
    expect(within(c).getByRole('button', { name: 'İçeriği kaldır' })).toBeTruthy()
  })

  it('kök kaldırılmış ama kanıt için saklanıyor (parentRemoved + alıntı): alıntı "kaldırılmış" notuyla', async () => {
    installFetch({ [LIST]: ok([exploreReply({ parentRemoved: true })]) })
    renderApp('/sikayetler')
    const c = await card()
    expect(within(c).getByText('Yanıtlanan yorum (kaldırılmış; kullanıcılar metnini görmüyor):')).toBeTruthy()
    expect(within(c).getByText('Bu tarif harika görünüyor')).toBeTruthy()
  })

  it('kökün metni yok (parentExcerpt null): "Yanıtlanan yorum silinmiş", alıntı yok', async () => {
    installFetch({ [LIST]: ok([exploreReply({ parentExcerpt: null, parentRemoved: true })]) })
    renderApp('/sikayetler')
    const c = await card()
    expect(within(c).getByText('Yanıt')).toBeTruthy()
    expect(within(c).getByText('Yanıtlanan yorum silinmiş.')).toBeTruthy()
    expect(within(c).queryByText(/^Yanıtlanan yorum:/)).toBeNull()
    expect(c.querySelector('blockquote')).toBeNull()
    // Kökün kimliği satır duruyorsa yine kopyalanabilir.
    expect(within(c).getByRole('button', { name: 'Yanıtlanan yorum kimliği kopyala' })).toBeTruthy()
  })

  it('kaldırılmış (şikayetli) yanıt: metin + "Kaldırıldı" + bağlam; "İçeriği kaldır" YOK', async () => {
    installFetch({ [LIST]: ok([exploreReply({ removed: true })]) })
    renderApp('/sikayetler')
    const c = await card()
    expect(within(c).getByText('@Ece kaba bir yanıt')).toBeTruthy()
    expect(within(c).getByText(/Keşfet yorumu · Kaldırıldı/)).toBeTruthy()
    expect(within(c).getByText('Yanıt')).toBeTruthy()
    expect(within(c).getByText('Bu tarif harika görünüyor')).toBeTruthy()
    expect(within(c).queryByRole('button', { name: 'İçeriği kaldır' })).toBeNull()
  })

  it('üst düzey yorum (parentId null): etiket ve bağlam YOK', async () => {
    installFetch({ [LIST]: ok([exploreReply({ id: ROOT_ID, parentId: null, parentExcerpt: null, parentRemoved: false, body: 'kök yorum' })]) })
    renderApp('/sikayetler')
    const c = await card()
    expect(within(c).getByText('kök yorum')).toBeTruthy()
    expect(within(c).queryByText('Yanıt')).toBeNull()
    expect(within(c).queryByText(/Yanıtlanan yorum/)).toBeNull()
    expect(within(c).queryByRole('button', { name: 'Yanıtlanan yorum kimliği kopyala' })).toBeNull()
  })

  it('eski sunucu (bağlam alanları yok): kart eskisi gibi, bozulmaz', async () => {
    const old = makeReport({
      targetType: 'explore_comment',
      targetId: ROOT_ID,
      content: { type: 'explore_comment', id: ROOT_ID, postId: POST_ID, authorId: ID_B, body: 'eski yorum', createdAt: '2026-12-03T09:00:00.000Z', removed: false },
    })
    installFetch({ [LIST]: ok([old]) })
    renderApp('/sikayetler')
    const c = await card()
    expect(within(c).getByText('eski yorum')).toBeTruthy()
    expect(within(c).queryByText('Yanıt')).toBeNull()
    expect(within(c).queryByText(/Yanıtlanan yorum/)).toBeNull()
  })

  it('metni temizlenmiş yer tutucu (removed + body null): "Metin temizlendi" notu, "zaten kaldırılmış" değil; yazarsızsa "Yazarın hesabı silinmiş"', async () => {
    installFetch({
      [LIST]: ok([exploreReply({ id: ROOT_ID, body: null, removed: true, authorId: null, parentId: null, parentExcerpt: null, parentRemoved: false })]),
    })
    renderApp('/sikayetler')
    const c = await card()
    expect(within(c).getByText(/Keşfet yorumu · Silindi/)).toBeTruthy()
    expect(within(c).getByText(/^Metin temizlendi/)).toBeTruthy()
    expect(within(c).queryByText(/zaten kaldırılmış/)).toBeNull()
    expect(within(c).getByText('Yazarın hesabı silinmiş.')).toBeTruthy()
    expect(within(c).queryByRole('button', { name: 'Yazar kimliği kopyala' })).toBeNull()
    expect(within(c).getByRole('button', { name: 'Yorum kimliği kopyala' })).toBeTruthy()
    expect(within(c).queryByRole('button', { name: 'İçeriği kaldır' })).toBeNull()
    expect(within(c).queryByText(/şikayet incelemesi için saklanıyor/)).toBeNull()
  })

  it('temizlenmiş yer tutucu sunucudan body "" ile gelirse de "Metin temizlendi" (metinsiz "Kaldırıldı" kartı değil)', async () => {
    installFetch({
      [LIST]: ok([exploreReply({ id: ROOT_ID, body: '', removed: true, authorId: null, parentId: null, parentExcerpt: null, parentRemoved: false })]),
    })
    renderApp('/sikayetler')
    const c = await card()
    expect(within(c).getByText(/Keşfet yorumu · Silindi/)).toBeTruthy()
    expect(within(c).queryByText(/· Kaldırıldı/)).toBeNull()
    expect(within(c).getByText(/^Metin temizlendi/)).toBeTruthy()
    expect(within(c).getByText(/Canlı yanıtı varsa kullanıcılar yerinde "Bu yorum silindi" yer tutucusunu görür/)).toBeTruthy()
    expect(within(c).queryByText(/şikayet incelemesi için saklanıyor/)).toBeNull()
    expect(within(c).queryByText(/zaten kaldırılmış/)).toBeNull()
  })

  it('"İçeriği kaldır" (yanıt, kökü yer tutucu): son canlı yanıtsa yer tutucunun da kullanıcılardan kalkacağını söyler', async () => {
    installFetch({ [LIST]: ok([exploreReply({ parentExcerpt: null, parentRemoved: true })]) })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'İçeriği kaldır' }))
    const dialog = screen.getByRole('alertdialog', { name: 'İçerik kaldırılsın mı?' })
    expect(within(dialog).getByText(/yalnızca yanıt kaldırılır; diğer yanıtlar yerinde kalır/)).toBeTruthy()
    expect(within(dialog).getByText(/son canlı yanıtıysa "Bu yorum silindi" yer tutucusu da kullanıcılardan kalkar/)).toBeTruthy()
    expect(within(dialog).queryByText(/yanıtladığı yorum ve diğer yanıtlar yerinde kalır/)).toBeNull()
  })

  it('alıntıyı HTML olarak yorumlamaz (XSS)', async () => {
    const payload = '<img src="x" onerror="alert(1)"><script>alert(2)</script>'
    installFetch({ [LIST]: ok([exploreReply({ parentExcerpt: payload })]) })
    const { container } = renderApp('/sikayetler')
    await screen.findByText(payload)
    expect(container.querySelector('img[src="x"]')).toBeNull()
    expect(container.querySelector('script')).toBeNull()
  })

  it('"İçeriği kaldır" (yanıt): onay yalnızca yanıtın kaldırılacağını söyler; PATCH remove_content', async () => {
    const f = installFetch({
      [LIST]: ok([exploreReply()]),
      [`PATCH /admin/v1/reports/${REPORT_ID}`]: ok({ ...exploreReply({ removed: true }), status: 'actioned', action: 'remove_content' }),
    })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'İçeriği kaldır' }))
    const dialog = screen.getByRole('alertdialog', { name: 'İçerik kaldırılsın mı?' })
    expect(within(dialog).getByText(/Şikayet edilen Keşfet yanıtı kaldırılır \(hiçbir kullanıcıya görünmez/)).toBeTruthy()
    expect(within(dialog).getByText(/yalnızca yanıt kaldırılır; yanıtladığı yorum ve diğer yanıtlar yerinde kalır/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'İçeriği kaldır' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(f.calls.find((c) => c.method === 'PATCH')!.body).toEqual({ status: 'actioned', action: 'remove_content' })
    const c = screen.getByRole('article', { name: 'Taciz şikayeti' })
    expect(within(c).getByText('Yanıt')).toBeTruthy()
    expect(within(c).getByText(/şikayet incelemesi için saklanıyor/)).toBeTruthy()
  })

  it('"İçeriği kaldır" (üst düzey Keşfet yorumu, yeni sunucu): yanıtı varsa yer tutucu kalacağını söyler', async () => {
    installFetch({ [LIST]: ok([exploreReply({ id: ROOT_ID, parentId: null, parentExcerpt: null, parentRemoved: false })]) })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'İçeriği kaldır' }))
    const dialog = screen.getByRole('alertdialog', { name: 'İçerik kaldırılsın mı?' })
    expect(within(dialog).getByText(/Şikayet edilen Keşfet yorumu kaldırılır/)).toBeTruthy()
    expect(within(dialog).getByText(/Yorumun yanıtları varsa yanıtlar kalır; kullanıcılar yorumun yerinde "Bu yorum silindi"/)).toBeTruthy()
  })
})

describe('Şikayetler: öğün yorumu yanıtı', () => {
  it('"Yanıt" etiketi ve alıntı; öğün yorumunda kimlik çizilmez (davranış değişmedi)', async () => {
    installFetch({ [LIST]: ok([mealComment()]) })
    renderApp('/sikayetler')
    const c = await card()
    expect(within(c).getByRole('heading', { level: 2 }).textContent).toContain('Yorum')
    expect(within(c).getByText('Yanıt')).toBeTruthy()
    expect(within(c).getByText('Yanıtlanan yorum:')).toBeTruthy()
    expect(within(c).getByText('Afiyet olsun!')).toBeTruthy()
    expect(within(c).getByText('kaba bir öğün yanıtı')).toBeTruthy()
    expect(within(c).queryByText(ROOT_ID)).toBeNull()
    expect(within(c).queryByText(MEAL_ID)).toBeNull()
  })

  it('kökü silinmiş yanıt (yer tutucu, alıntı null): "Yanıtlanan yorum silinmiş"', async () => {
    installFetch({ [LIST]: ok([mealComment({ parentExcerpt: null, parentRemoved: true })]) })
    renderApp('/sikayetler')
    const c = await card()
    expect(within(c).getByText('Yanıtlanan yorum silinmiş.')).toBeTruthy()
  })

  it('"İçeriği kaldır" (yanıt): "yanıt silinir", yalnızca yanıt gider', async () => {
    installFetch({ [LIST]: ok([mealComment()]) })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'İçeriği kaldır' }))
    const dialog = screen.getByRole('alertdialog', { name: 'İçerik kaldırılsın mı?' })
    expect(within(dialog).getByText(/^Şikayet edilen yanıt silinir ve şikayet/)).toBeTruthy()
    expect(within(dialog).getByText(/yalnızca yanıt kaldırılır/)).toBeTruthy()
    expect(within(dialog).queryByText(/\[removed\]/)).toBeNull()
  })

  it('"İçeriği kaldır" (yanıt, kökü yer tutucu): son yanıtsa yer tutucunun da silineceğini söyler', async () => {
    installFetch({ [LIST]: ok([mealComment({ parentExcerpt: null, parentRemoved: true })]) })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'İçeriği kaldır' }))
    const dialog = screen.getByRole('alertdialog', { name: 'İçerik kaldırılsın mı?' })
    expect(within(dialog).getByText(/^Şikayet edilen yanıt silinir ve şikayet/)).toBeTruthy()
    expect(within(dialog).getByText(/son yanıtıysa "Bu yorum silindi" yer tutucusu da silinir/)).toBeTruthy()
    expect(within(dialog).queryByText(/yanıtladığı yorum ve diğer yanıtlar yerinde kalır/)).toBeNull()
  })

  it('"İçeriği kaldır" (üst düzey, yeni sunucu): yanıtı varsa yer tutucuya döneceğini söyler; sonuç satır yokmuş gibi gelirse "zaten kaldırılmış"', async () => {
    installFetch({
      [LIST]: ok([mealComment({ id: ROOT_ID, parentId: null, parentExcerpt: null, parentRemoved: false, body: 'kök öğün yorumu' })]),
      [`PATCH /admin/v1/reports/${REPORT_ID}`]: ok({ ...mealComment(), content: { type: 'comment', id: ROOT_ID, removed: true }, status: 'actioned', action: 'remove_content' }),
    })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'İçeriği kaldır' }))
    const dialog = screen.getByRole('alertdialog', { name: 'İçerik kaldırılsın mı?' })
    expect(within(dialog).getByText(/^Şikayet edilen yorum silinir ve şikayet/)).toBeTruthy()
    expect(within(dialog).getByText(/yorum "Bu yorum silindi" yer tutucusuna döner \(metni temizlenir\); yanıtlar kalır/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'İçeriği kaldır' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(await screen.findByText('Yorum zaten kaldırılmış ya da silinmiş.')).toBeTruthy()
  })

  it('eski sunucu öğün yorumu: etiket ve dizi notu YOK', async () => {
    installFetch({
      [LIST]: ok([makeReport({ targetType: 'comment', targetId: ROOT_ID, content: { type: 'comment', id: ROOT_ID, body: 'eski öğün yorumu', createdAt: '2026-12-01T09:00:00.000Z' } })]),
    })
    renderApp('/sikayetler')
    const c = await card()
    expect(within(c).getByText('eski öğün yorumu')).toBeTruthy()
    expect(within(c).queryByText('Yanıt')).toBeNull()
    fireEvent.click(within(c).getByRole('button', { name: 'İçeriği kaldır' }))
    const dialog = screen.getByRole('alertdialog', { name: 'İçerik kaldırılsın mı?' })
    expect(within(dialog).queryByText(/Bu yorum silindi/)).toBeNull()
    expect(within(dialog).queryByText(/yalnızca yanıt/)).toBeNull()
  })
})

describe('replyContext yardımcıları', () => {
  const base: ReportContent = { type: 'explore_comment', id: REPLY_ID }

  it('isReplyContent: yalnızca yorum türlerinde dolu parentId', () => {
    expect(isReplyContent({ ...base, parentId: ROOT_ID })).toBe(true)
    expect(isReplyContent({ ...base, type: 'comment', parentId: ROOT_ID })).toBe(true)
    expect(isReplyContent({ ...base, parentId: null })).toBe(false)
    expect(isReplyContent({ ...base, parentId: '' })).toBe(false)
    expect(isReplyContent(base)).toBe(false)
    expect(isReplyContent({ ...base, type: 'message', parentId: ROOT_ID })).toBe(false)
    expect(isReplyContent(null)).toBe(false)
  })

  it('knowsReplies: alan VARSA (null da olsa) yeni sunucu', () => {
    expect(knowsReplies({ ...base, parentId: null })).toBe(true)
    expect(knowsReplies(base)).toBe(false)
    expect(knowsReplies({ ...base, type: 'meal', parentId: null })).toBe(false)
  })

  it('replyParent: alıntı / silinmiş / bilinmiyor', () => {
    expect(replyParent({ ...base, parentExcerpt: 'x', parentRemoved: true })).toEqual({ kind: 'quoted', excerpt: 'x', removed: true })
    expect(replyParent({ ...base, parentExcerpt: 'x' })).toEqual({ kind: 'quoted', excerpt: 'x', removed: false })
    expect(replyParent({ ...base, parentExcerpt: null })).toEqual({ kind: 'deleted' })
    expect(replyParent({ ...base, parentExcerpt: '' })).toEqual({ kind: 'deleted' })
    expect(replyParent(base)).toEqual({ kind: 'unknown' })
  })

  it('removeNote / threadNote: türe ve yanıta göre', () => {
    const r = (content: ReportContent | null, targetType: AdminReport['targetType']) => makeReport({ targetType, content })
    expect(removeNote(r({ type: 'message', id: 'm' }, 'message'), 'Mesaj')).toMatch(/görsel dosyası silinir/)
    expect(removeNote(r({ type: 'comment', id: 'c' }, 'comment'), 'Yorum')).toBe('Şikayet edilen yorum silinir')
    expect(threadNote(r({ type: 'message', id: 'm' }, 'message'))).toBeNull()
    expect(threadNote(r(null, 'comment'))).toBeNull()
    expect(threadNote(r({ type: 'comment', id: 'c' }, 'comment'))).toBeNull()
    const reply = (type: string, parentRemoved?: boolean) => r({ type, id: 'c', parentId: ROOT_ID, parentRemoved }, type as AdminReport['targetType'])
    expect(threadNote(reply('explore_comment', false))).toMatch(/yanıtladığı yorum ve diğer yanıtlar yerinde kalır/)
    expect(threadNote(reply('comment'))).toMatch(/yanıtladığı yorum ve diğer yanıtlar yerinde kalır/)
    expect(threadNote(reply('explore_comment', true))).toMatch(/yer tutucusu da kullanıcılardan kalkar/)
    expect(threadNote(reply('comment', true))).toMatch(/yer tutucusu da silinir/)
  })
})

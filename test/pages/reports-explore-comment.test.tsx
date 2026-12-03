import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ReportContent } from '../../src/api/types'
import { targetTypeLabel } from '../../src/lib/labels'
import { ID_B, installFetch, makeReport, ok, renderApp } from '../helpers'

// Keşfet yorumu şikayeti (2026-12-03): şikayetli yorum silinmez, kullanıcılardan gizlenir; kaldırılmış olsa da metniyle inceleme için döner.
const LIST = 'GET /admin/v1/reports'
const REPORT_ID = 'r0000000-0000-4000-8000-000000000001'
const COMMENT_ID = 'c0000000-0000-4000-8000-0000000000c1'
const POST_ID = 'e0000000-0000-4000-8000-000000000001'

const commentReport = (content: Partial<ReportContent> = {}) =>
  makeReport({
    targetType: 'explore_comment',
    targetId: COMMENT_ID,
    content: { type: 'explore_comment', id: COMMENT_ID, postId: POST_ID, authorId: ID_B, body: 'kaba bir yorum', createdAt: '2026-12-03T09:00:00.000Z', removed: false, ...content },
  })

describe('Şikayetler: Keşfet yorumu', () => {
  it('etiketi, metni ve TAM yorum/gönderi/yazar kimliklerini gösterir; "Bu mesajı kaldır" bağlantısı YOK', async () => {
    installFetch({ [LIST]: ok([commentReport()]) })
    renderApp('/sikayetler')
    const card = await screen.findByRole('article', { name: 'Taciz şikayeti' })
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toContain('Keşfet yorumu')
    expect(within(card).getByText('kaba bir yorum')).toBeTruthy()
    for (const [id, label] of [
      [COMMENT_ID, 'Yorum kimliği'],
      [POST_ID, 'Gönderi kimliği'],
      [ID_B, 'Yazar kimliği'],
    ] as const) {
      expect(within(card).getByText(id).tagName).toBe('CODE')
      expect(within(card).getByRole('button', { name: `${label} kopyala` })).toBeTruthy()
    }
    expect(within(card).queryByText(/şikayet incelemesi için saklanıyor/)).toBeNull()
    expect(within(card).queryByRole('link', { name: 'Bu mesajı kaldır' })).toBeNull()
  })

  it('"İçeriği kaldır": onay metni yorumun gizleneceğini söyler; onaylanınca PATCH remove_content, metin inceleme için görünür kalır', async () => {
    const f = installFetch({
      [LIST]: ok([commentReport()]),
      [`PATCH /admin/v1/reports/${REPORT_ID}`]: ok({ ...commentReport({ removed: true }), status: 'actioned', action: 'remove_content' }),
    })
    renderApp('/sikayetler')
    fireEvent.click(await screen.findByRole('button', { name: 'İçeriği kaldır' }))
    const dialog = screen.getByRole('alertdialog', { name: 'İçerik kaldırılsın mı?' })
    expect(within(dialog).getByText(/Şikayet edilen Keşfet yorumu kaldırılır \(hiçbir kullanıcıya görünmez/)).toBeTruthy()
    expect(within(dialog).queryByText(/görsel dosyası silinir/)).toBeNull()
    expect(within(dialog).getByText('Bu işlem geri alınamaz.')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'İçeriği kaldır' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(f.calls.find((c) => c.method === 'PATCH')!.body).toEqual({ status: 'actioned', action: 'remove_content' })
    const card = screen.getByRole('article', { name: 'Taciz şikayeti' })
    expect(within(card).getByText('İşlem yapıldı')).toBeTruthy()
    expect(within(card).getByText('kaba bir yorum')).toBeTruthy()
    expect(within(card).getByText(/şikayet incelemesi için saklanıyor/)).toBeTruthy()
  })

  it('kaldırılmış ama saklanan yorum: metin + "Kaldırıldı" + not; "İçeriği kaldır" YOK, askıya alma var', async () => {
    installFetch({ [LIST]: ok([commentReport({ removed: true })]) })
    renderApp('/sikayetler')
    const card = await screen.findByRole('article', { name: 'Taciz şikayeti' })
    expect(within(card).getByText('kaba bir yorum')).toBeTruthy()
    expect(within(card).getByText(/Keşfet yorumu · Kaldırıldı/)).toBeTruthy()
    expect(within(card).getByText('Kullanıcılara görünmüyor; şikayet incelemesi için saklanıyor.')).toBeTruthy()
    expect(within(card).queryByText(/zaten kaldırılmış/)).toBeNull()
    expect(within(card).queryByRole('button', { name: 'İçeriği kaldır' })).toBeNull()
    expect(within(card).getByRole('button', { name: 'Kullanıcıyı askıya al' })).toBeTruthy()
  })

  it('gönderisi silinmiş yorum (postId null): gönderi kimliği çizilmez, "Gönderi silinmiş" notu görünür', async () => {
    installFetch({ [LIST]: ok([commentReport({ postId: null, removed: true })]) })
    renderApp('/sikayetler')
    const card = await screen.findByRole('article', { name: 'Taciz şikayeti' })
    expect(within(card).getByText('kaba bir yorum')).toBeTruthy()
    expect(within(card).getByText(/^Gönderi silinmiş/)).toBeTruthy()
    expect(within(card).queryByRole('button', { name: 'Gönderi kimliği kopyala' })).toBeNull()
    expect(within(card).queryByText(POST_ID)).toBeNull()
    expect(within(card).getByRole('button', { name: 'Yorum kimliği kopyala' })).toBeTruthy()
  })

  it('yorum hiç yoksa ({ type, id, removed: true }) "zaten kaldırılmış"; kimlik ve kaldırma düğmesi yok', async () => {
    installFetch({ [LIST]: ok([makeReport({ targetType: 'explore_comment', targetId: COMMENT_ID, content: { type: 'explore_comment', id: COMMENT_ID, removed: true } })]) })
    renderApp('/sikayetler')
    expect(await screen.findByText('Keşfet yorumu zaten kaldırılmış ya da silinmiş.')).toBeTruthy()
    expect(screen.queryByText(COMMENT_ID)).toBeNull()
    expect(screen.queryByRole('button', { name: 'İçeriği kaldır' })).toBeNull()
  })

  it('yorum metnini HTML olarak yorumlamaz (XSS)', async () => {
    const payload = '<img src="x" onerror="alert(1)"><script>alert(2)</script>'
    installFetch({ [LIST]: ok([commentReport({ body: payload })]) })
    const { container } = renderApp('/sikayetler')
    await screen.findByText(payload)
    expect(container.querySelector('img[src="x"]')).toBeNull()
    expect(container.querySelector('script')).toBeNull()
  })

  it('etiket: Keşfet yorumu (denetim izi de aynı etiketi kullanır)', () => {
    expect(targetTypeLabel('explore_comment')).toBe('Keşfet yorumu')
  })
})

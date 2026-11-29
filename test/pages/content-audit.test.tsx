import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AdminExplorePost } from '../../src/api/types'
import { fail, installFetch, noContent, ok, renderApp } from '../helpers'

const POST_ID = 'e0000000-0000-4000-8000-000000000001'
const MSG_ID = 'a1b2c3d4-0000-4000-8000-00000000abcd'

function post(overrides: Partial<AdminExplorePost> = {}): AdminExplorePost {
  return { id: POST_ID, authorDisplayName: 'Ayşe', status: 'published', createdAt: '2026-11-20T10:00:00.000Z', photoUrl: 'https://api.test/v1/media/explore/x.jpg?sig=1', caption: 'Mercimek çorbası', ...overrides }
}

describe('İçerik: Keşfet gönderileri', () => {
  it('yayındaki gönderileri listeler (status=published)', async () => {
    const f = installFetch({ 'GET /admin/v1/explore/posts': ok({ items: [post()], nextCursor: null }) })
    const { container } = renderApp('/icerik')
    expect(await screen.findByText('Mercimek çorbası')).toBeTruthy()
    expect(f.calls[0]!.url.searchParams.get('status')).toBe('published')
    expect(container.querySelector('main img')?.getAttribute('src')).toContain('/v1/media/explore/x.jpg')
  })

  it('gönderiyi onaydan sonra kaldırır ve listeden çıkarır', async () => {
    const f = installFetch({
      'GET /admin/v1/explore/posts': ok({ items: [post()], nextCursor: null }),
      [`DELETE /admin/v1/explore/posts/${POST_ID}`]: noContent,
    })
    renderApp('/icerik')
    fireEvent.click(await screen.findByRole('button', { name: 'Kaldır' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Gönderi kaldırılsın mı?' })
    expect(within(dialog).getByText('Bu işlem geri alınamaz.')).toBeTruthy()
    expect(f.calls.some((c) => c.method === 'DELETE')).toBe(false)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gönderiyi kaldır' }))
    expect(await screen.findByText('Gönderi kaldırıldı.')).toBeTruthy()
    expect(screen.queryByText('Mercimek çorbası')).toBeNull()
    expect(f.calls.filter((c) => c.method === 'DELETE')).toHaveLength(1)
  })

  it('kaldırılmış süzgecinde "Kaldır" düğmesi yoktur', async () => {
    const f = installFetch({ 'GET /admin/v1/explore/posts': (call) => ok({ items: [post({ status: call.url.searchParams.get('status') === 'removed' ? 'removed' : 'published' })], nextCursor: null }) })
    renderApp('/icerik')
    await screen.findByRole('button', { name: 'Kaldır' })
    fireEvent.change(screen.getByLabelText('Durum'), { target: { value: 'removed' } })
    await waitFor(() => expect(f.calls.at(-1)!.url.searchParams.get('status')).toBe('removed'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Kaldır' })).toBeNull())
  })

  it('başlık metnini HTML olarak yorumlamaz', async () => {
    installFetch({ 'GET /admin/v1/explore/posts': ok({ items: [post({ caption: '<b onclick="x()">kalın</b>' })], nextCursor: null }) })
    const { container } = renderApp('/icerik')
    await screen.findByText('<b onclick="x()">kalın</b>')
    expect(container.querySelector('b')).toBeNull()
  })

  it('silme hatasında pencere açık kalır', async () => {
    installFetch({ 'GET /admin/v1/explore/posts': ok({ items: [post()], nextCursor: null }), [`DELETE /admin/v1/explore/posts/${POST_ID}`]: fail(404, 'NOT_FOUND') })
    renderApp('/icerik')
    fireEvent.click(await screen.findByRole('button', { name: 'Kaldır' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Gönderiyi kaldır' }))
    await waitFor(() => expect(within(screen.getByRole('alertdialog')).getByRole('alert').textContent).toContain('Kayıt bulunamadı'))
    expect(screen.getByText('Mercimek çorbası')).toBeTruthy()
  })
})

describe('İçerik: mesaj kaldırma', () => {
  const open = async () => {
    installFetch({ 'GET /admin/v1/explore/posts': ok({ items: [], nextCursor: null }) })
    renderApp('/icerik')
    fireEvent.click(await screen.findByRole('tab', { name: 'Mesaj kaldır' }))
  }

  it('sekmeler ok tuşlarıyla gezilir ve seçili sekme işaretlenir', async () => {
    installFetch({ 'GET /admin/v1/explore/posts': ok({ items: [], nextCursor: null }) })
    renderApp('/icerik')
    const first = await screen.findByRole('tab', { name: 'Keşfet gönderileri' })
    expect(first.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Mesaj kaldır' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tabpanel')).toBeTruthy()
  })

  it('geçersiz kimlikte alan hatası verir, pencere açmaz, istek göndermez', async () => {
    await open()
    fireEvent.change(screen.getByLabelText('Mesaj kimliği'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mesajı kaldır…' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Geçerli bir mesaj kimliği')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('onaydan sonra DELETE /messages/:id gönderir (küçük harfe çevrilmiş kimlik)', async () => {
    const f = installFetch({
      'GET /admin/v1/explore/posts': ok({ items: [], nextCursor: null }),
      [`DELETE /admin/v1/messages/${MSG_ID}`]: noContent,
    })
    renderApp('/icerik')
    fireEvent.click(await screen.findByRole('tab', { name: 'Mesaj kaldır' }))
    fireEvent.change(screen.getByLabelText('Mesaj kimliği'), { target: { value: `  ${MSG_ID.toUpperCase()}  ` } })
    fireEvent.click(screen.getByRole('button', { name: 'Mesajı kaldır…' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Mesaj kaldırılsın mı?' })
    expect(within(dialog).getByText(MSG_ID)).toBeTruthy()
    expect(within(dialog).getByText(/\[removed\]/)).toBeTruthy()
    expect(within(dialog).getByText('Bu işlem geri alınamaz.')).toBeTruthy()
    expect(f.calls.some((c) => c.method === 'DELETE')).toBe(false)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mesajı kaldır' }))
    expect(await screen.findByText('Mesaj kaldırıldı.')).toBeTruthy()
    expect(f.calls.filter((c) => c.method === 'DELETE').map((c) => c.url.pathname)).toEqual([`/admin/v1/messages/${MSG_ID}`])
  })

  it('mesaj bulunamazsa hata pencerede gösterilir', async () => {
    installFetch({ 'GET /admin/v1/explore/posts': ok({ items: [], nextCursor: null }), [`DELETE /admin/v1/messages/${MSG_ID}`]: fail(404, 'NOT_FOUND') })
    renderApp('/icerik')
    fireEvent.click(await screen.findByRole('tab', { name: 'Mesaj kaldır' }))
    fireEvent.change(screen.getByLabelText('Mesaj kimliği'), { target: { value: MSG_ID } })
    fireEvent.click(screen.getByRole('button', { name: 'Mesajı kaldır…' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Mesajı kaldır' }))
    await waitFor(() => expect(within(screen.getByRole('alertdialog')).getByRole('alert').textContent).toContain('Kayıt bulunamadı'))
  })
})

describe('Denetim izi', () => {
  const entry = (n: number) => ({ id: `id-${n}`, at: '2026-11-21T10:00:00.000Z', keyName: 'taha', action: `user.suspend${n}`, targetType: 'user', targetId: '11111111-1111-4111-8111-111111111111' })

  it('kayıtları (yalnızca meta) listeler ve imleçle devam eder', async () => {
    const f = installFetch({
      'GET /admin/v1/audit': (call) =>
        call.url.searchParams.get('cursor') === 'next' ? ok({ items: [entry(2)], nextCursor: null }) : ok({ items: [entry(1)], nextCursor: 'next' }),
    })
    renderApp('/denetim')
    const table = await screen.findByRole('table', { name: 'Denetim kayıtları' })
    expect(within(table).getByText('user.suspend1')).toBeTruthy()
    expect(within(table).getByText('taha')).toBeTruthy()
    expect(within(table).getByText('Kullanıcı')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Daha fazla yükle' }))
    expect(await screen.findByText('user.suspend2')).toBeTruthy()
    expect(f.calls[1]!.url.searchParams.get('cursor')).toBe('next')
  })

  it('boş ve hatalı durumları gösterir', async () => {
    installFetch({ 'GET /admin/v1/audit': ok({ items: [], nextCursor: null }) })
    renderApp('/denetim')
    expect(await screen.findByText('Kayıt yok.')).toBeTruthy()
  })

  it('hata durumunda yeniden deneme sunar', async () => {
    installFetch({ 'GET /admin/v1/audit': fail(500, 'INTERNAL') })
    renderApp('/denetim')
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByRole('button', { name: 'Yeniden dene' })).toBeTruthy()
  })
})

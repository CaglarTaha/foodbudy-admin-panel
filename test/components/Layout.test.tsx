import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { installFetch, makeReport, ok, renderApp } from '../helpers'

const STATS = {
  users: { total: 1, verified: 1, suspended: 0, last7dSignups: 0 },
  matches: { active: 0, pending: 0 },
  messages: { last24h: 0 },
  reports: { open: 7 },
  explore: { posts: 0 },
  profilePhotos: { total: 0 },
}
const me = (openReports?: number) => ok({ via: 'key', role: 'owner', admin: null, keyName: 'test', ...(openReports === undefined ? {} : { openReports }) })
const reportsLink = () => within(screen.getByRole('navigation', { name: 'Ana menü' })).getByRole('link', { name: /Şikayetler/ })

describe('Menü', () => {
  it('açık şikayet sayısı bağlantının yanında; sıfırda ve eski sunucuda çizilmez; 99 üstü kısalır', async () => {
    let n: number | undefined = 7
    installFetch({ 'GET /admin/v1/stats': ok(STATS), 'GET /admin/v1/auth/me': () => me(n), 'GET /admin/v1/users': ok({ items: [], nextCursor: null }) })
    renderApp('/')
    await waitFor(() => expect(reportsLink().textContent).toBe('Şikayetler7, 7 açık'))
    const nav = screen.getByRole('navigation', { name: 'Ana menü' })
    n = 240
    fireEvent.click(within(nav).getByRole('link', { name: 'Kullanıcılar' }))
    await waitFor(() => expect(reportsLink().textContent).toBe('Şikayetler99+, 240 açık'))
    n = 0
    fireEvent.click(within(nav).getByRole('link', { name: 'Sayaçlar' }))
    await waitFor(() => expect(reportsLink().textContent).toBe('Şikayetler'))
    n = undefined
    fireEvent.click(within(nav).getByRole('link', { name: 'Kullanıcılar' }))
    await screen.findByRole('heading', { name: 'Kullanıcılar' })
    expect(reportsLink().textContent).toBe('Şikayetler')
  })

  it('şikayet kararından sonra sayı tazelenir', async () => {
    let open = 1
    installFetch({
      'GET /admin/v1/auth/me': () => me(open),
      'GET /admin/v1/reports': ok({ items: [makeReport()], nextCursor: null }),
      [`PATCH /admin/v1/reports/${makeReport().id}`]: () => {
        open = 0
        return ok(makeReport({ status: 'reviewed' }))
      },
    })
    renderApp('/sikayetler')
    await waitFor(() => expect(reportsLink().textContent).toBe('Şikayetler1, 1 açık'))
    fireEvent.click(await screen.findByRole('button', { name: 'İncelendi' }))
    await waitFor(() => expect(reportsLink().textContent).toBe('Şikayetler'))
  })

  it('dar ekran menüsü: düğme açar/kapatır, Esc kapatıp odağı düğmeye verir, sayfa seçilince kapanır', async () => {
    installFetch({ 'GET /admin/v1/stats': ok(STATS), 'GET /admin/v1/users': ok({ items: [], nextCursor: null }) })
    renderApp('/')
    await screen.findByRole('heading', { name: 'Sayaçlar' })
    const toggle = screen.getByRole('button', { name: /Menü/ })
    const menu = document.getElementById(toggle.getAttribute('aria-controls')!)!
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(menu.className).toContain('menu-open')
    fireEvent.keyDown(reportsLink(), { key: 'Escape' })
    expect(menu.className).not.toContain('menu-open')
    expect(document.activeElement).toBe(toggle)
    fireEvent.click(toggle)
    fireEvent.click(within(menu).getByRole('link', { name: 'Kullanıcılar' }))
    expect(menu.className).not.toContain('menu-open')
  })
})

describe('Tablo ve form düzeni (kaynak taraması)', () => {
  const dir = path.resolve(__dirname, '../../src')
  const files = (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx')).map((f) => ({ f, text: fs.readFileSync(path.join(dir, f), 'utf8') }))

  it('her tablo telefonda karta döner (`responsive`) ve hücreler sütun adını taşır', () => {
    for (const { f, text } of files) {
      expect(text.match(/className="table(?! responsive)[^"]*"/g) ?? [], f).toEqual([])
      for (const table of text.match(/<table className="table[\s\S]*?<\/table>/g) ?? []) {
        expect(table.match(/<td(?![^>]*data-label)[^>]*>/g) ?? [], f).toEqual([])
      }
    }
  })

  it('`dl.kv` çiftleri `div` içindedir (yoksa etiket ile değer ayrı sütuna düşer)', () => {
    for (const { f, text } of files) {
      for (const block of text.match(/<dl className="kv">[\s\S]*?<\/dl>/g) ?? []) {
        expect(block.match(/<dt>/g)?.length ?? 0, f).toBe(block.match(/<div>\s*<dt>/g)?.length ?? 0)
      }
    }
  })
})

import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { installFetch, makeReport, ok, renderApp } from '../helpers'

// (2026-12-13) Yapay zekâ sonucu bildirimi: kullanıcı KENDİ sonucunu bildirir; panel yalnızca özelliği görür, değerler ve fotoğraf gelmez.
const LIST = 'GET /admin/v1/reports'

describe('Şikayetler: yapay zekâ sonucu', () => {
  it.each([
    ['meal_estimate', 'Kalori tahmini'],
    ['body_type', 'Vücut tipi analizi'],
  ] as const)('%s: etiket ve özellik görünür; kaldırma/askıya alma yok, inceleme ve reddetme var', async (feature, label) => {
    installFetch({ [LIST]: ok([makeReport({ targetType: 'ai_result', targetId: null, target: null, content: { type: 'ai_result', feature } })]) })
    renderApp('/sikayetler')
    const card = await screen.findByRole('article')
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toContain('Yapay zekâ sonucu')
    expect(within(card).getByText(new RegExp(label))).toBeTruthy()
    expect(within(card).getByText(/gizlilik nedeniyle burada gösterilmez/)).toBeTruthy()
    expect(within(card).queryByRole('button', { name: 'İçeriği kaldır' })).toBeNull()
    expect(within(card).queryByRole('button', { name: 'Kullanıcıyı askıya al' })).toBeNull()
    expect(within(card).getByRole('button', { name: 'İncelendi' })).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'Reddet' })).toBeTruthy()
  })
})

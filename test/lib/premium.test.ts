import { describe, expect, it } from 'vitest'
import type { AdminPremiumGrant, AdminUserPremium } from '../../src/api/types'
import { ADMIN_PREMIUM_MAX_HOURS, buildGrantRequest, formatHours, grantState, hasRevocableAdminPremium, subscriptionDisplayStatus, type GrantDraft } from '../../src/lib/premium'

const NOW = new Date('2026-11-29T12:00:00.000Z')
const HOUR = 3_600_000
const draft = (overrides: Partial<GrantDraft>): GrantDraft => ({ mode: 'd30', hours: '', until: '', ...overrides })
/** `datetime-local` biçimi (yerel saat). */
function localInput(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`
}

function grant(overrides: Partial<AdminPremiumGrant> = {}): AdminPremiumGrant {
  return {
    id: 'g1',
    source: 'admin',
    startsAt: '2026-11-28T12:00:00.000Z',
    endsAt: '2026-12-28T12:00:00.000Z',
    revokedAt: null,
    productId: null,
    environment: null,
    grantedBy: 'moderator-1',
    createdAt: '2026-11-28T12:00:00.000Z',
    ...overrides,
  }
}

function premium(overrides: Partial<AdminUserPremium> = {}, source: string | null = null): AdminUserPremium {
  return {
    entitlements: {
      plan: source ? 'member' : 'free',
      status: source ? 'active' : null,
      endsAt: null,
      matchLimit: source ? null : 2,
      matchSlotsUsed: 0,
      source,
      store: null,
      productId: null,
      willRenew: source ? false : null,
      trial: { available: !source, hours: 24 },
      overLimit: null,
    },
    subscriptions: [],
    grants: [],
    overLimit: null,
    ...overrides,
  }
}

describe('buildGrantRequest', () => {
  it('hazır süreler saat olarak gönderilir', () => {
    expect(buildGrantRequest(draft({ mode: 'h24' }), NOW)).toMatchObject({ ok: true, request: { body: { hours: 24 } } })
    expect(buildGrantRequest(draft({ mode: 'd7' }), NOW)).toMatchObject({ ok: true, request: { body: { hours: 168 }, label: '7 gün (168 saat)' } })
    const r = buildGrantRequest(draft({ mode: 'd30' }), NOW)
    expect(r).toMatchObject({ ok: true, request: { body: { hours: 720 } } })
    if (r.ok) expect(r.request.endsAt.getTime()).toBe(NOW.getTime() + 720 * HOUR)
  })

  it('özel süre: 1-8784 tam sayı; dışı ya da bozuk değer alan hatası verir', () => {
    for (const bad of ['', '0', '-5', '1.5', 'abc', '8785', '100000', '12a']) {
      expect(buildGrantRequest(draft({ mode: 'hours', hours: bad }), NOW), bad).toMatchObject({ ok: false, field: 'hours' })
    }
    expect(buildGrantRequest(draft({ mode: 'hours', hours: '1' }), NOW)).toMatchObject({ ok: true, request: { body: { hours: 1 } } })
    expect(buildGrantRequest(draft({ mode: 'hours', hours: ` ${ADMIN_PREMIUM_MAX_HOURS} ` }), NOW)).toMatchObject({ ok: true, request: { body: { hours: 8784 } } })
  })

  it('bitiş tarihi: yerel saat saat dilimli ISO olur; geçmiş, şimdi, 8784 saatten ileri ve boş değer reddedilir', () => {
    const value = localInput(new Date(NOW.getTime() + 10 * 24 * HOUR))
    const r = buildGrantRequest(draft({ mode: 'until', until: value }), NOW)
    expect(r).toMatchObject({ ok: true, request: { body: { until: new Date(value).toISOString() } } })
    if (r.ok && 'until' in r.request.body) expect(r.request.body.until).toMatch(/Z$/)

    expect(buildGrantRequest(draft({ mode: 'until', until: '' }), NOW)).toMatchObject({ ok: false, field: 'until', error: 'Bitiş tarihini ve saatini seç.' })
    expect(buildGrantRequest(draft({ mode: 'until', until: 'yarın' }), NOW)).toMatchObject({ ok: false, field: 'until' })
    expect(buildGrantRequest(draft({ mode: 'until', until: localInput(new Date(NOW.getTime() - HOUR)) }), NOW)).toMatchObject({ ok: false, error: 'Bitiş tarihi gelecekte olmalı.' })
    expect(buildGrantRequest(draft({ mode: 'until', until: localInput(new Date(NOW.getTime() + 8800 * HOUR)) }), NOW)).toMatchObject({ ok: false, field: 'until' })
  })

  it('formatHours gün katlarını gün olarak yazar', () => {
    expect(formatHours(24)).toBe('1 gün (24 saat)')
    expect(formatHours(48)).toBe('2 gün (48 saat)')
    expect(formatHours(5)).toBe('5 saat')
  })
})

describe('grantState ve hasRevocableAdminPremium', () => {
  it('hak durumu: geri alındı > süresi doldu > başlamadı > etkin', () => {
    expect(grantState(grant({ revokedAt: '2026-11-29T00:00:00.000Z' }), NOW)).toBe('revoked')
    expect(grantState(grant({ endsAt: '2026-11-29T11:00:00.000Z' }), NOW)).toBe('ended')
    expect(grantState(grant({ startsAt: '2026-11-30T00:00:00.000Z' }), NOW)).toBe('scheduled')
    expect(grantState(grant(), NOW)).toBe('active')
  })

  it('geri alınacak yönetici hakkı yalnızca süresi dolmamış, geri alınmamış admin hakkında ya da kaynak admin iken vardır', () => {
    expect(hasRevocableAdminPremium(premium({ grants: [grant()] }), NOW)).toBe(true)
    expect(hasRevocableAdminPremium(premium({}, 'admin'), NOW)).toBe(true)
    expect(hasRevocableAdminPremium(premium({ grants: [grant({ revokedAt: '2026-11-29T00:00:00.000Z' })] }), NOW)).toBe(false)
    expect(hasRevocableAdminPremium(premium({ grants: [grant({ endsAt: '2026-11-29T11:00:00.000Z' })] }), NOW)).toBe(false)
    expect(hasRevocableAdminPremium(premium({ grants: [grant({ source: 'trial', grantedBy: null })] }, 'trial'), NOW)).toBe(false)
    expect(hasRevocableAdminPremium(premium({}, 'subscription'), NOW)).toBe(false)
  })
})

describe('subscriptionDisplayStatus (sunucu effectiveStatus kuralı)', () => {
  const past = '2026-11-29T11:00:00.000Z'
  const future = '2026-12-29T12:00:00.000Z'
  it('bitişi geçmiş active/grace/cancelled satır expired gösterilir; geçerli satır ve bilinmeyen durum olduğu gibi kalır', () => {
    expect(subscriptionDisplayStatus({ status: 'active', endsAt: future }, NOW)).toBe('active')
    expect(subscriptionDisplayStatus({ status: 'active', endsAt: null }, NOW)).toBe('active')
    expect(subscriptionDisplayStatus({ status: 'active', endsAt: past }, NOW)).toBe('expired')
    expect(subscriptionDisplayStatus({ status: 'grace', endsAt: past }, NOW)).toBe('expired')
    expect(subscriptionDisplayStatus({ status: 'cancelled', endsAt: future }, NOW)).toBe('cancelled')
    expect(subscriptionDisplayStatus({ status: 'cancelled', endsAt: past }, NOW)).toBe('expired')
    expect(subscriptionDisplayStatus({ status: 'cancelled', endsAt: null }, NOW)).toBe('expired')
    expect(subscriptionDisplayStatus({ status: 'expired', endsAt: future }, NOW)).toBe('expired')
    expect(subscriptionDisplayStatus({ status: 'paused', endsAt: past }, NOW)).toBe('paused')
  })
})

import type { AdminPremiumGrant, AdminSubscriptionRow, AdminUserPremium, PremiumGrantBody } from '../api/types'

/**
 * Yönetici Premium'u kuralları (foodbudy-backend src/modules/admin/premium.ts + schemas.ts ile aynı sınırlar): `hours` 1-8784 tam
 * sayı YA DA `until` (gelecekte, en çok 8784 saat sonra). Sunucu yine doğrular; burası yalnızca boşuna istek atılmasın diye erken uyarır.
 */
export const ADMIN_PREMIUM_MAX_HOURS = 8784
const HOUR_MS = 3_600_000

export const PREMIUM_PRESETS = [
  { id: 'h24', hours: 24, label: '24 saat' },
  { id: 'd7', hours: 168, label: '7 gün' },
  { id: 'd30', hours: 720, label: '30 gün' },
] as const

export type PresetId = (typeof PREMIUM_PRESETS)[number]['id']
export type GrantMode = PresetId | 'hours' | 'until'

export interface GrantDraft {
  mode: GrantMode
  /** Özel süre alanının ham metni. */
  hours: string
  /** `datetime-local` alanının ham değeri (`YYYY-MM-DDTHH:mm`, bu bilgisayarın saat dilimi). */
  until: string
}

export interface GrantRequest {
  body: PremiumGrantBody
  /** Onay penceresinde gösterilen süre metni. */
  label: string
  /** Tahmini bitiş (saatli seçimde sunucu kendi saatinden hesaplar). */
  endsAt: Date
}

export type GrantResult = { ok: true; request: GrantRequest } | { ok: false; field: 'hours' | 'until'; error: string }

/** `48` → "48 saat", `168` → "7 gün (168 saat)". */
export function formatHours(hours: number): string {
  return hours % 24 === 0 ? `${hours / 24} gün (${hours} saat)` : `${hours} saat`
}

/** Formdaki seçimi istek gövdesine çevirir ya da Türkçe alan hatası döner. `now`: doğrulama anı. */
export function buildGrantRequest(draft: GrantDraft, now: Date = new Date()): GrantResult {
  const preset = PREMIUM_PRESETS.find((p) => p.id === draft.mode)
  if (preset) return { ok: true, request: { body: { hours: preset.hours }, label: formatHours(preset.hours), endsAt: new Date(now.getTime() + preset.hours * HOUR_MS) } }

  if (draft.mode === 'hours') {
    const raw = draft.hours.trim()
    const hours = /^\d{1,5}$/.test(raw) ? Number(raw) : NaN
    if (!Number.isInteger(hours) || hours < 1 || hours > ADMIN_PREMIUM_MAX_HOURS) {
      return { ok: false, field: 'hours', error: `1 ile ${ADMIN_PREMIUM_MAX_HOURS} arasında tam sayı saat gir (${ADMIN_PREMIUM_MAX_HOURS} saat = 366 gün).` }
    }
    return { ok: true, request: { body: { hours }, label: formatHours(hours), endsAt: new Date(now.getTime() + hours * HOUR_MS) } }
  }

  // `datetime-local` değeri saat dilimsizdir; `new Date("YYYY-MM-DDTHH:mm")` onu YEREL saat olarak okur (ECMAScript), ISO'ya çevrilince
  // saat dilimli (`Z`) olur: sunucu `offset` içeren ISO bekler.
  const raw = draft.until.trim()
  const date = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw) ? new Date(raw) : null
  if (!date || Number.isNaN(date.getTime())) return { ok: false, field: 'until', error: 'Bitiş tarihini ve saatini seç.' }
  if (date.getTime() <= now.getTime()) return { ok: false, field: 'until', error: 'Bitiş tarihi gelecekte olmalı.' }
  if (date.getTime() > now.getTime() + ADMIN_PREMIUM_MAX_HOURS * HOUR_MS) {
    return { ok: false, field: 'until', error: `Bitiş en çok ${ADMIN_PREMIUM_MAX_HOURS} saat (366 gün) sonra olabilir.` }
  }
  return { ok: true, request: { body: { until: date.toISOString() }, label: 'seçilen tarihe kadar', endsAt: date } }
}

/**
 * Abonelik satırının GÖSTERİLEN durumu (foodbudy-backend entitlementRules.ts `effectiveStatus`/`isEntitled` ile aynı kural): yönetici ucu satırın HAM
 * durumunu döner; bitişi geçmiş `active`/`grace` ya da `cancelled` satır (kaçan EXPIRATION webhook'u, dönemi biten iptal) `expired` sayılır. Böylece
 * tablo, hesaplanmış hakla çelişen "Etkin" ya da "dönem sonuna kadar geçerli" göstermez. Bilinmeyen durum ve okunamayan tarih olduğu gibi kalır.
 */
export function subscriptionDisplayStatus(row: Pick<AdminSubscriptionRow, 'status' | 'endsAt'>, now: Date = new Date()): string {
  const end = row.endsAt === null ? null : Date.parse(row.endsAt)
  if (end !== null && !Number.isFinite(end)) return row.status
  const future = end !== null && end > now.getTime()
  if (row.status === 'active' || row.status === 'grace') return end === null || future ? row.status : 'expired'
  if (row.status === 'cancelled') return future ? row.status : 'expired'
  return row.status
}

export type GrantState = 'active' | 'revoked' | 'ended' | 'scheduled'

export function grantState(grant: AdminPremiumGrant, now: Date = new Date()): GrantState {
  if (grant.revokedAt) return 'revoked'
  const end = Date.parse(grant.endsAt)
  if (Number.isFinite(end) && end <= now.getTime()) return 'ended'
  const start = Date.parse(grant.startsAt)
  if (Number.isFinite(start) && start > now.getTime()) return 'scheduled'
  return 'active'
}

/**
 * `DELETE` bir şey değiştirir mi: süresi dolmamış, geri alınmamış yönetici hakkı ya da satırsız elle tanınmış üyelik (hesaplanan kaynak
 * `admin`). Uç idempotenttir; bu yalnızca düğmenin anlamsızken kapalı durması içindir.
 */
export function hasRevocableAdminPremium(premium: AdminUserPremium, now: Date = new Date()): boolean {
  if (premium.entitlements.source === 'admin') return true
  return premium.grants.some((g) => g.source === 'admin' && !g.revokedAt && Date.parse(g.endsAt) > now.getTime())
}

// Sunucu değerlerinin Türkçe etiketleri. Bilinmeyen değer olduğu gibi (ham) gösterilir: yeni bir değer paneli bozmaz.

function pick(map: Record<string, string>, value: string | null | undefined): string {
  if (!value) return '—'
  return map[value] ?? value
}

const REPORT_STATUS: Record<string, string> = {
  open: 'Açık',
  reviewed: 'İncelendi',
  actioned: 'İşlem yapıldı',
  dismissed: 'Reddedildi',
}

const REPORT_REASON: Record<string, string> = {
  harassment: 'Taciz',
  body_shaming: 'Beden aşağılama',
  harmful_diet_advice: 'Zararlı diyet önerisi',
  spam_or_fake: 'Spam / sahte',
  inappropriate_content: 'Uygunsuz içerik',
  other: 'Diğer',
}

const TARGET_TYPE: Record<string, string> = {
  user: 'Kullanıcı',
  meal: 'Öğün',
  comment: 'Yorum',
  message: 'Mesaj',
  explore_post: 'Keşfet gönderisi',
  explore_comment: 'Keşfet yorumu',
  ai_result: 'Yapay zekâ sonucu',
}

const CONSENT_KIND: Record<string, string> = {
  terms: 'Kullanım koşulları',
  privacy_notice: 'Gizlilik bildirimi',
  community_rules: 'Topluluk kuralları',
  progress_data: 'İlerleme verisi',
  explore_sharing: 'Keşfet paylaşımı',
  chat_media_scanning: 'Fotoğraf tarama',
  // (2026-12-03) Premium yapay zekâ açık rızaları (sözleşme §8.8).
  meal_estimate: 'Kalori tahmini',
  body_type_analysis: 'Vücut tipi analizi',
}

const USER_STATUS: Record<string, string> = { active: 'Etkin', suspended: 'Askıda' }
const POST_STATUS: Record<string, string> = { published: 'Yayında', removed: 'Kaldırıldı' }
const REPORT_ACTION: Record<string, string> = {
  none: 'İşlem yok',
  remove_content: 'İçerik kaldırıldı',
  suspend_user: 'Kullanıcı askıya alındı',
}
const MEAL_TYPE: Record<string, string> = { breakfast: 'Kahvaltı', lunch: 'Öğle', dinner: 'Akşam', snack: 'Ara öğün' }

const AI_FEATURE: Record<string, string> = { meal_estimate: 'Kalori tahmini', body_type: 'Vücut tipi analizi' }

export const reportStatusLabel = (v: string | null | undefined) => pick(REPORT_STATUS, v)
export const reportReasonLabel = (v: string | null | undefined) => pick(REPORT_REASON, v)
export const aiFeatureLabel = (v: string | null | undefined) => pick(AI_FEATURE, v)
export const targetTypeLabel = (v: string | null | undefined) => pick(TARGET_TYPE, v)
export const consentKindLabel = (v: string | null | undefined) => pick(CONSENT_KIND, v)
export const userStatusLabel = (v: string | null | undefined) => pick(USER_STATUS, v)
export const postStatusLabel = (v: string | null | undefined) => pick(POST_STATUS, v)
export const reportActionLabel = (v: string | null | undefined) => pick(REPORT_ACTION, v)
export const mealTypeLabel = (v: string | null | undefined) => pick(MEAL_TYPE, v)

// ─── Premium ─────────────────────────────────────────────────────────────────

const PLAN: Record<string, string> = { free: 'Ücretsiz', member: 'Premium' }
const PREMIUM_SOURCE: Record<string, string> = {
  subscription: 'Mağaza aboneliği',
  pass: 'Günlük geçiş',
  trial: 'Ücretsiz deneme',
  admin: 'Yönetici hakkı',
}
const SUBSCRIPTION_STATUS: Record<string, string> = {
  active: 'Etkin',
  grace: 'Ödeme sorunu (ek süre)',
  cancelled: 'İptal edildi (dönem sonuna kadar geçerli)',
  expired: 'Süresi doldu',
}
const STORE: Record<string, string> = { apple: 'App Store', google: 'Google Play', revenuecat: 'RevenueCat' }
const STORE_ENVIRONMENT: Record<string, string> = { sandbox: 'Sandbox (test)', production: 'Canlı' }
/** Sabit mağaza ürün kimlikleri (App Store kimlikleri; Google Play RevenueCat'te `abonelik:temel-plan` biçiminde gelir). */
const PRODUCT: Record<string, string> = {
  'com.foodbudy.premium.monthly': 'Aylık abonelik',
  'com.foodbudy.premium.weekly': 'Haftalık abonelik',
  'com.foodbudy.premium.day': 'Günlük geçiş (24 sa)',
  'premium:monthly': 'Aylık abonelik',
  'premium:weekly': 'Haftalık abonelik',
  premium: 'Abonelik',
  premium_day: 'Günlük geçiş (24 sa)',
}

export const planLabel = (v: string | null | undefined) => pick(PLAN, v)
export const premiumSourceLabel = (v: string | null | undefined) => pick(PREMIUM_SOURCE, v)
export const subscriptionStatusLabel = (v: string | null | undefined) => pick(SUBSCRIPTION_STATUS, v)
export const storeLabel = (v: string | null | undefined) => pick(STORE, v)
export const storeEnvironmentLabel = (v: string | null | undefined) => pick(STORE_ENVIRONMENT, v)
/** Bilinen ürün için Türkçe ad; bilinmeyende `null` (ham kimlik ayrıca gösterilir). */
export const productLabel = (v: string | null | undefined): string | null => (v ? (PRODUCT[v] ?? null) : null)

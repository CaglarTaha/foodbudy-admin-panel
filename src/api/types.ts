// Yönetici API'si tipleri: docs/dev/profile-viewonce-admin-contract.md "D. Yönetici API" + mevcut /reports uçları
// (foodbudy-backend src/modules/matching/moderation.ts). Alanlar sunucudan geldiği gibidir; boş olabilecekler `null`.

/** İmleçli sayfalama zarfı: `{ data: { items, nextCursor } }` içindeki `data`. */
export interface Page<T> {
  items: T[]
  nextCursor: string | null
}

// ─── Sayaçlar ────────────────────────────────────────────────────────────────

export interface AdminStats {
  users: { total: number; verified: number; suspended: number; last7dSignups: number }
  matches: { active: number; pending: number }
  messages: { last24h: number }
  reports: { open: number }
  explore: { posts: number }
  profilePhotos: { total: number }
  /** (2026-11-29) Premium toplamları. Eski sunucu sürümünde yoktur: arayüz alan yokken bölümü çizmez. */
  premium?: AdminPremiumStats
  /** (2026-12-03) Premium yapay zekâ sayaçları (son 24 saat). Eski sunucu sürümünde yoktur: arayüz alan yokken kartı çizmez. */
  ai?: AdminAiStats
  /** (2026-12-15) Telefon doğrulaması: son 24 saatte SMS, doğrulanmış kullanıcı, sağlayıcı ve kalan kredi (okunamazsa null). */
  phone?: { sms24h: number; verifiedUsers: number; provider: 'verimor' | 'log' | 'none' | string; smsBalance: number | null }
}

/** (2026-12-15) `GET /stats/daily`: UTC günleri, eksik gün sıfırla doldurulmuş. */
export interface AdminDailyPoint {
  day: string
  signups: number
  meals: number
  messages: number
  matches: number
}

// ─── (2026-12-15) Kişi hesapları, ayarlar, duyurular, izin listesi, yorumlar ───────────────────

export type AdminRole = 'owner' | 'moderator'

export interface AdminAccount {
  id: string
  email: string
  displayName: string
  role: AdminRole
  totpEnabled: boolean
  mustChangePassword: boolean
  disabled: boolean
  lastLoginAt: string | null
  createdAt: string
}

/** `GET /auth/me`: anahtarla girişte `admin` null ve rol `owner`. */
export interface AdminMe {
  via: 'session' | 'key'
  role: AdminRole
  admin: AdminAccount | null
  keyName?: string
}

export type AdminLoginStart = { step: 'totp'; challenge: string } | { step: 'enroll'; challenge: string; secret: string; otpauthUrl: string }

export interface AdminSessionResult {
  token: string
  expiresAt: string
  admin: AdminAccount
}

export interface AdminAccountWithPassword {
  admin: AdminAccount
  /** Yalnızca bir kez gösterilir. */
  temporaryPassword?: string
}

export type SettingValue = boolean | string | number

export interface AdminSetting {
  key: string
  kind: 'boolean' | 'enum' | 'int'
  values?: string[]
  min?: number
  max?: number
  value: SettingValue
  envValue: SettingValue
  override: SettingValue | null
  updatedAt: string | null
  /** Açmayı engelleyen eksikler (Türkçe). */
  blockers: string[]
  notes: string[]
}

export interface AdminAnnouncement {
  id: string
  titleTr: string
  bodyTr: string
  titleEn: string
  bodyEn: string
  createdBy: string
  status: 'queued' | 'sending' | 'done' | 'cancelled'
  recipients: number
  delivered: number
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}

export interface AllowlistEntry {
  email: string
  note: string | null
  addedBy: string
  createdAt: string
}

export interface AdminExploreComment {
  id: string
  postId: string | null
  parentId: string | null
  authorId: string | null
  authorDisplayName: string | null
  body: string
  status: 'published' | 'removed'
  removedReason: string | null
  createdAt: string
}

export type KvkkDeleteReason = 'kvkk_request' | 'email_request' | 'other'

/**
 * Yapay zekâ sayaçları (foodbudy-backend docs/api-contract.md §8.6 `stats.ai`, §8.8). Kullanıcı/içerik bilgisi YOKTUR: yönetici kimsenin
 * tahminini, vücut tipi sonucunu ya da fotoğrafını görmez.
 */
export interface AdminAiStats {
  /** Son 24 saatte `ok` sonuçlanan öğün (kalori) tahmini çağrıları. */
  mealEstimates24h: number
  /** Son 24 saatte `ok` sonuçlanan vücut tipi analizleri. */
  bodyTypes24h: number
  /** Son 24 saatteki TÜM çağrıların (ret ve hata dahil, sayı biliniyorsa) giriş token toplamı. */
  inputTokens24h: number
  /** Son 24 saatteki TÜM çağrıların çıkış token toplamı. */
  outputTokens24h: number
}

// ─── Premium (foodbudy-backend docs/api-contract.md §4 Entitlements, §8.6 yönetici uçları) ─────

export interface AdminPremiumStats {
  /** `plan = 'member'` profiller. */
  members: number
  /** Kaynak başına ŞU AN geçerli hakkı olan kullanıcı sayısı. */
  subscriptions: number
  passes: number
  trials: number
  admin: number
  /** Buddy seçimi bekleyenler (Premium bitti, ücretsiz sınır aşılıyor). */
  overLimit: number
  /** Etkin paywall bayrağı (`app_settings` kaydı varsa o, yoksa ortam değişkeni). */
  paywallEnabled: boolean
}

/** Kullanıcının uygulamada gördüğü hesaplanmış hak (sunucu değerleri; bilinmeyen değer ham gösterilir). */
export interface Entitlements {
  plan: string
  /** `active` | `grace` | `cancelled` | `expired` | `null` */
  status: string | null
  endsAt: string | null
  /** `null` = sınırsız. */
  matchLimit: number | null
  matchSlotsUsed: number
  /** `subscription` | `pass` | `trial` | `admin` | `null` */
  source: string | null
  /** `apple` | `google` | `null` */
  store: string | null
  productId: string | null
  willRenew: boolean | null
  trial: { available: boolean; hours: number }
  overLimit: { keep: number; activeCount: number; deadline: string } | null
}

export interface AdminSubscriptionRow {
  /** `apple` | `google` | `revenuecat` */
  provider: string
  status: string
  productId: string | null
  /** `sandbox` | `production` | `null` (eski satır) */
  environment: string | null
  startedAt: string
  endsAt: string | null
  updatedAt: string
}

export interface AdminPremiumGrant {
  id: string
  /** `trial` | `pass` | `admin` */
  source: string
  startsAt: string
  endsAt: string
  revokedAt: string | null
  productId: string | null
  environment: string | null
  /** Yönetici hakkında veren anahtarın ADI (anahtarın kendisi değil). */
  grantedBy: string | null
  createdAt: string
}

/** Kullanıcı ayrıntısındaki ve ver/geri al yanıtındaki Premium bölümü. Mağaza işlem kimliği DÖNMEZ. */
export interface AdminUserPremium {
  entitlements: Entitlements
  subscriptions: AdminSubscriptionRow[]
  /** En yeni 50 hak (yeniden eskiye). */
  grants: AdminPremiumGrant[]
  overLimit: { startedAt: string; deadline: string } | null
}

/** `POST /admin/v1/users/{id}/premium`: TAM OLARAK biri. */
export type PremiumGrantBody = { hours: number } | { until: string }

export interface PaywallSettingResult {
  paywallEnabled: boolean
  /** Açarken eksik RevenueCat yapılandırması (Türkçe metin, sır değeri yok). */
  warnings: string[]
}

// ─── Şikayetler ──────────────────────────────────────────────────────────────

export const REPORT_STATUSES = ['open', 'reviewed', 'actioned', 'dismissed'] as const
export type ReportStatus = (typeof REPORT_STATUSES)[number]
export type ReportDecision = Exclude<ReportStatus, 'open'>
export type ReportAction = 'none' | 'remove_content' | 'suspend_user'
export type ReportTargetType = 'user' | 'meal' | 'comment' | 'message' | 'explore_post' | 'explore_comment' | 'ai_result'

export interface PartyRef {
  userId: string
  displayName: string | null
}

export interface ReportTarget extends PartyRef {
  suspended: boolean
}

/**
 * Şikayet edilen içerik. Türe göre farklı alanlar dolar (öğün / yorum / mesaj / Keşfet gönderisi / Keşfet yorumu); alanların
 * hepsi opsiyoneldir, çünkü kaldırılmış içerik yalnızca `{ type, id, removed: true }` döner. İstisna Keşfet yorumu: şikayetli yorum
 * silinmez, kullanıcılardan gizlenir; kaldırılmış olsa da (`removed: true`) metniyle inceleme için döner.
 *
 * (2026-12-06, YAN; foodbudy-backend docs/api-contract.md §8.6, §6.4) Yorum yanıtı yeni bir hedef türü DEĞİLDİR: `comment` ve
 * `explore_comment` içeriklerine (yorum satırı varken) `parentId`, `parentExcerpt`, `parentRemoved` eklenir. Eski sunucu bu alanları
 * göndermez: arayüz alan yokken yanıt bağlamını hiç çizmez.
 */
export interface ReportContent {
  type: string
  /** Yapay zekâ sonucu bildiriminde (`ai_result`) yoktur. */
  id?: string
  /** (2026-12-13) `ai_result`: hangi özellik bildirildi. Sonuç değerleri ve fotoğraf panele HİÇ gelmez (sözleşme §8.6). */
  feature?: 'meal_estimate' | 'body_type'
  /** Keşfet yorumunda (2026-12-06, YAN) `removed_at` YA DA `deleted_at` doluysa `true`. */
  removed?: boolean
  // öğün
  note?: string | null
  mealType?: string
  // yorum, mesaj, Keşfet yorumu. (2026-12-06, YAN) Keşfet yorumunun metni temizlenmişse (yer tutucu, `deleted_at`) `null`.
  body?: string | null
  // Keşfet yorumu (2026-12-03): gönderisi ve yazarı. Gönderi (sahibinin hesabıyla) silindiyse `postId` null'dır.
  postId?: string | null
  /** Yorumun yazarı. (2026-12-06, YAN) Keşfet'te yazarının hesabı silinmiş yer tutucuda `null`. */
  authorId?: string | null
  // öğün yorumu: öğünü ve eşleşmesi
  mealId?: string
  matchId?: string
  // (2026-12-06, YAN) yorum yanıtı bağlamı: yalnızca `comment` / `explore_comment` içeriklerinde, yorum satırı varken.
  /** Yanıtsa KÖK (üst düzey) yorumun kimliği; üst düzey yorumda `null`. Dolu → "Yanıt". */
  parentId?: string | null
  /** Kökün metninin ilk 80 kod noktası (kısaltıldıysa sonunda `…`); kökün metni yoksa (temizlenmiş ya da satır yok) `null`. */
  parentExcerpt?: string | null
  /** Kök canlı değil (silinmiş, kaldırılmış) ya da yok. */
  parentRemoved?: boolean
  // mesaj (görsel dahil) ve Keşfet
  caption?: string | null
  kind?: string
  status?: string
  width?: number | null
  height?: number | null
  /** Moderatör kapsamlı, kısa ömürlü görsel adresleri. */
  photoUrl?: string | null
  imageUrl?: string | null
  createdAt?: string
  eatenAt?: string
}

export interface AdminReport {
  id: string
  status: ReportStatus
  reason: string
  targetType: ReportTargetType
  targetId: string | null
  action: string | null
  createdAt: string
  reviewedAt: string | null
  reporter: PartyRef
  /** Hedef hesap silindiyse `null` (şikayet anonimleşir). */
  target: ReportTarget | null
  content: ReportContent | null
}

export interface PatchReportBody {
  status: ReportDecision
  action?: ReportAction
}

/**
 * `GET /admin/v1/reports` sorgusu (API sözleşmesi, yorum/sayfalama dalgası §7). Yeni sunucu `{ items, nextCursor }` döner ve sıra
 * `(createdAt, id)` artandır (açık kuyruk en eskiden başlar). Eski sunucu düz dizi + `offset` döner; panel bunu `o:<ofset>` imleciyle
 * taklit eder (yedek bir sürüm daha korunur).
 */
export interface ListReportsParams {
  status?: ReportStatus
  /** Yalnız bu kullanıcı HAKKINDAKİ şikayetler (UUID). Eski sunucu tanımaz; panel dizi yanıtında süzgeci kendisi uygular. */
  targetUserId?: string
  /** Sunucunun gerçek (opak) imleci ya da eski sunucu için `o:<ofset>`; ilk sayfada yok. */
  cursor?: string
  limit?: number
}

/** `listReports` sonucu: sayfa zarfı + eski sunucuda kullanıcı süzgecinin istemcide uygulandığı bilgisi. */
export interface AdminReportsPage extends Page<AdminReport> {
  /**
   * Eski sunucu `targetUserId`yi tanımadı (tüm kuyruğu döndü); süzgeç bu sayfaya istemcide uygulandı. Sayfa seyrek ya da boş
   * olabilir ama devamında eşleşme olabilir: arayüz bunu söyler. Yeni sunucuda hiç gelmez.
   */
  clientFiltered?: true
}

// ─── Kullanıcılar ────────────────────────────────────────────────────────────

export type UserStatus = 'active' | 'suspended'

export interface AdminUserListItem {
  id: string
  displayName: string | null
  /** `a***@gmail.com`: düz e-posta HİÇBİR yanıtta yoktur. */
  emailMasked: string
  status: UserStatus
  createdAt: string
  openReportCount: number
  matchCount: number
}

export interface ConsentRecord {
  kind: string
  grantedAt: string
  revokedAt: string | null
}

export interface ReportAgainst {
  id: string
  reason: string
  status: ReportStatus
  createdAt: string
}

export interface AdminUserDetail {
  id: string
  displayName: string | null
  emailMasked: string
  emailVerified: boolean
  status: UserStatus
  suspendedAt: string | null
  createdAt: string
  goal: string | null
  dietStyle: string | null
  language: string | null
  plan: string | null
  avatarModerated: boolean
  favoriteFoods: string[]
  photoCount: number
  counts: { matches: number; messagesSent: number; reportsAgainst: number; reportsFiled: number }
  consents: ConsentRecord[]
  recentReportsAgainst: ReportAgainst[]
  /** (2026-11-29) Eski sunucu sürümünde yoktur: arayüz alan yokken Premium eylemlerini göstermez. */
  premium?: AdminUserPremium
  /** (2026-12-15) Aşağıdaki alanlar eski sunucuda yoktur: arayüz alan yokken bölümü çizmez. Numaranın tamamı gelmez (maskeli). */
  phone?: { verified: boolean; masked: string | null; verifiedAt: string | null }
  authMethods?: Array<'password' | 'google' | 'apple'>
  sessions?: Array<{ platform: string | null; startedAt: string; lastRefreshAt: string }>
  devices?: Array<{ platform: string; lastSeenAt: string }>
  purchaseAcknowledgements?: Array<{ productId: string; version: string; platform: string | null; appVersion: string | null; acceptedAt: string }>
}

export interface AdminProfilePhoto {
  id: string
  /** Moderatör kapsamlı, kısa ömürlü adres. */
  url: string
  width: number
  height: number
  position: number
}

// ─── İçerik ──────────────────────────────────────────────────────────────────

export type ExplorePostStatus = 'published' | 'removed'

export interface AdminExplorePost {
  id: string
  authorDisplayName: string | null
  status: ExplorePostStatus
  createdAt: string
  /** Moderatör kapsamlı, kısa ömürlü adres; kaldırılmış gönderide `null` olabilir. */
  photoUrl: string | null
  caption: string | null
}

// ─── Denetim izi ─────────────────────────────────────────────────────────────

export interface AdminAuditEntry {
  id: string
  at: string
  keyName: string
  action: string
  targetType: string | null
  targetId: string | null
}

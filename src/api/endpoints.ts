import type { HttpClient, RequestOptions } from './client'
import type {
  AdminAccount,
  AdminAccountWithPassword,
  AdminAnnouncement,
  AdminAuditEntry,
  AdminDailyPoint,
  AdminExploreComment,
  AdminLoginStart,
  AdminMe,
  AdminRole,
  AdminSessionResult,
  AdminSetting,
  AllowlistEntry,
  KvkkDeleteReason,
  SettingValue,
  AdminExplorePost,
  AdminProfilePhoto,
  AdminReport,
  AdminReportsPage,
  AdminStats,
  AdminUserDetail,
  AdminUserListItem,
  AdminUserPremium,
  ExplorePostStatus,
  ListReportsParams,
  Page,
  PatchReportBody,
  PaywallSettingResult,
  PremiumGrantBody,
  UserStatus,
} from './types'

/** Sayfa boyutu varsayılanları (sözleşme: varsayılan 25, en çok 100; mevcut /reports: en çok 200). */
export const PAGE_SIZE = 25

interface Signal {
  signal?: AbortSignal
}

/**
 * `/reports` sayfalaması iki biçimi tanır:
 * - Yeni sunucu `{ items, nextCursor }` döner; gerçek (opak, base64url) imleç OLDUĞU GİBİ `cursor` ile gider, `offset` GİTMEZ
 *   (sunucu `offset` görürse eski kipe geçer).
 * - Eski sunucu `offset` kullanır ve düz dizi döner (yedek bir sürüm daha korunur): arayüz tek bir sayfalama biçimi bilsin diye
 *   `o:<offset>` biçiminde yapay bir imleç üretilir. Gerçek imleç base64url olduğundan `:` içermez; iki biçim karışmaz.
 */
const OFFSET_PREFIX = 'o:'

export function offsetCursor(offset: number): string {
  return `${OFFSET_PREFIX}${offset}`
}

/** İmleç eski sunucunun ofset yedeği mi (`o:<offset>`)? Ofset kayması telafisi yalnız bu durumda anlamlıdır. */
export function isOffsetCursor(cursor: string | null | undefined): cursor is string {
  return typeof cursor === 'string' && cursor.startsWith(OFFSET_PREFIX)
}

function parseOffsetCursor(cursor: string | undefined): { offset?: number; cursor?: string } {
  if (!cursor) return {}
  if (isOffsetCursor(cursor)) {
    const offset = Number(cursor.slice(OFFSET_PREFIX.length))
    return Number.isInteger(offset) && offset >= 0 ? { offset } : {}
  }
  return { cursor }
}

/** `o:<offset>` imlecinin ofseti; gerçek imleçte ya da biçimsizse `undefined`. */
export function offsetOfCursor(cursor: string | null | undefined): number | undefined {
  return isOffsetCursor(cursor) ? parseOffsetCursor(cursor).offset : undefined
}

function normalizePage<T>(data: unknown): Page<T> {
  if (data && typeof data === 'object' && 'items' in data && Array.isArray((data as Page<T>).items)) {
    const page = data as Page<T>
    return { items: page.items, nextCursor: typeof page.nextCursor === 'string' ? page.nextCursor : null }
  }
  return { items: [], nextCursor: null }
}

export function createAdminApi(http: HttpClient) {
  const get = <T>(path: string, o?: RequestOptions) => http.request<T>('GET', path, o)

  return {
    /** Giriş doğrulaması: anahtarı kaydetmeden önce `stats` ile dener; `401` oturum kancasını tetiklemez. */
    verifyKey: (key: string, signal?: AbortSignal) => get<AdminStats>('/stats', { key, skipUnauthorizedHandler: true, signal }),

    stats: ({ signal }: Signal = {}) => get<AdminStats>('/stats', { signal }),

    /**
     * Şikayetler (sözleşme §7): `status` ve `targetUserId` süzgeçleri; ilk sayfada imleç de ofset de gitmez. Sonraki sayfa yalnız
     * `nextCursor !== null` iken istenir (`usePagedList`); yeni sunucu son sayfada `null` döndüğünden boş fazladan istek olmaz.
     */
    async listReports(params: ListReportsParams & Signal = {}): Promise<AdminReportsPage> {
      const limit = params.limit ?? PAGE_SIZE
      const where = parseOffsetCursor(params.cursor)
      const targetUserId = params.targetUserId?.trim().toLowerCase() || undefined
      const data = await get<unknown>('/reports', {
        query: { status: params.status, targetUserId, limit, offset: where.offset, cursor: where.cursor },
        signal: params.signal,
      })
      if (Array.isArray(data)) {
        // ESKİ sunucu (bir sürüm korunur): düz dizi + ofset; sonraki sayfa "dolu sayfa geldiyse devamı olabilir" diye tahmin edilir.
        // Eski sunucu `targetUserId`yi tanımaz (bilinmeyen sorgu alanını atıp tüm kuyruğu döner): süzgeç burada uygulanır.
        // Ofset HAM satır sayısıyla ilerler: süzülüp gizlenen satırlar da sunucudaki sırada yer kaplar.
        const raw = data as AdminReport[]
        const nextOffset = (where.offset ?? 0) + raw.length
        const nextCursor = raw.length >= limit ? offsetCursor(nextOffset) : null
        if (!targetUserId) return { items: raw, nextCursor }
        // Sayfa seyrek ya da boş olabilir (devamında eşleşme olabilir): `clientFiltered` ile arayüz "şikayet yok" demek yerine bunu söyler.
        return { items: raw.filter((r) => r.target?.userId.toLowerCase() === targetUserId), nextCursor, clientFiltered: true }
      }
      return normalizePage<AdminReport>(data)
    },

    patchReport: (id: string, body: PatchReportBody) => http.request<AdminReport>('PATCH', `/reports/${encodeURIComponent(id)}`, { body }),

    async listUsers(params: { query?: string; status?: UserStatus; cursor?: string; limit?: number } & Signal = {}): Promise<Page<AdminUserListItem>> {
      const data = await get<unknown>('/users', {
        query: { query: params.query?.trim(), status: params.status, cursor: params.cursor, limit: params.limit ?? PAGE_SIZE },
        signal: params.signal,
      })
      return normalizePage<AdminUserListItem>(data)
    },

    user: (id: string, { signal }: Signal = {}) => get<AdminUserDetail>(`/users/${encodeURIComponent(id)}`, { signal }),

    async userPhotos(id: string, { signal }: Signal = {}): Promise<AdminProfilePhoto[]> {
      const data = await get<{ photos?: AdminProfilePhoto[] }>(`/users/${encodeURIComponent(id)}/profile-photos`, { signal })
      return Array.isArray(data?.photos) ? data.photos : []
    },

    removeUserPhoto: (userId: string, photoId: string) =>
      http.request<void>('DELETE', `/users/${encodeURIComponent(userId)}/profile-photos/${encodeURIComponent(photoId)}`),

    revokeSessions: (userId: string) => http.request<void>('POST', `/users/${encodeURIComponent(userId)}/revoke-sessions`),

    suspendUser: (userId: string) => http.request<void>('POST', `/users/${encodeURIComponent(userId)}/suspend`),

    unsuspendUser: (userId: string) => http.request<void>('POST', `/users/${encodeURIComponent(userId)}/unsuspend`),

    /** Yönetici Premium'u: `{ hours }` (1-8784) ya da `{ until }` (saat dilimli ISO). `201 { data: AdminUserPremium }`. */
    grantPremium: (userId: string, body: PremiumGrantBody) => http.request<AdminUserPremium>('POST', `/users/${encodeURIComponent(userId)}/premium`, { body }),

    /** Yalnızca süresi dolmamış YÖNETİCİ haklarını geri alır (mağaza aboneliği/geçiş/deneme kalır). İdempotent. */
    revokePremium: (userId: string) => http.request<AdminUserPremium>('DELETE', `/users/${encodeURIComponent(userId)}/premium`),

    /** Premium satışı (paywall) açık/kapalı: `app_settings` kaydı ortam değişkenini ezer. */
    setPaywall: (enabled: boolean) => http.request<PaywallSettingResult>('PUT', '/settings/paywall', { body: { enabled } }),

    removeMessage: (messageId: string) => http.request<void>('DELETE', `/messages/${encodeURIComponent(messageId)}`),

    async listExplorePosts(params: { status?: ExplorePostStatus; cursor?: string; limit?: number } & Signal = {}): Promise<Page<AdminExplorePost>> {
      const data = await get<unknown>('/explore/posts', {
        query: { status: params.status, cursor: params.cursor, limit: params.limit ?? PAGE_SIZE },
        signal: params.signal,
      })
      return normalizePage<AdminExplorePost>(data)
    },

    removeExplorePost: (postId: string) => http.request<void>('DELETE', `/explore/posts/${encodeURIComponent(postId)}`),

    // ─── (2026-12-15) Kişi hesabı girişi (`/auth/*`): `login`/`totp` kimliksizdir, 401 oturum kancasını tetiklemez ───
    loginStart: (email: string, password: string) =>
      http.request<AdminLoginStart>('POST', '/auth/login', { body: { email, password }, anonymous: true, skipUnauthorizedHandler: true }),
    loginTotp: (challenge: string, code: string) =>
      http.request<AdminSessionResult>('POST', '/auth/totp', { body: { challenge, code }, anonymous: true, skipUnauthorizedHandler: true }),
    /** Oturumu/anahtarı doğrular; `key` verilirse henüz kaydedilmemiş kimlikle sorar. */
    me: ({ signal, key }: Signal & { key?: string } = {}) => get<AdminMe>('/auth/me', { signal, key, skipUnauthorizedHandler: !!key }),
    logout: () => http.request<void>('POST', '/auth/logout', { skipUnauthorizedHandler: true }),
    changePassword: (currentPassword: string, newPassword: string) => http.request<AdminAccount>('POST', '/auth/password', { body: { currentPassword, newPassword } }),

    listAdmins: ({ signal }: Signal = {}) => get<AdminAccount[]>('/admins', { signal }),
    createAdmin: (body: { email: string; displayName: string; role: AdminRole }) => http.request<AdminAccountWithPassword>('POST', '/admins', { body }),
    updateAdmin: (id: string, body: { role?: AdminRole; disabled?: boolean }) =>
      http.request<AdminAccount>('PATCH', `/admins/${encodeURIComponent(id)}`, { body }),
    resetAdmin: (id: string, body: { password?: boolean; totp?: boolean }) => http.request<AdminAccountWithPassword>('POST', `/admins/${encodeURIComponent(id)}/reset`, { body }),

    // ─── Ayarlar, izin listesi, duyurular ───
    settings: ({ signal }: Signal = {}) => get<AdminSetting[]>('/settings', { signal }),
    /** `null`: panel değeri silinir, ortam değişkenine dönülür. */
    putSetting: (key: string, value: SettingValue | null) => http.request<AdminSetting>('PUT', `/settings/${encodeURIComponent(key)}`, { body: { value } }),

    allowlist: ({ signal }: Signal = {}) => get<{ items: AllowlistEntry[]; total: number }>('/signup-allowlist', { signal }),
    addAllowlist: (email: string, note?: string) => http.request<AllowlistEntry>('POST', '/signup-allowlist', { body: { email, ...(note ? { note } : {}) } }),
    removeAllowlist: (email: string) => http.request<void>('POST', '/signup-allowlist/remove', { body: { email } }),

    announcements: ({ signal }: Signal = {}) => get<AdminAnnouncement[]>('/announcements', { signal }),
    createAnnouncement: (body: { titleTr: string; bodyTr: string; titleEn: string; bodyEn: string }) => http.request<AdminAnnouncement>('POST', '/announcements', { body }),
    cancelAnnouncement: (id: string) => http.request<AdminAnnouncement>('POST', `/announcements/${encodeURIComponent(id)}/cancel`),

    // ─── Yorumlar, istatistik, KVKK, telefon ───
    async listExploreComments(params: { status?: 'published' | 'removed'; userId?: string; cursor?: string; limit?: number } & Signal = {}): Promise<Page<AdminExploreComment>> {
      const data = await get<unknown>('/explore/comments', {
        query: { status: params.status, userId: params.userId?.trim() || undefined, cursor: params.cursor, limit: params.limit ?? PAGE_SIZE },
        signal: params.signal,
      })
      return normalizePage<AdminExploreComment>(data)
    },
    removeExploreComment: (id: string) => http.request<void>('DELETE', `/explore/comments/${encodeURIComponent(id)}`),
    removeMealComment: (id: string) => http.request<void>('DELETE', `/meal-comments/${encodeURIComponent(id)}`),

    async dailyStats(days = 30, { signal }: Signal = {}): Promise<AdminDailyPoint[]> {
      const data = await get<{ days?: AdminDailyPoint[] }>('/stats/daily', { query: { days }, signal })
      return Array.isArray(data?.days) ? data.days : []
    },

    resetUserPhone: (userId: string) => http.request<void>('POST', `/users/${encodeURIComponent(userId)}/reset-phone`),
    /** KVKK veri dökümü (JSON). Sunucu `Content-Disposition: attachment` döner; arayüz dosya olarak indirir. */
    exportUser: (userId: string) => get<Record<string, unknown>>(`/users/${encodeURIComponent(userId)}/export`),
    deleteUser: (userId: string, body: { confirmUserId: string; reason: KvkkDeleteReason }) =>
      http.request<{ storageFailures: number }>('POST', `/users/${encodeURIComponent(userId)}/delete`, { body }),

    async listAudit(params: { cursor?: string; limit?: number } & Signal = {}): Promise<Page<AdminAuditEntry>> {
      const data = await get<unknown>('/audit', { query: { cursor: params.cursor, limit: params.limit ?? PAGE_SIZE }, signal: params.signal })
      return normalizePage<AdminAuditEntry>(data)
    },
  }
}

export type AdminApi = ReturnType<typeof createAdminApi>

import type { HttpClient, RequestOptions } from './client'
import type {
  AdminAuditEntry,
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

    async listAudit(params: { cursor?: string; limit?: number } & Signal = {}): Promise<Page<AdminAuditEntry>> {
      const data = await get<unknown>('/audit', { query: { cursor: params.cursor, limit: params.limit ?? PAGE_SIZE }, signal: params.signal })
      return normalizePage<AdminAuditEntry>(data)
    },
  }
}

export type AdminApi = ReturnType<typeof createAdminApi>

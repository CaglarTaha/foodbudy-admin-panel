import type { HttpClient, RequestOptions } from './client'
import type {
  AdminAuditEntry,
  AdminExplorePost,
  AdminProfilePhoto,
  AdminReport,
  AdminStats,
  AdminUserDetail,
  AdminUserListItem,
  AdminUserPremium,
  ExplorePostStatus,
  Page,
  PatchReportBody,
  PaywallSettingResult,
  PremiumGrantBody,
  ReportStatus,
  UserStatus,
} from './types'

/** Sayfa boyutu varsayılanları (sözleşme: varsayılan 25, en çok 100; mevcut /reports: en çok 200). */
export const PAGE_SIZE = 25

interface Signal {
  signal?: AbortSignal
}

/**
 * Mevcut `/reports` ucu imleç DEĞİL `offset` kullanır ve düz dizi döner; arayüz tek bir sayfalama biçimi bilsin diye
 * `o:<offset>` biçiminde yapay bir imleç üretilir. Sunucu ileride `{ items, nextCursor }` dönerse o imleç olduğu gibi kullanılır.
 */
const OFFSET_PREFIX = 'o:'

export function offsetCursor(offset: number): string {
  return `${OFFSET_PREFIX}${offset}`
}

function parseOffsetCursor(cursor: string | undefined): { offset?: number; cursor?: string } {
  if (!cursor) return {}
  if (cursor.startsWith(OFFSET_PREFIX)) {
    const offset = Number(cursor.slice(OFFSET_PREFIX.length))
    return Number.isInteger(offset) && offset >= 0 ? { offset } : {}
  }
  return { cursor }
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

    async listReports(params: { status?: ReportStatus; cursor?: string; limit?: number } & Signal = {}): Promise<Page<AdminReport>> {
      const limit = params.limit ?? PAGE_SIZE
      const where = parseOffsetCursor(params.cursor)
      const data = await get<unknown>('/reports', { query: { status: params.status, limit, offset: where.offset, cursor: where.cursor }, signal: params.signal })
      if (Array.isArray(data)) {
        const items = data as AdminReport[]
        const nextOffset = (where.offset ?? 0) + items.length
        return { items, nextCursor: items.length >= limit ? offsetCursor(nextOffset) : null }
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

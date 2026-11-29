import { ArrowsClockwiseIcon } from '@phosphor-icons/react'
import { Ico } from './Ico'
import type { ReactNode } from 'react'
import { errorDetail, userMessage } from '../api/client'

export function Loading({ label = 'Yükleniyor…' }: { label?: string }) {
  return (
    <p className="loading" role="status">
      {label}
    </p>
  )
}

export interface ErrorNoticeProps {
  error: unknown
  onRetry?: () => void
  /** Hata başlığı (ör. "Kullanıcılar yüklenemedi"). */
  title?: string
}

/** Hata bildirimi: Türkçe metin + kod/durum; anahtar ve sunucunun ham iletisi GÖSTERİLMEZ. */
export function ErrorNotice({ error, onRetry, title }: ErrorNoticeProps) {
  const detail = errorDetail(error)
  return (
    <div className="notice notice-error" role="alert">
      {title ? <strong>{title}</strong> : null}
      <span>{userMessage(error)}</span>
      {detail ? <span className="muted small">{detail}</span> : null}
      {onRetry ? (
        <button type="button" className="btn btn-small" onClick={onRetry}>
          <Ico as={ArrowsClockwiseIcon} />
          Yeniden dene
        </button>
      ) : null}
    </div>
  )
}

export function SuccessNotice({ children }: { children: ReactNode }) {
  return (
    <p className="notice notice-ok" role="status">
      {children}
    </p>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}

export interface LoadMoreProps {
  hasMore: boolean
  loading: boolean
  error?: unknown
  onClick: () => void
}

/** "Daha fazla yükle" düğmesi + sayfa hatası; liste bitince hiçbir şey çizmez. */
export function LoadMore({ hasMore, loading, error, onClick }: LoadMoreProps) {
  if (!hasMore && !error) return null
  return (
    <div className="load-more">
      {error ? <ErrorNotice error={error} /> : null}
      {hasMore ? (
        <button type="button" className="btn" onClick={onClick} disabled={loading} aria-busy={loading}>
          {loading ? 'Yükleniyor…' : 'Daha fazla yükle'}
        </button>
      ) : null}
    </div>
  )
}

export type BadgeTone = 'ok' | 'warn' | 'danger' | 'neutral'

/** Durum rozeti: renk tek başına anlam taşımaz, metin her zaman vardır. */
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="page-header">
      <h1>{title}</h1>
      {children ? <div className="page-actions">{children}</div> : null}
    </div>
  )
}

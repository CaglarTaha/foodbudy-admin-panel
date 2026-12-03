import { ArrowsClockwiseIcon, CheckIcon, ProhibitIcon, TrashIcon, XIcon } from '@phosphor-icons/react'
import { Ico } from '../components/Ico'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import { offsetCursor } from '../api/endpoints'
import { REPORT_STATUSES, type AdminReport, type ReportAction, type ReportDecision, type ReportStatus } from '../api/types'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Badge, Empty, ErrorNotice, LoadMore, Loading, PageHeader, SuccessNotice, type BadgeTone } from '../components/feedback'
import { ReportContentView } from '../components/ReportContentView'
import { useApi } from '../lib/auth'
import { formatDateTime, isUuid, shortId } from '../lib/format'
import { reportActionLabel, reportReasonLabel, reportStatusLabel, targetTypeLabel } from '../lib/labels'
import { MESSAGE_PARAM } from '../lib/contentLinks'
import { useConfirmFlow } from '../lib/useConfirmFlow'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { usePagedList } from '../lib/useLoad'

type Filter = ReportStatus | 'all'

const STATUS_TONE: Record<ReportStatus, BadgeTone> = { open: 'warn', reviewed: 'neutral', actioned: 'ok', dismissed: 'neutral' }

interface Pending {
  report: AdminReport
  decision: ReportDecision
  action: ReportAction
}

/** "İçeriği kaldır" onayında türe göre ne olacağı: Keşfet yorumu silinmez, kullanıcılardan gizlenir (metni inceleme için kalır). */
function removeNote(targetType: string): string {
  if (targetType === 'explore_comment') return 'Şikayet edilen Keşfet yorumu kaldırılır (hiçbir kullanıcıya görünmez; metni şikayet incelemesi için saklanır)'
  return `Şikayet edilen ${targetTypeLabel(targetType).toLowerCase()} kaldırılır (metin "[removed]" olur, görsel dosyası silinir)`
}

export function ReportsPage() {
  useDocumentTitle('Şikayetler')
  const api = useApi()
  const [filter, setFilter] = useState<Filter>('open')
  const [message, setMessage] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<unknown>(null)

  const list = usePagedList((cursor, signal) => api.listReports({ status: filter === 'all' ? undefined : filter, cursor, signal }), [api, filter])

  const apply = async (report: AdminReport, decision: ReportDecision, action?: ReportAction) => {
    const updated = await api.patchReport(report.id, action ? { status: decision, action } : { status: decision })
    list.update((items) => items.map((item) => (item.id === updated.id ? updated : item)))
    setMessage(`Şikayet güncellendi: ${reportStatusLabel(updated.status)}.`)
  }

  const flow = useConfirmFlow<Pending>((p) => apply(p.report, p.decision, p.action))

  /** Tehlikesiz kararlar (incelendi / reddet) onay penceresiz uygulanır. */
  const quick = async (report: AdminReport, decision: ReportDecision) => {
    setBusyId(report.id)
    setMessage(null)
    setActionError(null)
    try {
      await apply(report, decision)
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) setActionError(e)
    } finally {
      setBusyId(null)
    }
  }

  // Süzgeçte kalmayan (kararı değişen) şikayetler listeden çıkmaz, yerinde güncellenir; ama sunucudaki ofset kayar:
  // bir sonraki sayfa için ofset, hâlâ süzgece uyan yüklenmiş şikayet sayısından hesaplanır.
  const left = filter === 'all' ? 0 : list.items.filter((r) => r.status !== filter).length
  const loadMore = () => list.loadMore(left > 0 ? offsetCursor(list.items.length - left) : undefined)

  const pending = flow.pending
  return (
    <>
      <PageHeader title="Şikayetler">
        <label htmlFor="report-filter" className="inline-label">
          Durum
        </label>
        <select
          id="report-filter"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value as Filter)
            setMessage(null)
            setActionError(null)
          }}
        >
          <option value="all">Tümü</option>
          {REPORT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {reportStatusLabel(s)}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-small" onClick={list.reload} disabled={list.loading}>
          <Ico as={ArrowsClockwiseIcon} />
          Yenile
        </button>
      </PageHeader>

      {message ? <SuccessNotice>{message}</SuccessNotice> : null}
      {actionError ? <ErrorNotice error={actionError} title="İşlem yapılamadı" /> : null}
      {list.error ? <ErrorNotice error={list.error} onRetry={list.reload} title="Şikayetler yüklenemedi" /> : null}
      {list.loading ? <Loading /> : null}
      {!list.loading && !list.error && list.items.length === 0 ? <Empty>Bu süzgeçte şikayet yok.</Empty> : null}

      <ul className="stack" aria-label="Şikayet listesi">
        {list.items.map((report) => {
          const decidable = report.status === 'open' || report.status === 'reviewed'
          const busy = busyId === report.id
          const contentAlive = !!report.content && !report.content.removed
          return (
            <li key={report.id}>
              <article className="card report" aria-label={`${reportReasonLabel(report.reason)} şikayeti`}>
                <header className="report-head">
                  <h2>
                    {reportReasonLabel(report.reason)} <span className="muted">· {targetTypeLabel(report.targetType)}</span>
                  </h2>
                  <Badge tone={STATUS_TONE[report.status]}>{reportStatusLabel(report.status)}</Badge>
                </header>
                <dl className="kv">
                  <div>
                    <dt>Şikayet eden</dt>
                    <dd>
                      <Link to={`/kullanicilar/${report.reporter.userId}`}>{report.reporter.displayName ?? shortId(report.reporter.userId)}</Link>
                    </dd>
                  </div>
                  <div>
                    <dt>Hedef kullanıcı</dt>
                    <dd>
                      {report.target ? (
                        <>
                          <Link to={`/kullanicilar/${report.target.userId}`}>{report.target.displayName ?? shortId(report.target.userId)}</Link>
                          {report.target.suspended ? <Badge tone="danger">Askıda</Badge> : null}
                        </>
                      ) : (
                        <span className="muted">Hesap silinmiş</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Açılış</dt>
                    <dd>{formatDateTime(report.createdAt)}</dd>
                  </div>
                  {report.reviewedAt ? (
                    <div>
                      <dt>İnceleme</dt>
                      <dd>{formatDateTime(report.reviewedAt)}</dd>
                    </div>
                  ) : null}
                  {report.action && report.action !== 'none' ? (
                    <div>
                      <dt>Alınan işlem</dt>
                      <dd>{reportActionLabel(report.action)}</dd>
                    </div>
                  ) : null}
                </dl>
                <ReportContentView report={report} />
                {decidable ? (
                  <div className="actions" role="group" aria-label="Karar">
                    {report.status === 'open' ? (
                      <button type="button" className="btn btn-small" disabled={busy} onClick={() => void quick(report, 'reviewed')}>
                        <Ico as={CheckIcon} />
                        İncelendi
                      </button>
                    ) : null}
                    <button type="button" className="btn btn-small" disabled={busy} onClick={() => void quick(report, 'dismissed')}>
                      <Ico as={XIcon} />
                      Reddet
                    </button>
                    {contentAlive ? (
                      <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={() => flow.ask({ report, decision: 'actioned', action: 'remove_content' })}>
                        <Ico as={TrashIcon} />
                        İçeriği kaldır
                      </button>
                    ) : null}
                    {contentAlive && report.content?.type === 'message' && isUuid(report.content.id) ? (
                      <Link className="btn btn-small btn-danger" to={`/icerik?${MESSAGE_PARAM}=${encodeURIComponent(report.content.id)}`}>
                        <Ico as={TrashIcon} />
                        Bu mesajı kaldır
                      </Link>
                    ) : null}
                    {report.target && !report.target.suspended ? (
                      <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={() => flow.ask({ report, decision: 'actioned', action: 'suspend_user' })}>
                        <Ico as={ProhibitIcon} />
                        Kullanıcıyı askıya al
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </article>
            </li>
          )
        })}
      </ul>

      <LoadMore hasMore={list.hasMore} loading={list.loadingMore} error={list.moreError} onClick={loadMore} />

      <ConfirmDialog
        open={pending !== null}
        title={pending?.action === 'remove_content' ? 'İçerik kaldırılsın mı?' : 'Kullanıcı askıya alınsın mı?'}
        confirmLabel={pending?.action === 'remove_content' ? 'İçeriği kaldır' : 'Askıya al'}
        undoNote={pending?.action === 'suspend_user' ? 'Geri alınabilir: kullanıcı sayfasından "Askıyı kaldır" ile hesap yeniden açılır (kapatılan oturumlar geri gelmez).' : undefined}
        busy={flow.busy}
        error={flow.error}
        onConfirm={() => void flow.confirm()}
        onCancel={flow.cancel}
      >
        {pending?.action === 'remove_content' ? (
          <p>{removeNote(pending.report.targetType)} ve şikayet &quot;İşlem yapıldı&quot; olarak kapatılır.</p>
        ) : (
          <p>
            {pending?.report.target?.displayName ?? 'Hedef kullanıcı'} askıya alınır, tüm oturumları kapatılır ve şikayet &quot;İşlem yapıldı&quot; olarak kapatılır. Kullanıcı giriş yapamaz.
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}

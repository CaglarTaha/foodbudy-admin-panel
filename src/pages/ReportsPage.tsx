import { ArrowsClockwiseIcon, CheckIcon, ProhibitIcon, TrashIcon, XIcon } from '@phosphor-icons/react'
import { Ico } from '../components/Ico'
import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { offsetCursor, offsetOfCursor } from '../api/endpoints'
import { REPORT_STATUSES, type AdminReport, type ReportAction, type ReportDecision, type ReportStatus } from '../api/types'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Badge, Empty, ErrorNotice, LoadMore, Loading, PageHeader, SuccessNotice, type BadgeTone } from '../components/feedback'
import { ReportContentView } from '../components/ReportContentView'
import { useAuth } from '../lib/auth'
import { formatDateTime, isUuid, shortId } from '../lib/format'
import { reportActionLabel, reportReasonLabel, reportStatusLabel, targetTypeLabel } from '../lib/labels'
import { MESSAGE_PARAM } from '../lib/contentLinks'
import { removeNote, threadNote } from '../lib/replyContext'
import { useConfirmFlow } from '../lib/useConfirmFlow'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { usePagedList } from '../lib/useLoad'

type Filter = ReportStatus | 'all'

/** Kullanıcıya göre süzgecin adres parametresi (API sorgu alanıyla aynı ad). */
export const TARGET_USER_PARAM = 'targetUserId'

/** Bir kullanıcı HAKKINDAKİ tüm şikayetler (tüm durumlar): kullanıcı ayrıntısındaki "Tüm şikayetleri gör" bağlantısı. */
export function reportsAboutUserPath(userId: string): string {
  return `/sikayetler?${new URLSearchParams({ [TARGET_USER_PARAM]: userId }).toString()}`
}

const STATUS_TONE: Record<ReportStatus, BadgeTone> = { open: 'warn', reviewed: 'neutral', actioned: 'ok', dismissed: 'neutral' }

interface Pending {
  report: AdminReport
  decision: ReportDecision
  action: ReportAction
}

export function ReportsPage() {
  useDocumentTitle('Şikayetler')
  const { api, refreshCounts } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  // Kullanıcıya göre süzgeç adresten okunur; geçerli bir UUID değilse uygulanmaz (istek gitmez) ve bunu söyleriz.
  const rawTarget = searchParams.get(TARGET_USER_PARAM)?.trim() ?? ''
  const targetUserId = isUuid(rawTarget) ? rawTarget.toLowerCase() : undefined
  const badTarget = rawTarget !== '' && !targetUserId

  // Kullanıcı ayrıntısından gelindiğinde TÜM durumlar gösterilir; aksi halde açık kuyruk.
  const [filter, setFilter] = useState<Filter>(() => (targetUserId ? 'all' : 'open'))
  // "Tümü"yü kullanıcı süzgeci seçtiyse, süzgeç kalkınca dönülecek durum (varsayılan: açık kuyruk). Yönetici durum seçicisine
  // dokunursa unutulur: onun seçimi korunur.
  const [restoreFilter, setRestoreFilter] = useState<Filter | null>(() => (targetUserId ? 'open' : null))
  const [message, setMessage] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  // Eski sunucu kullanıcı süzgecini tanımadı; süzgeç istemcide sayfa sayfa uygulanıyor (sayfalar seyrek ya da boş olabilir).
  const [clientFiltered, setClientFiltered] = useState(false)
  const filterRef = useRef<HTMLSelectElement>(null)

  // Sayfa açıkken adres değişirse (geri/ileri, çipin "Kaldır"ı) eski iletiler silinir; yeni bir kullanıcı süzgeci tüm durumlarla
  // başlar, süzgeç kalkınca da (yönetici durumu elle değiştirmediyse) önceki duruma dönülür.
  const [seenTarget, setSeenTarget] = useState(targetUserId)
  if (seenTarget !== targetUserId) {
    setSeenTarget(targetUserId)
    setMessage(null)
    setActionError(null)
    if (targetUserId) {
      if (restoreFilter === null) setRestoreFilter(filter)
      setFilter('all')
    } else if (restoreFilter !== null) {
      setFilter(restoreFilter)
      setRestoreFilter(null)
    }
  }

  // Eski sunucunun `o:` ofset imleci için kayma telafisi verisi: son yüklenen sayfanın imleci ve o imleç İSTENİRKEN süzgeçten
  // çıkmış şikayet sayısı. Gerçek imleçte kullanılmaz.
  const pageRef = useRef<{ cursor: string | null; leftAtCursor: number }>({ cursor: null, leftAtCursor: 0 })
  const issueLeftRef = useRef(0)

  // Süzgeç (durum ya da kullanıcı) değişince liste baştan yüklenir (`usePagedList` bağımlılıkları).
  const list = usePagedList(
    async (cursor, signal) => {
      const leftAtIssue = cursor === undefined ? 0 : issueLeftRef.current
      const page = await api.listReports({ status: filter === 'all' ? undefined : filter, targetUserId, cursor, signal })
      if (!signal.aborted) {
        pageRef.current = { cursor: page.nextCursor, leftAtCursor: leftAtIssue }
        if (cursor === undefined || page.clientFiltered) setClientFiltered(page.clientFiltered === true)
      }
      return page
    },
    [api, filter, targetUserId],
  )

  const clearTarget = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete(TARGET_USER_PARAM)
      return next
    })
    // Çip kaybolunca odak belgenin başına düşmesin: süzgeç denetimine geçer.
    filterRef.current?.focus()
  }

  const apply = async (report: AdminReport, decision: ReportDecision, action?: ReportAction) => {
    const updated = await api.patchReport(report.id, action ? { status: decision, action } : { status: decision })
    list.update((items) => items.map((item) => (item.id === updated.id ? updated : item)))
    setMessage(`Şikayet güncellendi: ${reportStatusLabel(updated.status)}.`)
    refreshCounts()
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

  // Süzgeçte kalmayan (kararı değişen) şikayetler listeden çıkmaz, yerinde güncellenir.
  // - Gerçek imleçte (yeni sunucu) telafi YOK: sonraki sayfa `(createdAt, id) > imleç` ile gelir, sıra kaymaz; imleç olduğu gibi gider.
  // - Eski sunucunun `o:` ofsetinde sunucudaki sıra kayar: imleç istendikten sonra süzgeçten çıkan şikayet sayısı kadar geri alınır.
  //   (Bir şikayet süzgece geri dönemez: açık → incelendi/reddedildi/işlem; incelendi → reddedildi/işlem. Sayı yalnız artar.)
  const loadMore = () => {
    const { cursor, leftAtCursor } = pageRef.current
    const left = filter === 'all' ? 0 : list.items.filter((r) => r.status !== filter).length
    const offset = offsetOfCursor(cursor)
    const shift = left - leftAtCursor
    issueLeftRef.current = left
    list.loadMore(offset !== undefined && shift > 0 ? offsetCursor(Math.max(0, offset - shift)) : undefined)
  }

  const targetName = targetUserId ? list.items.find((r) => r.target?.userId.toLowerCase() === targetUserId)?.target?.displayName : null
  // Devamı varken boş liste yalnız eski sunucuda istemci süzgeciyle olur: "şikayet yok" denmez, devamına bakmak önerilir.
  const emptyText = list.hasMore
    ? 'Şu ana kadar yüklenen sayfalarda bu kullanıcı hakkında şikayet yok; devamına "Daha fazla yükle" ile bakabilirsin.'
    : targetUserId
      ? 'Bu kullanıcı hakkında bu süzgeçte şikayet yok.'
      : 'Bu süzgeçte şikayet yok.'
  const pending = flow.pending
  // (2026-12-06, YAN) Kaldırmanın yorum dizisine etkisi (yanıt mı, yanıtı olabilecek üst düzey yorum mu); eski sunucuda yok.
  const pendingThreadNote = pending?.action === 'remove_content' ? threadNote(pending.report) : null
  return (
    <>
      <PageHeader title="Şikayetler">
        {targetUserId ? (
          <>
            <span className="chip">
              Kullanıcıya göre süzülü: <Link to={`/kullanicilar/${targetUserId}`}>{targetName ?? shortId(targetUserId)}</Link>
            </span>
            <button type="button" className="btn btn-small" onClick={clearTarget} aria-label="Kullanıcı süzgecini kaldır">
              <Ico as={XIcon} />
              Kaldır
            </button>
          </>
        ) : null}
        <label htmlFor="report-filter" className="inline-label">
          Durum
        </label>
        <select
          id="report-filter"
          ref={filterRef}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value as Filter)
            setRestoreFilter(null)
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

      {badTarget ? (
        <div className="notice notice-warn" role="status">
          <span>Adresteki kullanıcı kimliği geçersiz; kullanıcı süzgeci uygulanmadı.</span>
          <button type="button" className="btn btn-small" onClick={clearTarget}>
            <Ico as={XIcon} />
            Adresten kaldır
          </button>
        </div>
      ) : null}
      {targetUserId && clientFiltered ? (
        <p className="notice notice-warn" role="status">
          Sunucu kullanıcıya göre süzmeyi henüz desteklemiyor: şikayetler sayfa sayfa getirilip burada süzülüyor. Bir sayfada eşleşme çıkmasa da
          devamında olabilir.
        </p>
      ) : null}
      {message ? <SuccessNotice>{message}</SuccessNotice> : null}
      {actionError ? <ErrorNotice error={actionError} title="İşlem yapılamadı" /> : null}
      {list.error ? <ErrorNotice error={list.error} onRetry={list.reload} title="Şikayetler yüklenemedi" /> : null}
      {list.loading ? <Loading /> : null}
      {!list.loading && !list.error && list.items.length === 0 ? <Empty>{emptyText}</Empty> : null}

      <ul className="stack" aria-label="Şikayet listesi">
        {list.items.map((report) => {
          const decidable = report.status === 'open' || report.status === 'reviewed'
          const busy = busyId === report.id
          // Yapay zekâ sonucu bildiriminde kaldırılacak içerik yoktur (sunucu `remove_content`i reddeder).
          const contentAlive = !!report.content && !report.content.removed && report.content.type !== 'ai_result'
          const messageId = report.content?.type === 'message' ? report.content.id : undefined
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
                    {contentAlive && messageId && isUuid(messageId) ? (
                      <Link className="btn btn-small btn-danger" to={`/icerik?${MESSAGE_PARAM}=${encodeURIComponent(messageId)}`}>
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
          <>
            <p>{removeNote(pending.report, targetTypeLabel(pending.report.targetType))} ve şikayet &quot;İşlem yapıldı&quot; olarak kapatılır.</p>
            {pendingThreadNote ? <p className="small">{pendingThreadNote}</p> : null}
          </>
        ) : (
          <p>
            {pending?.report.target?.displayName ?? 'Hedef kullanıcı'} askıya alınır, tüm oturumları kapatılır ve şikayet &quot;İşlem yapıldı&quot; olarak kapatılır. Kullanıcı giriş yapamaz.
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}

import { ArrowsClockwiseIcon, TrashIcon } from '@phosphor-icons/react'
import { Ico } from '../components/Ico'
import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { AdminExplorePost, ExplorePostStatus } from '../api/types'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Badge, Empty, ErrorNotice, LoadMore, Loading, PageHeader, SuccessNotice } from '../components/feedback'
import { SafeImage } from '../components/SafeImage'
import { useApi } from '../lib/auth'
import { formatDateTime, isUuid } from '../lib/format'
import { MESSAGE_PARAM } from '../lib/contentLinks'
import { postStatusLabel } from '../lib/labels'
import { useConfirmFlow } from '../lib/useConfirmFlow'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { usePagedList } from '../lib/useLoad'

type Tab = 'explore' | 'message'
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'explore', label: 'Keşfet gönderileri' },
  { id: 'message', label: 'Mesaj kaldır' },
]

export function ContentPage() {
  useDocumentTitle('İçerik')
  const [searchParams, setSearchParams] = useSearchParams()
  // Şikayet kartındaki "Bu mesajı kaldır" bağlantısı kimliği taşır: yalnızca BİR kez (açılışta) okunur, geçerli bir UUID değilse yok
  // sayılır ve adres çubuğundan hemen silinir (yenilemede onay penceresi yeniden açılmasın).
  const [incoming, setIncoming] = useState<string | null>(() => {
    const raw = searchParams.get(MESSAGE_PARAM)?.trim() ?? ''
    return isUuid(raw) ? raw.toLowerCase() : null
  })
  const [tab, setTab] = useState<Tab>(incoming ? 'message' : 'explore')
  useEffect(() => {
    if (searchParams.has(MESSAGE_PARAM)) setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

  // Ok tuşlarıyla sekme gezintisi (WAI-ARIA tabs deseni).
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    const next = TABS[(TABS.findIndex((t) => t.id === tab) + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]!
    setTab(next.id)
    document.getElementById(`tab-${next.id}`)?.focus()
  }

  return (
    <>
      <PageHeader title="İçerik" />
      <div role="tablist" aria-label="İçerik türü" className="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            className={tab === t.id ? 'tab tab-active' : 'tab'}
            onClick={() => setTab(t.id)}
            onKeyDown={onTabKey}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'explore' ? <ExploreTab /> : <MessageTab initialId={incoming} onInitialConsumed={() => setIncoming(null)} />}
      </div>
    </>
  )
}

function ExploreTab() {
  const api = useApi()
  const [status, setStatus] = useState<ExplorePostStatus>('published')
  const [message, setMessage] = useState<string | null>(null)
  const list = usePagedList((cursor, signal) => api.listExplorePosts({ status, cursor, signal }), [api, status])

  const flow = useConfirmFlow<AdminExplorePost>(async (post) => {
    await api.removeExplorePost(post.id)
    list.update((items) => items.filter((item) => item.id !== post.id))
    setMessage('Gönderi kaldırıldı.')
  })

  return (
    <>
      <div className="filters inline">
        <label htmlFor="explore-status">Durum</label>
        <select
          id="explore-status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as ExplorePostStatus)
            setMessage(null)
          }}
        >
          <option value="published">{postStatusLabel('published')}</option>
          <option value="removed">{postStatusLabel('removed')}</option>
        </select>
        <button type="button" className="btn btn-small" onClick={list.reload} disabled={list.loading}>
          <Ico as={ArrowsClockwiseIcon} />
          Yenile
        </button>
      </div>

      {message ? <SuccessNotice>{message}</SuccessNotice> : null}
      {list.error ? <ErrorNotice error={list.error} onRetry={list.reload} title="Gönderiler yüklenemedi" /> : null}
      {list.loading ? <Loading /> : null}
      {!list.loading && !list.error && list.items.length === 0 ? <Empty>Gönderi yok.</Empty> : null}

      <ul className="stack" aria-label="Keşfet gönderileri">
        {list.items.map((post) => (
          <li key={post.id}>
            <article className="card post" aria-label={`${post.authorDisplayName ?? 'Bilinmeyen'} gönderisi`}>
              {post.photoUrl ? <SafeImage src={post.photoUrl} alt="Gönderi fotoğrafı" linkLabel="Tam boyutu aç" /> : null}
              <div className="post-body">
                <p>
                  <strong>{post.authorDisplayName ?? 'Bilinmeyen kullanıcı'}</strong> <Badge tone={post.status === 'published' ? 'ok' : 'neutral'}>{postStatusLabel(post.status)}</Badge>
                </p>
                {post.caption ? <p className="content-text">{post.caption}</p> : <p className="muted small">Açıklama yok.</p>}
                <p className="muted small">{formatDateTime(post.createdAt)}</p>
                {post.status === 'published' ? (
                  <div className="actions">
                    <button type="button" className="btn btn-small btn-danger" onClick={() => flow.ask(post)}>
                      <Ico as={TrashIcon} />
                      Kaldır
                    </button>
                  </div>
                ) : null}
              </div>
            </article>
          </li>
        ))}
      </ul>

      <LoadMore hasMore={list.hasMore} loading={list.loadingMore} error={list.moreError} onClick={() => list.loadMore()} />

      <ConfirmDialog
        open={flow.pending !== null}
        title="Gönderi kaldırılsın mı?"
        confirmLabel="Gönderiyi kaldır"
        busy={flow.busy}
        error={flow.error}
        onConfirm={() => void flow.confirm()}
        onCancel={flow.cancel}
      >
        <p>
          {flow.pending?.authorDisplayName ?? 'Kullanıcı'} adlı kullanıcının gönderisi Keşfet&apos;ten kaldırılır; fotoğraf artık kimseye gösterilmez.
        </p>
      </ConfirmDialog>
    </>
  )
}

function MessageTab({ initialId, onInitialConsumed }: { initialId: string | null; onInitialConsumed: () => void }) {
  const api = useApi()
  const [draft, setDraft] = useState(initialId ?? '')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const flow = useConfirmFlow<string>(async (messageId) => {
    await api.removeMessage(messageId)
    setMessage('Mesaj kaldırıldı.')
    setDraft('')
  })

  // Şikayetten gelindiyse kimlik alana doldurulur ve doğrudan onay penceresi açılır (karar yine kullanıcıda: odak "Vazgeç"te).
  useEffect(() => {
    if (!initialId) return
    flow.ask(initialId)
    onInitialConsumed()
    // yalnızca açılışta bir kez çalışır (sekme değişip dönünce `initialId` artık null)
  }, [])

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    setMessage(null)
    const value = draft.trim().toLowerCase()
    if (!isUuid(value)) {
      setFieldError('Geçerli bir mesaj kimliği gir (örn. 3f2b8c1e-…, 36 karakter).')
      return
    }
    setFieldError(null)
    flow.ask(value)
  }

  return (
    <>
      <form className="card form" onSubmit={onSubmit} noValidate>
        <h2>Mesajı kimliğiyle kaldır</h2>
        <p className="muted small">
          Tam mesaj kimliği, Şikayetler sayfasında mesaj şikayetinin içerik kutusunda (&quot;Mesaj kimliği&quot;, Kopyala düğmesiyle) gösterilir; aynı kartın &quot;Bu mesajı kaldır&quot;
          bağlantısı bu sayfayı kimlik dolu ve onay penceresi açık getirir. Bu bölüm yalnızca mesajı kaldırır; şikayet durumunu DEĞİŞTİRMEZ. Şikayeti de kapatmak için şikayet
          kartındaki &quot;İçeriği kaldır&quot; kararını kullan.
        </p>
        <div className="field">
          <label htmlFor="message-id">Mesaj kimliği</label>
          <input
            id="message-id"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? 'message-id-error' : undefined}
            className="mono"
          />
          {fieldError ? (
            <p id="message-id-error" className="field-error" role="alert">
              {fieldError}
            </p>
          ) : null}
        </div>
        <button type="submit" className="btn btn-danger" disabled={!draft.trim()}>
          <Ico as={TrashIcon} />
          Mesajı kaldır…
        </button>
      </form>
      {message ? <SuccessNotice>{message}</SuccessNotice> : null}

      <ConfirmDialog
        open={flow.pending !== null}
        title="Mesaj kaldırılsın mı?"
        confirmLabel="Mesajı kaldır"
        busy={flow.busy}
        error={flow.error}
        onConfirm={() => void flow.confirm()}
        onCancel={flow.cancel}
      >
        <p>
          <code>{flow.pending ?? ''}</code> kimlikli mesaj kaldırılır: metin &quot;[removed]&quot; ile değiştirilir; görsel mesajsa dosya silinir. Sohbette mesaj yerinde &quot;kaldırıldı&quot;
          olarak kalır.
        </p>
      </ConfirmDialog>
    </>
  )
}

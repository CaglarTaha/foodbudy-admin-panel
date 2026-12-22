import { ChatCircleTextIcon, TrashIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Ico } from '../components/Ico'
import { Empty, ErrorNotice, LoadMore, Loading, PageHeader, SuccessNotice } from '../components/feedback'
import { useApi } from '../lib/auth'
import { formatDateTime, isUuid } from '../lib/format'
import { useConfirmFlow } from '../lib/useConfirmFlow'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { usePagedList } from '../lib/useLoad'
import type { AdminExploreComment } from '../api/types'

type Status = 'published' | 'removed'

/**
 * (2026-12-15) Yorum moderasyonu. Keşfet yorumları herkese açıktır: metniyle listelenir, kaldırılabilir. Buddy öğün yorumları iki kişi arasındadır:
 * metinleri panelde GEZİLEMEZ (gizlilik); yalnızca şikayetten gelen yorum kimliğiyle kaldırılır.
 */
export function CommentsPage() {
  useDocumentTitle('Yorumlar')
  const api = useApi()
  const [status, setStatus] = useState<Status>('published')
  const list = usePagedList((cursor, signal) => api.listExploreComments({ status, cursor, signal }), [api, status])
  const remove = useConfirmFlow<AdminExploreComment>(async (c) => {
    await api.removeExploreComment(c.id)
    list.update((items) => (status === 'published' ? items.filter((i) => i.id !== c.id) : items))
  })

  const [mealId, setMealId] = useState('')
  const [mealDone, setMealDone] = useState(false)
  const removeMeal = useConfirmFlow<string>(async (id) => {
    await api.removeMealComment(id)
    setMealId('')
    setMealDone(true)
  })
  const submitMeal = (event: FormEvent) => {
    event.preventDefault()
    setMealDone(false)
    if (isUuid(mealId.trim())) removeMeal.ask(mealId.trim().toLowerCase())
  }

  return (
    <>
      <PageHeader title="Yorumlar" />
      <div className="tabs" role="tablist" aria-label="Yorum durumu">
        {(['published', 'removed'] as const).map((s) => (
          <button key={s} type="button" role="tab" aria-selected={status === s} className={status === s ? 'tab tab-active' : 'tab'} onClick={() => setStatus(s)}>
            {s === 'published' ? 'Yayında' : 'Kaldırılanlar'}
          </button>
        ))}
      </div>
      {list.error ? <ErrorNotice error={list.error} onRetry={list.reload} title="Yorumlar yüklenemedi" /> : null}
      {list.loading ? <Loading /> : null}
      {!list.loading && !list.error && !list.items.length ? <Empty>Bu durumda yorum yok.</Empty> : null}
      {list.items.length ? (
        <ul className="plain-list stack">
          {list.items.map((c) => (
            <li key={c.id} className="card">
              <div className="report-head">
                <span>
                  <Ico as={ChatCircleTextIcon} />{' '}
                  {c.authorId ? <Link to={`/kullanicilar/${c.authorId}`}>{c.authorDisplayName ?? 'Adsız'}</Link> : <span className="muted">Silinmiş hesap</span>}
                  {c.parentId ? <span className="badge badge-neutral">yanıt</span> : null}
                </span>
                <span className="muted small">{formatDateTime(c.createdAt)}</span>
              </div>
              <p className="content-text">{c.body}</p>
              {c.status === 'removed' ? <span className="badge badge-danger">Kaldırıldı{c.removedReason ? ` · ${c.removedReason}` : ''}</span> : null}
              {c.status === 'published' ? (
                <div className="actions">
                  <button type="button" className="btn btn-small btn-danger" onClick={() => remove.ask(c)}>
                    <Ico as={TrashIcon} />
                    Kaldır
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <LoadMore hasMore={list.hasMore} loading={list.loadingMore} error={list.moreError} onClick={() => list.loadMore()} />

      <form className="card section-gap" onSubmit={submitMeal} noValidate aria-labelledby="meal-comment-title">
        <h2 id="meal-comment-title">Buddy öğün yorumunu kimliğiyle kaldır</h2>
        <p className="muted small">Öğün yorumları iki kişi arasındadır ve panelde listelenmez. Şikayet kaydındaki yorum kimliğini gir.</p>
        {mealDone ? <SuccessNotice>Yorum kaldırıldı.</SuccessNotice> : null}
        <div className="filters">
          <div className="field">
            <label htmlFor="meal-comment-id">Yorum kimliği</label>
            <input id="meal-comment-id" className="mono" value={mealId} onChange={(e) => setMealId(e.target.value)} aria-invalid={mealId && !isUuid(mealId.trim()) ? true : undefined} />
          </div>
          <button type="submit" className="btn btn-danger" disabled={!isUuid(mealId.trim())}>
            Kaldır…
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={remove.pending !== null}
        title="Yorum kaldırılsın mı?"
        confirmLabel="Kaldır"
        undoNote="Kaldırılan yorum kimseye görünmez; kayıt kanıt olarak saklanır."
        busy={remove.busy}
        error={remove.error}
        onConfirm={remove.confirm}
        onCancel={remove.cancel}
      >
        {remove.pending ? <span className="content-text">“{remove.pending.body}”</span> : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={removeMeal.pending !== null}
        title="Öğün yorumu kaldırılsın mı?"
        confirmLabel="Kaldır"
        busy={removeMeal.busy}
        error={removeMeal.error}
        onConfirm={removeMeal.confirm}
        onCancel={removeMeal.cancel}
      >
        <span className="mono">{removeMeal.pending}</span> kimlikli yorum iki taraf için de kaldırılır.
      </ConfirmDialog>
    </>
  )
}

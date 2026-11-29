import { ArrowsClockwiseIcon } from '@phosphor-icons/react'
import { Ico } from '../components/Ico'
import { Empty, ErrorNotice, LoadMore, Loading, PageHeader } from '../components/feedback'
import { useApi } from '../lib/auth'
import { formatDateTime, shortId } from '../lib/format'
import { targetTypeLabel } from '../lib/labels'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { usePagedList } from '../lib/useLoad'

export function AuditPage() {
  useDocumentTitle('Denetim izi')
  const api = useApi()
  const list = usePagedList((cursor, signal) => api.listAudit({ cursor, signal }), [api])

  return (
    <>
      <PageHeader title="Denetim izi">
        <button type="button" className="btn btn-small" onClick={list.reload} disabled={list.loading}>
          <Ico as={ArrowsClockwiseIcon} />
          Yenile
        </button>
      </PageHeader>
      <p className="muted small">Yönetici anahtarlarıyla yapılan işlemlerin kaydı (yalnızca meta: içerik, e-posta ve anahtar değeri tutulmaz).</p>

      {list.error ? <ErrorNotice error={list.error} onRetry={list.reload} title="Denetim izi yüklenemedi" /> : null}
      {list.loading ? <Loading /> : null}
      {!list.loading && !list.error && list.items.length === 0 ? <Empty>Kayıt yok.</Empty> : null}

      {list.items.length > 0 ? (
        <table className="table responsive">
          <caption className="sr-only">Denetim kayıtları</caption>
          <thead>
            <tr>
              <th scope="col">Zaman</th>
              <th scope="col">Anahtar</th>
              <th scope="col">Eylem</th>
              <th scope="col">Hedef</th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((entry) => (
              <tr key={entry.id}>
                <td data-label="Zaman">{formatDateTime(entry.at)}</td>
                <td data-label="Anahtar">
                  <code>{entry.keyName}</code>
                </td>
                <td data-label="Eylem">
                  <code>{entry.action}</code>
                </td>
                <td data-label="Hedef">
                  {entry.targetType || entry.targetId ? (
                    <>
                      {targetTypeLabel(entry.targetType)} <code title={entry.targetId ?? undefined}>{shortId(entry.targetId)}</code>
                    </>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <LoadMore hasMore={list.hasMore} loading={list.loadingMore} error={list.moreError} onClick={() => list.loadMore()} />
    </>
  )
}

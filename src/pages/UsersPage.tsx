import { MagnifyingGlassIcon } from '@phosphor-icons/react'
import { Ico } from '../components/Ico'
import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { UserStatus } from '../api/types'
import { Badge, Empty, ErrorNotice, LoadMore, Loading, PageHeader, SuccessNotice } from '../components/feedback'
import { useAuth } from '../lib/auth'
import { formatDate, formatNumber, shortId } from '../lib/format'
import { userStatusLabel } from '../lib/labels'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { usePagedList } from '../lib/useLoad'

type StatusFilter = UserStatus | ''

export function UsersPage() {
  useDocumentTitle('Kullanıcılar')
  const { api, role } = useAuth()
  const location = useLocation()
  // KVKK silmesinden dönüşte bir kez gösterilen bilgi (yalnızca uygulamanın kendi yönlendirmesi; metin kullanıcıdan gelmez).
  const notice = (location.state as { notice?: unknown } | null)?.notice
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('')

  const list = usePagedList((cursor, signal) => api.listUsers({ query, status: status || undefined, cursor, signal }), [api, query, status])

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    setQuery(draft.trim())
  }

  return (
    <>
      <PageHeader title="Kullanıcılar" />
      {typeof notice === 'string' ? <SuccessNotice>{notice}</SuccessNotice> : null}
      <form className="card filters" onSubmit={onSubmit} role="search" aria-label="Kullanıcı ara">
        <div className="field">
          <label htmlFor="user-query">Ara</label>
          <input
            id="user-query"
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={role === 'owner' ? 'Görünen ad, kullanıcı kimliği, tam e-posta ya da telefon' : 'Görünen ad (başlangıcı) ya da kullanıcı kimliği'}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="user-query-help"
          />
        </div>
        <div className="field">
          <label htmlFor="user-status">Durum</label>
          <select id="user-status" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
            <option value="">Tümü</option>
            <option value="active">{userStatusLabel('active')}</option>
            <option value="suspended">{userStatusLabel('suspended')}</option>
          </select>
        </div>
        <button type="submit" className="btn btn-primary">
          <Ico as={MagnifyingGlassIcon} />
          Ara
        </button>
        <p id="user-query-help" className="filters-help muted small">
          {role === 'owner'
            ? 'Görünen ad öneki, tam kullanıcı kimliği; KVKK başvurusu için TAM e-posta ya da telefon (05xx…). Kısmi e-posta/telefon aranmaz.'
            : 'Görünen ad öneki ya da tam kullanıcı kimliği. E-posta ve telefonla arama yalnızca sahip rolünde.'}
        </p>
      </form>

      {list.error ? <ErrorNotice error={list.error} onRetry={list.reload} title="Kullanıcılar yüklenemedi" /> : null}
      {list.loading ? <Loading /> : null}
      {!list.loading && !list.error && list.items.length === 0 ? <Empty>Sonuç bulunamadı.</Empty> : null}

      {list.items.length > 0 ? (
        <table className="table responsive">
          <caption className="sr-only">Kullanıcı listesi</caption>
          <thead>
            <tr>
              <th scope="col">Kullanıcı</th>
              <th scope="col">E-posta (maskeli)</th>
              <th scope="col">Durum</th>
              <th scope="col">Kayıt</th>
              <th scope="col" className="num">
                Açık şikayet
              </th>
              <th scope="col" className="num">
                Eşleşme
              </th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((user) => (
              <tr key={user.id}>
                <td data-label="Kullanıcı">
                  <Link to={`/kullanicilar/${user.id}`}>{user.displayName ?? shortId(user.id)}</Link>
                </td>
                <td data-label="E-posta (maskeli)">{user.emailMasked}</td>
                <td data-label="Durum">
                  <Badge tone={user.status === 'suspended' ? 'danger' : 'ok'}>{userStatusLabel(user.status)}</Badge>
                </td>
                <td data-label="Kayıt">{formatDate(user.createdAt)}</td>
                <td data-label="Açık şikayet" className="num">
                  {formatNumber(user.openReportCount)}
                </td>
                <td data-label="Eşleşme" className="num">
                  {formatNumber(user.matchCount)}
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

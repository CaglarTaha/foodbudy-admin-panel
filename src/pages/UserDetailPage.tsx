import { ArrowLeftIcon, KeyIcon, ProhibitIcon, TrashIcon, UserCheckIcon } from '@phosphor-icons/react'
import { Ico } from '../components/Ico'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { AdminProfilePhoto, AdminUserDetail } from '../api/types'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Badge, Empty, ErrorNotice, Loading, PageHeader, SuccessNotice } from '../components/feedback'
import { SafeImage } from '../components/SafeImage'
import { UserAccountSections } from '../components/UserAccountSections'
import { UserPremiumSection } from '../components/UserPremiumSection'
import { useApi } from '../lib/auth'
import { formatDateTime, formatNumber, isUuid, shortId } from '../lib/format'
import { consentKindLabel, planLabel, reportReasonLabel, reportStatusLabel, userStatusLabel } from '../lib/labels'
import { useConfirmFlow } from '../lib/useConfirmFlow'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useLoad } from '../lib/useLoad'
import { reportsAboutUserPath } from './ReportsPage'

export function UserDetailPage() {
  const { id = '' } = useParams()
  useDocumentTitle('Kullanıcı')
  if (!isUuid(id)) {
    return (
      <>
        <PageHeader title="Kullanıcı" />
        <p className="notice notice-error" role="alert">
          Geçersiz kullanıcı kimliği.
        </p>
        <p>
          <Link to="/kullanicilar">Kullanıcı listesine dön</Link>
        </p>
      </>
    )
  }
  // `key`: başka kimliğe geçişte (geçmişte ileri/geri) tüm durum (veri, ileti, onay akışları) sıfırlanır; eski kullanıcının
  // adı/özeti/fotoğrafları ekranda kalıp eylemler yeni kimliği hedeflemesin.
  const userId = id.toLowerCase()
  return <UserDetail key={userId} id={userId} />
}

type UserAction = 'suspend' | 'unsuspend' | 'revoke'

function UserDetail({ id }: { id: string }) {
  const api = useApi()
  const user = useLoad((signal) => api.user(id, { signal }), [api, id])
  const photos = useLoad((signal) => api.userPhotos(id, { signal }), [api, id])
  const [message, setMessage] = useState<string | null>(null)

  const actionFlow = useConfirmFlow<UserAction>(async (action) => {
    if (action === 'suspend') await api.suspendUser(id)
    else if (action === 'unsuspend') await api.unsuspendUser(id)
    else await api.revokeSessions(id)
    setMessage(action === 'suspend' ? 'Hesap askıya alındı.' : action === 'unsuspend' ? 'Askı kaldırıldı.' : 'Tüm oturumlar iptal edildi.')
    user.reload()
  })

  const photoFlow = useConfirmFlow<AdminProfilePhoto>(async (photo) => {
    await api.removeUserPhoto(id, photo.id)
    setMessage('Fotoğraf kaldırıldı.')
    photos.reload()
    user.reload()
  })

  const detail = user.data
  const action = actionFlow.pending

  return (
    <>
      <PageHeader title={detail?.displayName ?? 'Kullanıcı'}>
        <Link className="btn btn-small" to="/kullanicilar">
          <Ico as={ArrowLeftIcon} />
          Listeye dön
        </Link>
      </PageHeader>

      {message ? <SuccessNotice>{message}</SuccessNotice> : null}
      {user.error ? <ErrorNotice error={user.error} onRetry={user.reload} title="Kullanıcı yüklenemedi" /> : null}
      {!detail && user.loading ? <Loading /> : null}

      {detail ? (
        <div className="stack">
          <Summary detail={detail} onAction={actionFlow.ask} />
          <UserPremiumSection userId={id} displayName={detail.displayName} premium={detail.premium} onChanged={user.reload} />
          <UserAccountSections userId={id} detail={detail} onChanged={user.reload} />
          <section className="card" aria-labelledby="counts-h">
            <h2 id="counts-h">Sayaçlar</h2>
            <dl className="stat-list">
              <Stat label="Eşleşme" value={detail.counts.matches} />
              <Stat label="Gönderdiği mesaj" value={detail.counts.messagesSent} />
              <Stat label="Hakkındaki şikayet" value={detail.counts.reportsAgainst} />
              <Stat label="Açtığı şikayet" value={detail.counts.reportsFiled} />
            </dl>
          </section>

          <section className="card" aria-labelledby="foods-h">
            <h2 id="foods-h">Sevdiği yemekler</h2>
            {detail.favoriteFoods.length === 0 ? (
              <Empty>Seçilmemiş.</Empty>
            ) : (
              <ul className="chips">
                {detail.favoriteFoods.map((food) => (
                  <li key={food} className="chip">
                    {food}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card" aria-labelledby="photos-h">
            <h2 id="photos-h">
              Profil fotoğrafları <span className="muted">({formatNumber(detail.photoCount)})</span>
            </h2>
            {photos.error ? <ErrorNotice error={photos.error} onRetry={photos.reload} title="Fotoğraflar yüklenemedi" /> : null}
            {!photos.data && photos.loading ? <Loading /> : null}
            {photos.data && photos.data.length === 0 ? <Empty>Fotoğraf yok.</Empty> : null}
            {photos.data && photos.data.length > 0 ? (
              <ul className="photo-grid">
                {photos.data.map((photo, index) => (
                  <li key={photo.id} className="photo-item">
                    <SafeImage src={photo.url} alt={`Profil fotoğrafı ${index + 1}`} width={photo.width} height={photo.height} linkLabel="Tam boyutu aç" />
                    <button type="button" className="btn btn-small btn-danger" onClick={() => photoFlow.ask(photo)} aria-label={`Profil fotoğrafı ${index + 1} kaldır`}>
                      <Ico as={TrashIcon} />
                      Kaldır
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className="card" aria-labelledby="consents-h">
            <h2 id="consents-h">Rızalar</h2>
            {detail.consents.length === 0 ? (
              <Empty>Kayıt yok.</Empty>
            ) : (
              <table className="table responsive">
                <caption className="sr-only">Rıza kayıtları</caption>
                <thead>
                  <tr>
                    <th scope="col">Rıza</th>
                    <th scope="col">Verildi</th>
                    <th scope="col">Durum</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.consents.map((consent, index) => (
                    <tr key={`${consent.kind}-${consent.grantedAt}-${index}`}>
                      <td data-label="Rıza">{consentKindLabel(consent.kind)}</td>
                      <td data-label="Verildi">{formatDateTime(consent.grantedAt)}</td>
                      <td data-label="Durum">
                        {consent.revokedAt ? <Badge tone="neutral">{`Geri alındı · ${formatDateTime(consent.revokedAt)}`}</Badge> : <Badge tone="ok">Etkin</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="card" aria-labelledby="reports-h">
            <h2 id="reports-h">Hakkındaki son şikayetler</h2>
            {detail.recentReportsAgainst.length === 0 ? (
              <Empty>Şikayet yok.</Empty>
            ) : (
              <ul className="plain-list">
                {detail.recentReportsAgainst.map((report) => (
                  <li key={report.id}>
                    {reportReasonLabel(report.reason)} · <Badge tone={report.status === 'open' ? 'warn' : 'neutral'}>{reportStatusLabel(report.status)}</Badge> · {formatDateTime(report.createdAt)}
                  </li>
                ))}
              </ul>
            )}
            <p className="small">
              {/* Sunucu yalnız son birkaç şikayeti (bugün 10) gönderir: fazlası varsa tamamı, tüm durumlarla şikayetler sayfasında. */}
              {detail.counts.reportsAgainst > detail.recentReportsAgainst.length ? (
                <>
                  <Link to={reportsAboutUserPath(id)}>Tüm şikayetleri gör ({formatNumber(detail.counts.reportsAgainst)})</Link>
                  {' · '}
                </>
              ) : null}
              <Link to="/sikayetler">Şikayet kuyruğuna git</Link>
            </p>
          </section>
        </div>
      ) : null}

      <ConfirmDialog
        open={action !== null}
        title={action === 'suspend' ? 'Hesap askıya alınsın mı?' : action === 'unsuspend' ? 'Askı kaldırılsın mı?' : 'Tüm oturumlar iptal edilsin mi?'}
        tone={action === 'unsuspend' ? 'primary' : 'danger'}
        confirmLabel={action === 'suspend' ? 'Askıya al' : action === 'unsuspend' ? 'Askıyı kaldır' : 'Oturumları iptal et'}
        undoNote={
          action === 'suspend'
            ? 'Geri alınabilir: "Askıyı kaldır" ile hesap yeniden açılır (kapatılan oturumlar geri gelmez).'
            : action === 'unsuspend'
              ? 'Geri alınabilir: hesabı yeniden askıya alabilirsin.'
              : 'Kullanıcı yeniden giriş yapabilir; ancak iptal edilen oturumlar geri getirilemez.'
        }
        busy={actionFlow.busy}
        error={actionFlow.error}
        onConfirm={() => void actionFlow.confirm()}
        onCancel={actionFlow.cancel}
      >
        {action === 'suspend' ? (
          <p>{detail?.displayName ?? 'Kullanıcı'} askıya alınır: tüm oturumları kapatılır, giriş yapamaz ve uygulamayı kullanamaz.</p>
        ) : action === 'unsuspend' ? (
          <p>{detail?.displayName ?? 'Kullanıcı'} hesabının askısı kaldırılır; kullanıcı yeniden giriş yapabilir.</p>
        ) : (
          <p>{detail?.displayName ?? 'Kullanıcı'} adlı kullanıcının tüm cihazlardaki oturumları kapatılır; yeniden giriş yapması gerekir.</p>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={photoFlow.pending !== null}
        title="Profil fotoğrafı kaldırılsın mı?"
        confirmLabel="Fotoğrafı kaldır"
        busy={photoFlow.busy}
        error={photoFlow.error}
        onConfirm={() => void photoFlow.confirm()}
        onCancel={photoFlow.cancel}
      >
        <p>Fotoğraf kullanıcının profilinden kaldırılır ve dosyası depodan silinir. Kullanıcı yeni bir fotoğraf yükleyebilir.</p>
      </ConfirmDialog>
    </>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat-row">
      <dt>{label}</dt>
      <dd>{formatNumber(value)}</dd>
    </div>
  )
}

function Summary({ detail, onAction }: { detail: AdminUserDetail; onAction: (action: UserAction) => void }) {
  const suspended = detail.status === 'suspended'
  return (
    <section className="card" aria-labelledby="summary-h">
      <h2 id="summary-h">Profil özeti</h2>
      <dl className="kv">
        <div>
          <dt>Kimlik</dt>
          <dd>
            <code title={detail.id}>{shortId(detail.id)}</code>
          </dd>
        </div>
        <div>
          <dt>E-posta (maskeli)</dt>
          <dd>
            {detail.emailMasked} <Badge tone={detail.emailVerified ? 'ok' : 'warn'}>{detail.emailVerified ? 'Doğrulanmış' : 'Doğrulanmamış'}</Badge>
          </dd>
        </div>
        <div>
          <dt>Durum</dt>
          <dd>
            <Badge tone={suspended ? 'danger' : 'ok'}>{userStatusLabel(detail.status)}</Badge>
            {suspended && detail.suspendedAt ? <span className="muted small"> {formatDateTime(detail.suspendedAt)}</span> : null}
          </dd>
        </div>
        <div>
          <dt>Kayıt</dt>
          <dd>{formatDateTime(detail.createdAt)}</dd>
        </div>
        <div>
          <dt>Hedef</dt>
          <dd>{detail.goal ?? '—'}</dd>
        </div>
        <div>
          <dt>Diyet tarzı</dt>
          <dd>{detail.dietStyle ?? '—'}</dd>
        </div>
        <div>
          <dt>Dil</dt>
          <dd>{detail.language ?? '—'}</dd>
        </div>
        <div>
          <dt>Plan</dt>
          <dd>{planLabel(detail.plan)}</dd>
        </div>
        <div>
          <dt>Avatar taraması</dt>
          <dd>{detail.avatarModerated ? 'Tarandı' : 'Taranmadı'}</dd>
        </div>
      </dl>
      <div className="actions" role="group" aria-label="Hesap eylemleri">
        {suspended ? (
          <button type="button" className="btn btn-primary" onClick={() => onAction('unsuspend')}>
            <Ico as={UserCheckIcon} />
            Askıyı kaldır
          </button>
        ) : (
          <button type="button" className="btn btn-danger" onClick={() => onAction('suspend')}>
            <Ico as={ProhibitIcon} />
            Askıya al
          </button>
        )}
        <button type="button" className="btn btn-danger" onClick={() => onAction('revoke')}>
          <Ico as={KeyIcon} />
          Oturumları iptal et
        </button>
      </div>
    </section>
  )
}

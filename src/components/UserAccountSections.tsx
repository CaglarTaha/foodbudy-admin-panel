import { DownloadSimpleIcon, PhoneIcon, TrashIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { AdminUserDetail, KvkkDeleteReason } from '../api/types'
import { useAuth } from '../lib/auth'
import { formatDateTime } from '../lib/format'
import { useConfirmFlow } from '../lib/useConfirmFlow'
import { ConfirmDialog } from './ConfirmDialog'
import { Badge, Empty, ErrorNotice, SuccessNotice } from './feedback'
import { Ico } from './Ico'

const AUTH_LABELS: Record<string, string> = { password: 'E-posta + parola', google: 'Google', apple: 'Apple' }
const PLATFORM_LABELS: Record<string, string> = { ios: 'iOS', android: 'Android' }
const platformLabel = (p: string | null | undefined) => (p ? (PLATFORM_LABELS[p] ?? p) : 'Bilinmiyor')

export const KVKK_REASONS: Record<KvkkDeleteReason, string> = {
  kvkk_request: 'KVKK başvurusu (yazılı talep)',
  email_request: 'E-postayla silme talebi',
  other: 'Diğer (denetim izine not düş)',
}

/** Tarayıcıda JSON dosyası indirir (veri sunucudan zaten alındı; başka yere gönderilmez). */
export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/**
 * (2026-12-15) Kullanıcı ayrıntısının hesap bölümleri: telefon (+ sahip için sıfırlama), giriş yöntemleri, açık oturumlar, bildirim cihazları,
 * satın alma onayları ve KVKK işlemleri (yalnızca sahip). Eski sunucu bu alanları vermezse bölümler gizlenir.
 */
export function UserAccountSections({ userId, detail, onChanged }: { userId: string; detail: AdminUserDetail; onChanged: () => void }) {
  const { api, role } = useAuth()
  const navigate = useNavigate()
  const owner = role === 'owner'
  const [message, setMessage] = useState<string | null>(null)
  const [exportError, setExportError] = useState<unknown>(null)
  const [exporting, setExporting] = useState(false)
  const [confirmId, setConfirmId] = useState('')
  const [reason, setReason] = useState<KvkkDeleteReason>('kvkk_request')

  const phoneReset = useConfirmFlow<true>(async () => {
    await api.resetUserPhone(userId)
    setMessage('Telefon doğrulaması sıfırlandı; kullanıcı bir sonraki açılışta numarasını yeniden doğrular.')
    onChanged()
  })

  const deletion = useConfirmFlow<{ reason: KvkkDeleteReason }>(async (input) => {
    const result = await api.deleteUser(userId, { confirmUserId: confirmId.trim(), reason: input.reason })
    navigate('/kullanicilar', {
      replace: true,
      state: { notice: result.storageFailures ? `Hesap silindi; ${result.storageFailures} dosya temizlik kuyruğuna alındı.` : 'Hesap ve verileri silindi.' },
    })
  })

  const exportData = async () => {
    if (exporting) return
    setExporting(true)
    setExportError(null)
    try {
      const data = await api.exportUser(userId)
      downloadJson(`foodbudy-kvkk-${userId}.json`, data)
      setMessage('Veri dökümü indirildi. Dosyayı yalnızca başvuru sahibine, güvenli bir kanaldan ilet.')
    } catch (e) {
      setExportError(e)
    } finally {
      setExporting(false)
    }
  }

  const phone = detail.phone
  const idMatches = confirmId.trim().toLowerCase() === userId.toLowerCase()

  return (
    <>
      {message ? <SuccessNotice>{message}</SuccessNotice> : null}

      {phone || detail.authMethods ? (
        <section className="card" aria-labelledby="account-h">
          <h2 id="account-h">Hesap ve giriş</h2>
          <dl className="kv">
            {phone ? (
              <div>
                <dt>Telefon</dt>
                <dd>
                  {phone.verified ? (
                    <>
                      <span className="mono">{phone.masked ?? '—'}</span> <Badge tone="ok">Doğrulandı</Badge>
                      {phone.verifiedAt ? <span className="muted small"> {formatDateTime(phone.verifiedAt)}</span> : null}
                    </>
                  ) : (
                    <Badge tone="neutral">Doğrulanmadı</Badge>
                  )}
                </dd>
              </div>
            ) : null}
            {detail.authMethods ? (
              <div>
                <dt>Giriş yöntemleri</dt>
                <dd>{detail.authMethods.length ? detail.authMethods.map((m) => AUTH_LABELS[m] ?? m).join(', ') : '—'}</dd>
              </div>
            ) : null}
          </dl>
          {owner && phone?.verified ? (
            <button type="button" className="btn btn-small" onClick={() => phoneReset.ask(true)}>
              <Ico as={PhoneIcon} />
              Telefonu sıfırla
            </button>
          ) : null}
        </section>
      ) : null}

      {detail.sessions ? (
        <section className="card" aria-labelledby="sessions-h">
          <h2 id="sessions-h">Açık oturumlar ({detail.sessions.length})</h2>
          {detail.sessions.length ? (
            <table className="table responsive">
              <thead>
                <tr>
                  <th scope="col">Platform</th>
                  <th scope="col">Başladı</th>
                  <th scope="col">Son yenileme</th>
                </tr>
              </thead>
              <tbody>
                {detail.sessions.map((s, i) => (
                  <tr key={`${s.startedAt}-${i}`}>
                    <td data-label="Platform">{platformLabel(s.platform)}</td>
                    <td data-label="Başladı">{formatDateTime(s.startedAt)}</td>
                    <td data-label="Son yenileme">{formatDateTime(s.lastRefreshAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>Açık oturum yok.</Empty>
          )}
        </section>
      ) : null}

      {detail.devices ? (
        <section className="card" aria-labelledby="devices-h">
          <h2 id="devices-h">Bildirim cihazları ({detail.devices.length})</h2>
          {detail.devices.length ? (
            <ul className="plain-list">
              {detail.devices.map((d, i) => (
                <li key={`${d.lastSeenAt}-${i}`}>
                  {platformLabel(d.platform)} <span className="muted small">son görülme {formatDateTime(d.lastSeenAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Kayıtlı cihaz yok (bildirim izni verilmemiş olabilir).</Empty>
          )}
        </section>
      ) : null}

      {detail.purchaseAcknowledgements?.length ? (
        <section className="card" aria-labelledby="acks-h">
          <h2 id="acks-h">Satın alma onayları</h2>
          <table className="table responsive">
            <thead>
              <tr>
                <th scope="col">Ürün</th>
                <th scope="col">Metin sürümü</th>
                <th scope="col">Platform / sürüm</th>
                <th scope="col">Tarih</th>
              </tr>
            </thead>
            <tbody>
              {detail.purchaseAcknowledgements.map((a, i) => (
                <tr key={`${a.acceptedAt}-${i}`}>
                  <td data-label="Ürün" className="mono">
                    {a.productId}
                  </td>
                  <td data-label="Metin sürümü">{a.version}</td>
                  <td data-label="Platform / sürüm">{`${platformLabel(a.platform)}${a.appVersion ? ` · ${a.appVersion}` : ''}`}</td>
                  <td data-label="Tarih">{formatDateTime(a.acceptedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {owner ? (
        <section className="card" aria-labelledby="kvkk-h">
          <h2 id="kvkk-h">KVKK işlemleri</h2>
          <p className="muted small">Yalnızca kişinin kendisinden gelen, kimliği doğrulanmış başvurularda kullan. Her işlem denetim izine yazılır.</p>
          {exportError ? <ErrorNotice error={exportError} /> : null}
          <div className="actions">
            <button type="button" className="btn" onClick={() => void exportData()} disabled={exporting} aria-busy={exporting}>
              <Ico as={DownloadSimpleIcon} />
              {exporting ? 'Hazırlanıyor…' : 'Veri dökümünü indir (JSON)'}
            </button>
          </div>
          <h3 className="subhead">Hesabı sil</h3>
          <p className="muted small">
            Uygulamadaki "Hesabımı sil" ile aynı işlem: profil, öğünler, fotoğraflar, mesajlar ve eşleşmeler kalıcı olarak silinir. Onaylamak için kullanıcı
            kimliğini aynen yaz.
          </p>
          <div className="filters">
            <div className="field">
              <label htmlFor="kvkk-confirm">Kullanıcı kimliği</label>
              <input id="kvkk-confirm" className="mono" value={confirmId} onChange={(e) => setConfirmId(e.target.value)} autoComplete="off" spellCheck={false} />
            </div>
            <div className="field">
              <label htmlFor="kvkk-reason">Neden</label>
              <select id="kvkk-reason" value={reason} onChange={(e) => setReason(e.target.value as KvkkDeleteReason)}>
                {(Object.keys(KVKK_REASONS) as KvkkDeleteReason[]).map((r) => (
                  <option key={r} value={r}>
                    {KVKK_REASONS[r]}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" className="btn btn-danger" disabled={!idMatches} onClick={() => deletion.ask({ reason })}>
              <Ico as={TrashIcon} />
              Hesabı sil…
            </button>
          </div>
        </section>
      ) : null}

      <ConfirmDialog
        open={phoneReset.pending !== null}
        title="Telefon doğrulaması sıfırlansın mı?"
        confirmLabel="Sıfırla"
        undoNote="Kullanıcı numarasını yeniden doğrulayabilir."
        busy={phoneReset.busy}
        error={phoneReset.error}
        onConfirm={() => void phoneReset.confirm()}
        onCancel={phoneReset.cancel}
      >
        <p>Kayıtlı numara hesaptan kaldırılır (numara başka bir hesapta kullanılabilir hâle gelir). Telefon doğrulaması zorunluysa kullanıcı yeniden doğrulayana kadar uygulamayı kullanamaz.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={deletion.pending !== null}
        title="Hesap kalıcı olarak silinsin mi?"
        confirmLabel="Kalıcı olarak sil"
        busy={deletion.busy}
        error={deletion.error}
        onConfirm={() => void deletion.confirm()}
        onCancel={deletion.cancel}
      >
        <p>
          {detail.displayName} adlı kullanıcının hesabı ve tüm verileri silinir. Neden: {deletion.pending ? KVKK_REASONS[deletion.pending.reason] : ''}.
        </p>
      </ConfirmDialog>
    </>
  )
}

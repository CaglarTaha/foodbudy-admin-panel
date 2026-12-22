import { ArrowsClockwiseIcon, CopyIcon, UserPlusIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Ico } from '../components/Ico'
import { Empty, ErrorNotice, Loading, PageHeader } from '../components/feedback'
import { useAuth } from '../lib/auth'
import { formatDateTime } from '../lib/format'
import { useConfirmFlow } from '../lib/useConfirmFlow'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useLoad } from '../lib/useLoad'
import type { AdminAccount, AdminRole } from '../api/types'

export const ROLE_LABELS: Record<AdminRole, string> = { owner: 'Sahip', moderator: 'Moderatör' }

type Action =
  | { kind: 'role'; admin: AdminAccount; role: AdminRole }
  | { kind: 'disable'; admin: AdminAccount; disabled: boolean }
  | { kind: 'reset'; admin: AdminAccount; password: boolean; totp: boolean }

function actionText(action: Action): string {
  const name = `${action.admin.displayName} (${action.admin.email})`
  switch (action.kind) {
    case 'role':
      return `${name} artık ${ROLE_LABELS[action.role]} olacak.`
    case 'disable':
      return action.disabled ? `${name} panele giremeyecek; açık oturumları hemen kapanır.` : `${name} yeniden giriş yapabilecek.`
    case 'reset':
      return `${name} için ${[action.password ? 'yeni geçici parola üretilir' : null, action.totp ? 'iki adımlı giriş yeniden kurulur' : null].filter(Boolean).join(' ve ')}; açık oturumları kapanır.`
  }
}

/** Tek seferlik geçici parola kutusu: kapatınca bir daha gösterilmez. */
function TemporaryPassword({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="notice notice-warn" role="status">
      <strong>{email} için geçici parola</strong>
      <span>Yalnızca şimdi gösterilir. Kişiye güvenli bir kanaldan ilet; ilk girişte kendi parolasını belirleyip iki adımlı girişi kuracak.</span>
      <code className="secret" data-testid="temp-password">
        {password}
      </code>
      <div className="actions">
        <button
          type="button"
          className="btn btn-small"
          onClick={() => {
            void navigator.clipboard?.writeText(password).then(() => setCopied(true), () => undefined)
          }}
        >
          <Ico as={CopyIcon} />
          {copied ? 'Kopyalandı' : 'Kopyala'}
        </button>
        <button type="button" className="btn btn-small" onClick={onClose}>
          Tamam, ilettim
        </button>
      </div>
    </div>
  )
}

/**
 * (2026-12-15) Yönetici kişi hesapları (yalnızca sahip; sözleşme §8.6.1). Yeni hesap geçici parolayla açılır; ilk girişte parola değişir ve iki
 * adımlı giriş kurulur. Son etkin sahip devre dışı bırakılamaz / düşürülemez; kimse kendini devre dışı bırakamaz (sunucu 409).
 */
export function AdminsPage() {
  useDocumentTitle('Yöneticiler')
  const { api, me } = useAuth()
  const { data, error, loading, reload } = useLoad((signal) => api.listAdmins({ signal }), [api])
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [role, setRole] = useState<AdminRole>('moderator')
  const [createError, setCreateError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [issued, setIssued] = useState<{ email: string; password: string } | null>(null)

  const act = useConfirmFlow<Action>(async (action) => {
    if (action.kind === 'role') await api.updateAdmin(action.admin.id, { role: action.role })
    else if (action.kind === 'disable') await api.updateAdmin(action.admin.id, { disabled: action.disabled })
    else {
      const result = await api.resetAdmin(action.admin.id, { password: action.password, totp: action.totp })
      if (result.temporaryPassword) setIssued({ email: action.admin.email, password: result.temporaryPassword })
    }
    reload()
  })

  const create = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !email.includes('@') || !displayName.trim()) return
    setBusy(true)
    setCreateError(null)
    try {
      const result = await api.createAdmin({ email: email.trim(), displayName: displayName.trim(), role })
      if (result.temporaryPassword) setIssued({ email: result.admin.email, password: result.temporaryPassword })
      setEmail('')
      setDisplayName('')
      setRole('moderator')
      reload()
    } catch (e) {
      setCreateError(e)
    } finally {
      setBusy(false)
    }
  }

  const selfId = me?.admin?.id

  return (
    <>
      <PageHeader title="Yöneticiler">
        <button type="button" className="btn btn-small" onClick={reload} disabled={loading}>
          <Ico as={ArrowsClockwiseIcon} />
          Yenile
        </button>
      </PageHeader>
      <p className="muted">
        Sahip: ayarlar, yöneticiler, duyurular, KVKK işlemleri, Premium ve denetim izi. Moderatör: şikayetler, kullanıcılar (askıya alma dahil), içerik ve yorum
        moderasyonu.
      </p>
      {issued ? <TemporaryPassword email={issued.email} password={issued.password} onClose={() => setIssued(null)} /> : null}

      <form className="card section-gap" onSubmit={create} noValidate aria-labelledby="new-admin-title">
        <h2 id="new-admin-title">
          <Ico as={UserPlusIcon} size={20} />
          Yeni yönetici
        </h2>
        {createError ? <ErrorNotice error={createError} /> : null}
        <div className="filters">
          <div className="field">
            <label htmlFor="na-email">E-posta</label>
            <input id="na-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="na-name">Ad</label>
            <input id="na-name" value={displayName} maxLength={60} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="na-role">Rol</label>
            <select id="na-role" value={role} onChange={(e) => setRole(e.target.value as AdminRole)}>
              <option value="moderator">Moderatör</option>
              <option value="owner">Sahip</option>
            </select>
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy || !email.includes('@') || !displayName.trim()}>
            Hesap aç
          </button>
        </div>
      </form>

      {error ? <ErrorNotice error={error} onRetry={reload} title="Yöneticiler yüklenemedi" /> : null}
      {!data && loading ? <Loading /> : null}
      {data && !data.length ? <Empty>Henüz kişi hesabı yok. Paylaşılan anahtarla giriş yapılıyor.</Empty> : null}
      {data?.length ? (
        <table className="table responsive section-gap">
          <thead>
            <tr>
              <th scope="col">Ad</th>
              <th scope="col">E-posta</th>
              <th scope="col">Rol</th>
              <th scope="col">Durum</th>
              <th scope="col">Son giriş</th>
              <th scope="col">Eylemler</th>
            </tr>
          </thead>
          <tbody>
            {data.map((a) => (
              <tr key={a.id}>
                <td data-label="Ad">
                  <span>
                    {a.displayName}
                    {a.id === selfId ? <span className="badge badge-neutral">sen</span> : null}
                  </span>
                </td>
                <td data-label="E-posta" className="mono">
                  {a.email}
                </td>
                <td data-label="Rol">{ROLE_LABELS[a.role]}</td>
                <td data-label="Durum">
                  <span className="badges">
                    {a.disabled ? <span className="badge badge-danger">Devre dışı</span> : <span className="badge badge-ok">Etkin</span>}
                    {!a.totpEnabled ? <span className="badge badge-warn">2 adım kurulmadı</span> : null}
                    {a.mustChangePassword ? <span className="badge badge-warn">Geçici parola</span> : null}
                  </span>
                </td>
                <td data-label="Son giriş">{a.lastLoginAt ? formatDateTime(a.lastLoginAt) : '—'}</td>
                <td data-label="Eylemler">
                  <div className="actions">
                    {/* Kendini devre dışı bırakma ve rol düşürme sunucuda reddedilir (409); düğmeler kendi satırında yok. */}
                    {a.id !== selfId ? (
                      <button type="button" className="btn btn-small" onClick={() => act.ask({ kind: 'role', admin: a, role: a.role === 'owner' ? 'moderator' : 'owner' })}>
                        {a.role === 'owner' ? 'Moderatör yap' : 'Sahip yap'}
                      </button>
                    ) : null}
                    {a.id !== selfId ? (
                      <button type="button" className={a.disabled ? 'btn btn-small' : 'btn btn-small btn-danger'} onClick={() => act.ask({ kind: 'disable', admin: a, disabled: !a.disabled })}>
                        {a.disabled ? 'Etkinleştir' : 'Devre dışı bırak'}
                      </button>
                    ) : null}
                    <button type="button" className="btn btn-small" onClick={() => act.ask({ kind: 'reset', admin: a, password: true, totp: false })}>
                      Parola sıfırla
                    </button>
                    <button type="button" className="btn btn-small" onClick={() => act.ask({ kind: 'reset', admin: a, password: false, totp: true })}>
                      2 adımı sıfırla
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <ConfirmDialog
        open={act.pending !== null}
        title="Yönetici hesabı değişsin mi?"
        confirmLabel="Onayla"
        tone={act.pending?.kind === 'disable' && act.pending.disabled ? 'danger' : 'primary'}
        undoNote="Aynı sayfadan geri alınabilir."
        busy={act.busy}
        error={act.error}
        onConfirm={act.confirm}
        onCancel={act.cancel}
      >
        {act.pending ? actionText(act.pending) : null}
      </ConfirmDialog>
    </>
  )
}

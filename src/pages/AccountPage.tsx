import { LockKeyIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { Ico } from '../components/Ico'
import { ErrorNotice, PageHeader, SuccessNotice } from '../components/feedback'
import { useAuth } from '../lib/auth'
import { formatDateTime } from '../lib/format'
import { useDocumentTitle } from '../lib/useDocumentTitle'

/** Sunucunun parola kuralı (`modules/admin/accounts.ts`): en az 12 karakter, e-postanın yerel kısmını içermez. */
export function passwordProblem(password: string, email: string | undefined): string | null {
  if (password.length < 12) return 'Parola en az 12 karakter olmalı.'
  const local = email?.split('@')[0]?.toLowerCase()
  if (local && local.length >= 3 && password.toLowerCase().includes(local)) return 'Parola e-posta adresinin ilk kısmını içermemeli.'
  return null
}

/**
 * (2026-12-15) Hesabım: kim olarak girildiği ve parola değiştirme. Geçici parolayla girildiyse (`mustChangePassword`) panelin geri kalanı bu
 * sayfa dışında açılmaz (Layout yönlendirir). Parola değişince diğer oturumlar sunucuda kapanır.
 */
export function AccountPage() {
  useDocumentTitle('Hesabım')
  const { api, me, passwordChangeRequired, refreshMe } = useAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const admin = me?.admin ?? null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const problem = passwordProblem(next, admin?.email) ?? (next !== repeat ? 'Yeni parolalar eşleşmiyor.' : null)
    setLocalError(problem)
    if (problem) return
    setBusy(true)
    setError(null)
    try {
      await api.changePassword(current, next)
      setCurrent('')
      setNext('')
      setRepeat('')
      setDone(true)
      refreshMe()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="Hesabım" />
      {passwordChangeRequired ? (
        <p className="notice notice-warn" role="status">
          Geçici parolayla giriş yaptın. Devam etmeden önce kendi parolanı belirle.
        </p>
      ) : null}
      <section className="card" aria-labelledby="me-title">
        <h2 id="me-title">Oturum</h2>
        {admin ? (
          <dl className="kv">
            <div>
              <dt>Ad</dt>
              <dd>{admin.displayName}</dd>
            </div>
            <div>
              <dt>E-posta</dt>
              <dd>{admin.email}</dd>
            </div>
            <div>
              <dt>Rol</dt>
              <dd>{admin.role === 'owner' ? 'Sahip' : 'Moderatör'}</dd>
            </div>
            <div>
              <dt>Son giriş</dt>
              <dd>{admin.lastLoginAt ? formatDateTime(admin.lastLoginAt) : '—'}</dd>
            </div>
          </dl>
        ) : (
          <p className="muted">Paylaşılan yönetici anahtarıyla girildi (sahip yetkisi). Kişi hesabı olmadığından parola ayarı yok.</p>
        )}
      </section>

      {admin ? (
        <form className="card form form-narrow section-gap" onSubmit={submit} noValidate aria-labelledby="pw-title">
          <h2 id="pw-title">Parolayı değiştir</h2>
          {done ? <SuccessNotice>Parolan değişti. Diğer cihazlardaki oturumların kapatıldı.</SuccessNotice> : null}
          {error ? <ErrorNotice error={error} /> : null}
          {localError ? (
            <p className="field-error" role="alert">
              {localError}
            </p>
          ) : null}
          <div className="field">
            <label htmlFor="pw-current">Şu anki parola</label>
            <input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="pw-next">Yeni parola</label>
            <input id="pw-next" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required aria-describedby="pw-help" />
            <p id="pw-help" className="muted small">
              En az 12 karakter. Bir parola yöneticisiyle üretilmiş uzun bir parola öneririz.
            </p>
          </div>
          <div className="field">
            <label htmlFor="pw-repeat">Yeni parola (tekrar)</label>
            <input id="pw-repeat" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy || !current || !next} aria-busy={busy}>
            <Ico as={LockKeyIcon} />
            {busy ? 'Kaydediliyor…' : 'Parolayı değiştir'}
          </button>
        </form>
      ) : null}
    </>
  )
}

import { SignInIcon } from '@phosphor-icons/react'
import { Ico } from '../components/Ico'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { ErrorNotice } from '../components/feedback'
import { useAuth } from '../lib/auth'
import { IDLE_TIMEOUT_MS } from '../lib/config'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const NOTICES = {
  idle: `Hareketsizlik nedeniyle oturum kapatıldı (${Math.round(IDLE_TIMEOUT_MS / 60000)} dakika). Devam etmek için yeniden giriş yap.`,
  unauthorized: 'Sunucu yönetici anahtarını reddetti ya da bu ağdan erişime izin verilmiyor. Yeniden giriş yap.',
} as const

/** Giriş sonrası dönülecek yol: yalnızca uygulama içi yollar (açık yönlendirme yok). */
function safeReturnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && from !== '/giris' ? from : '/'
}

export function LoginPage() {
  useDocumentTitle('Giriş')
  const { authenticated, login, notice } = useAuth()
  const location = useLocation()
  const [value, setValue] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  if (authenticated) return <Navigate to={safeReturnPath(location.state)} replace />

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !value.trim()) return
    setBusy(true)
    setError(null)
    try {
      await login(value)
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <form className="card login-card" onSubmit={onSubmit} noValidate>
        <h1>Foodbudy Yönetim</h1>
        <p className="muted">Devam etmek için yönetici anahtarını gir.</p>

        {notice ? (
          <p className="notice notice-warn" role="status">
            {NOTICES[notice]}
          </p>
        ) : null}
        {error ? <ErrorNotice error={error} /> : null}

        <label htmlFor="admin-key">Yönetici anahtarı</label>
        <input
          id="admin-key"
          name="admin-key"
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          required
          aria-describedby="admin-key-help"
          aria-invalid={error ? true : undefined}
        />
        <p id="admin-key-help" className="muted small">
          Anahtar yalnızca bu sekmenin oturum belleğinde tutulur; çıkışta ya da {Math.round(IDLE_TIMEOUT_MS / 60000)} dakika hareketsizlikte silinir (tarayıcı kapatılan sekmeyi geri yüklese bile). Başka hiçbir yere kaydedilmez.
        </p>

        <button type="submit" className="btn btn-primary" disabled={busy || !value.trim()} aria-busy={busy}>
          <Ico as={SignInIcon} />
          {busy ? 'Doğrulanıyor…' : 'Giriş yap'}
        </button>
      </form>
    </main>
  )
}

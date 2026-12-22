import { KeyIcon, ShieldCheckIcon, SignInIcon, UserIcon } from '@phosphor-icons/react'
import { Ico } from '../components/Ico'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { ErrorNotice } from '../components/feedback'
import { useAuth } from '../lib/auth'
import { IDLE_TIMEOUT_MS } from '../lib/config'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import type { AdminLoginStart } from '../api/types'

const NOTICES = {
  idle: `Hareketsizlik nedeniyle oturum kapatıldı (${Math.round(IDLE_TIMEOUT_MS / 60000)} dakika). Devam etmek için yeniden giriş yap.`,
  unauthorized: 'Sunucu oturumu ya da yönetici anahtarını reddetti veya bu ağdan erişime izin verilmiyor. Yeniden giriş yap.',
} as const

/** Giriş sonrası dönülecek yol: yalnızca uygulama içi yollar (açık yönlendirme yok). */
function safeReturnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && from !== '/giris' ? from : '/'
}

/** Kurulum anahtarı 4'lü gruplar hâlinde (elle girerken okunaklı). */
export function groupSecret(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim()
}

const sanitizeCode = (value: string) => value.replace(/\D/g, '').slice(0, 6)

/**
 * (2026-12-15) Kişi hesabıyla iki adımlı giriş (sözleşme §8.6.1): e-posta + parola → doğrulayıcı uygulamadaki 6 haneli kod. İlk girişte (ya da
 * sıfırlamadan sonra) sunucu kurulum anahtarını bir kez verir; kullanıcı uygulamasına ekler ve ilk kodu girer. Paylaşılan yönetici anahtarı
 * acil durum yolu olarak ikinci sekmede kalır.
 */
function AccountLogin() {
  const { api, loginWithSession } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<AdminLoginStart | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !email.trim() || !password) return
    setBusy(true)
    setError(null)
    try {
      const result = await api.loginStart(email.trim(), password)
      setPassword('')
      setStep(result)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const submitCode = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !step || code.length !== 6) return
    setBusy(true)
    setError(null)
    try {
      const session = await api.loginTotp(step.challenge, code)
      loginWithSession(session.token)
    } catch (e) {
      setError(e)
      setCode('')
      setBusy(false)
    }
  }

  const back = () => {
    setStep(null)
    setCode('')
    setError(null)
  }

  if (step) {
    return (
      <form className="form" onSubmit={submitCode} noValidate aria-label="İki adımlı doğrulama">
        {step.step === 'enroll' ? (
          <div className="notice notice-warn" role="status">
            <strong>İki adımlı girişi kur</strong>
            <span>
              Doğrulayıcı uygulamana (Google Authenticator, 1Password, Authy…) yeni hesap ekle ve aşağıdaki kurulum anahtarını elle gir; bu cihazda uygulaman
              varsa bağlantıya da tıklayabilirsin. Anahtar yalnızca şimdi gösterilir.
            </span>
            <code className="secret" data-testid="totp-secret">
              {groupSecret(step.secret)}
            </code>
            <a href={step.otpauthUrl} className="small">
              Doğrulayıcı uygulamada aç
            </a>
          </div>
        ) : (
          <p className="muted">Doğrulayıcı uygulamandaki 6 haneli kodu gir.</p>
        )}
        {error ? <ErrorNotice error={error} /> : null}
        <div className="field">
          <label htmlFor="totp-code">Doğrulama kodu</label>
          <input
            id="totp-code"
            name="totp-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(sanitizeCode(e.target.value))}
            maxLength={6}
            required
            aria-invalid={error ? true : undefined}
          />
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={busy || code.length !== 6} aria-busy={busy}>
            <Ico as={ShieldCheckIcon} />
            {busy ? 'Doğrulanıyor…' : 'Doğrula ve giriş yap'}
          </button>
          <button type="button" className="btn" onClick={back}>
            Geri dön
          </button>
        </div>
      </form>
    )
  }

  return (
    <form className="form" onSubmit={submitPassword} noValidate aria-label="Hesapla giriş">
      {error ? <ErrorNotice error={error} /> : null}
      <div className="field">
        <label htmlFor="admin-email">E-posta</label>
        <input id="admin-email" name="admin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="admin-password">Parola</label>
        <input
          id="admin-password"
          name="admin-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          aria-invalid={error ? true : undefined}
        />
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy || !email.trim() || !password} aria-busy={busy}>
        <Ico as={SignInIcon} />
        {busy ? 'Denetleniyor…' : 'Devam et'}
      </button>
    </form>
  )
}

function KeyLogin() {
  const { login } = useAuth()
  const [value, setValue] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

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
    <form className="form" onSubmit={onSubmit} noValidate aria-label="Anahtarla giriş">
      {error ? <ErrorNotice error={error} /> : null}
      <div className="field">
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
          Paylaşılan anahtar acil durum içindir; günlük işte kişi hesabını kullan. Anahtar yalnızca bu sekmenin oturum belleğinde tutulur; çıkışta ya da{' '}
          {Math.round(IDLE_TIMEOUT_MS / 60000)} dakika hareketsizlikte silinir. Başka hiçbir yere kaydedilmez.
        </p>
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy || !value.trim()} aria-busy={busy}>
        <Ico as={SignInIcon} />
        {busy ? 'Doğrulanıyor…' : 'Giriş yap'}
      </button>
    </form>
  )
}

export function LoginPage() {
  useDocumentTitle('Giriş')
  const { authenticated, notice } = useAuth()
  const location = useLocation()
  const [mode, setMode] = useState<'account' | 'key'>('account')

  if (authenticated) return <Navigate to={safeReturnPath(location.state)} replace />

  return (
    <main className="login">
      <div className="card login-card">
        <h1>Foodbudy Yönetim</h1>
        {notice ? (
          <p className="notice notice-warn" role="status">
            {NOTICES[notice]}
          </p>
        ) : null}
        <div className="segmented" role="tablist" aria-label="Giriş yöntemi">
          <button type="button" role="tab" aria-selected={mode === 'account'} className={mode === 'account' ? 'active' : ''} onClick={() => setMode('account')}>
            <Ico as={UserIcon} />
            Hesabımla
          </button>
          <button type="button" role="tab" aria-selected={mode === 'key'} className={mode === 'key' ? 'active' : ''} onClick={() => setMode('key')}>
            <Ico as={KeyIcon} />
            Anahtarla
          </button>
        </div>
        {mode === 'account' ? <AccountLogin /> : <KeyLogin />}
      </div>
    </main>
  )
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createAdminApi, type AdminApi } from '../api/endpoints'
import { createHttpClient, SESSION_TOKEN_PREFIX } from '../api/client'
import type { AdminMe, AdminRole } from '../api/types'
import { API_BASE, IDLE_TIMEOUT_MS } from './config'
import { startIdleTimer } from './idle'
import { clearKey, isStoredSessionExpired, readKey, readLastActivity, writeKey, writeLastActivity } from './session'

export type LogoutReason = 'manual' | 'idle' | 'unauthorized'

interface AuthValue {
  authenticated: boolean
  api: AdminApi
  /** Anahtarı sunucuyla doğrular; yalnızca başarılıysa `sessionStorage`a yazar. Başarısızlıkta `ApiError` fırlatır. */
  login: (key: string) => Promise<void>
  logout: (reason?: LogoutReason) => void
  /** Zorunlu çıkışın nedeni (giriş ekranında gösterilir); elle çıkışta `null`. */
  notice: Exclude<LogoutReason, 'manual'> | null
  /** (2026-12-15) Kişi hesabı oturumunu (iki adımlı girişten dönen belirteç) kaydeder. */
  loginWithSession: (token: string) => void
  /** Kim olarak girildi (rol, hesap); yüklenene kadar `null`. */
  me: AdminMe | null
  /** Rol bilinene kadar `null`: sahip uçlarının bağlantıları ancak `owner` iken görünür. */
  role: AdminRole | null
  /** Geçici parolayla girildi: başka sayfa açılmadan önce parola değişmeli. */
  passwordChangeRequired: boolean
  /** Parola değişince ya da `me` tazelenince çağrılır. */
  refreshMe: () => void
  /** Menüdeki açık şikayet sayısını tazeler (sayfa değişince ve şikayet kararından sonra); parola durumuna dokunmaz. */
  refreshCounts: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export interface AuthProviderProps {
  children: ReactNode
  baseUrl?: string
  idleTimeoutMs?: number
}

/**
 * Açılışta kayıtlı oturum: son etkinlikten bu yana hareketsizlik süresi geçmişse (ör. tarayıcı kapatılan sekmeyi geri yükledi)
 * anahtar kullanılmaz ve silinir; giriş ekranı "hareketsizlik" bildirimiyle açılır. Saf okuma (StrictMode'da çift çalışabilir).
 */
function restoreSession(timeoutMs: number): { key: string | null; expired: boolean } {
  const stored = readKey()
  if (stored && isStoredSessionExpired(timeoutMs)) return { key: null, expired: true }
  return { key: stored, expired: false }
}

export function AuthProvider({ children, baseUrl = API_BASE, idleTimeoutMs = IDLE_TIMEOUT_MS }: AuthProviderProps) {
  const [restored] = useState(() => restoreSession(idleTimeoutMs))
  const [key, setKey] = useState<string | null>(restored.key)
  const [notice, setNotice] = useState<AuthValue['notice']>(restored.expired ? 'idle' : null)
  const keyRef = useRef(key)
  // Süresi dolmuş kayıtlı anahtarı depodan sil (yalnızca açılışta; render saf kalsın diye etkide).
  useEffect(() => {
    if (restored.expired) clearKey()
  }, [restored.expired])
  const logoutRef = useRef<(reason?: LogoutReason) => void>(() => {})

  const [me, setMe] = useState<AdminMe | null>(null)
  const [passwordChangeRequired, setPasswordChangeRequired] = useState(false)
  const [meTick, setMeTick] = useState(0)
  const apiRef = useRef<AdminApi | null>(null)

  const logout = useCallback((reason: LogoutReason = 'manual') => {
    const current = keyRef.current
    // Kişi hesabı oturumu sunucuda da kapatılır (en iyi çaba; yanıt beklenmez). Sunucu reddettiyse (401) zaten geçersizdir.
    if (current?.startsWith(SESSION_TOKEN_PREFIX) && reason !== 'unauthorized') void apiRef.current?.logout().catch(() => undefined)
    clearKey()
    keyRef.current = null
    setKey(null)
    setMe(null)
    setPasswordChangeRequired(false)
    setNotice(reason === 'manual' ? null : reason)
  }, [])
  logoutRef.current = logout

  const api = useMemo(
    () =>
      createAdminApi(
        createHttpClient({
          baseUrl,
          getKey: () => keyRef.current,
          // Anahtar reddedildi (ya da ağ izni kalktı): oturumu hemen kapat.
          onUnauthorized: () => logoutRef.current('unauthorized'),
          onPasswordChangeRequired: () => setPasswordChangeRequired(true),
        }),
      ),
    [baseUrl],
  )
  apiRef.current = api

  const login = useCallback(
    async (candidate: string) => {
      const trimmed = candidate.trim()
      await api.verifyKey(trimmed)
      writeKey(trimmed)
      keyRef.current = trimmed
      setNotice(null)
      setKey(trimmed)
    },
    [api],
  )

  const loginWithSession = useCallback((token: string) => {
    writeKey(token)
    keyRef.current = token
    setNotice(null)
    setKey(token)
  }, [])

  const authenticated = key !== null
  // Kim olarak girildi: rol (menü) ve geçici parola durumu. Eski sunucuda `/auth/me` yoksa (404) anahtar sahibi sayılır.
  useEffect(() => {
    if (!authenticated) return
    const controller = new AbortController()
    api.me({ signal: controller.signal }).then(
      (value) => {
        if (controller.signal.aborted) return
        setMe(value)
        // Yalnızca AÇAR: sunucunun 403 PASSWORD_CHANGE_REQUIRED yanıtıyla açılan bayrağı geç gelen `me` ezmesin. Kapatma `refreshMe`de.
        if (value.admin?.mustChangePassword) setPasswordChangeRequired(true)
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        const status = (error as { status?: number }).status
        if (status === 404 && !keyRef.current?.startsWith(SESSION_TOKEN_PREFIX)) setMe({ via: 'key', role: 'owner', admin: null })
      },
    )
    return () => controller.abort()
  }, [authenticated, api, meTick])
  /** Parola değişince: bayrak kapanır, `me` yeniden sorulur (sunucu hâlâ istiyorsa yeniden açılır). */
  const refreshMe = useCallback(() => {
    setPasswordChangeRequired(false)
    setMeTick((n) => n + 1)
  }, [])

  const refreshCounts = useCallback(() => setMeTick((n) => n + 1), [])

  useEffect(() => {
    if (!authenticated) return
    return startIdleTimer({
      timeoutMs: idleTimeoutMs,
      onTimeout: () => logoutRef.current('idle'),
      initialActivityAt: readLastActivity() ?? undefined,
      persist: writeLastActivity,
    })
  }, [authenticated, idleTimeoutMs])

  // Paylaşılan anahtar sunucuda her zaman sahiptir: `/auth/me` beklenmeden (ya da geçici olarak alınamazsa) sahip menüsü görünür.
  const role = me?.role ?? (key !== null && !key.startsWith(SESSION_TOKEN_PREFIX) ? 'owner' : null)
  const value = useMemo<AuthValue>(
    () => ({ authenticated, api, login, logout, notice, loginWithSession, me, role, passwordChangeRequired, refreshMe, refreshCounts }),
    [authenticated, api, login, logout, notice, loginWithSession, me, role, passwordChangeRequired, refreshMe, refreshCounts],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth, AuthProvider içinde kullanılmalı')
  return value
}

export function useApi(): AdminApi {
  return useAuth().api
}

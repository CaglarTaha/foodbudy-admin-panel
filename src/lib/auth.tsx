import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createAdminApi, type AdminApi } from '../api/endpoints'
import { createHttpClient } from '../api/client'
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

  const logout = useCallback((reason: LogoutReason = 'manual') => {
    clearKey()
    keyRef.current = null
    setKey(null)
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
        }),
      ),
    [baseUrl],
  )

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

  const authenticated = key !== null
  useEffect(() => {
    if (!authenticated) return
    return startIdleTimer({
      timeoutMs: idleTimeoutMs,
      onTimeout: () => logoutRef.current('idle'),
      initialActivityAt: readLastActivity() ?? undefined,
      persist: writeLastActivity,
    })
  }, [authenticated, idleTimeoutMs])

  const value = useMemo<AuthValue>(() => ({ authenticated, api, login, logout, notice }), [authenticated, api, login, logout, notice])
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

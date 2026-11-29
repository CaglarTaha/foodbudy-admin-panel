import { useCallback, useState } from 'react'
import { ApiError, userMessage } from '../api/client'

export interface ConfirmFlow<T> {
  /** Onay bekleyen eylem (yoksa `null` → pencere kapalı). */
  pending: T | null
  busy: boolean
  error: string | null
  ask: (item: T) => void
  cancel: () => void
  confirm: () => Promise<void>
}

/**
 * Tehlikeli eylem akışı: `ask` pencereyi açar, `confirm` eylemi çalıştırır. Başarıda pencere kapanır; hatada AÇIK kalır ve
 * Türkçe hata metni gösterilir (sunucu iletisi/anahtar gösterilmez). Eylem sürerken iptal/çift tıklama engellenir.
 */
export function useConfirmFlow<T>(run: (item: T) => Promise<void>): ConfirmFlow<T> {
  const [pending, setPending] = useState<T | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ask = useCallback((item: T) => {
    setError(null)
    setPending(item)
  }, [])

  const cancel = useCallback(() => {
    if (!busy) setPending(null)
  }, [busy])

  const confirm = useCallback(async () => {
    if (pending === null || busy) return
    setBusy(true)
    setError(null)
    try {
      await run(pending)
      setPending(null)
    } catch (e) {
      // 401'de oturum zaten kapatıldı (giriş ekranına dönülür); diğer hatalar pencerede gösterilir.
      if (e instanceof ApiError && e.status === 401) setPending(null)
      else setError(userMessage(e))
    } finally {
      setBusy(false)
    }
  }, [pending, busy, run])

  return { pending, busy, error, ask, cancel, confirm }
}

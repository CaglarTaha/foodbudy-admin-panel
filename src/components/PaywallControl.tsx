import { StorefrontIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { AdminPremiumStats } from '../api/types'
import { useApi } from '../lib/auth'
import { useConfirmFlow } from '../lib/useConfirmFlow'
import { ConfirmDialog } from './ConfirmDialog'
import { Badge, SuccessNotice } from './feedback'
import { Ico } from './Ico'

export interface PaywallControlProps {
  /** `GET /admin/v1/stats` › `premium` (etkin bayrak `paywallEnabled`). */
  premium: AdminPremiumStats
  /** Başarılı değişiklikten sonra sayaçları yeniden yükle. */
  onChanged: () => void
}

/**
 * Premium satışı (paywall) anahtarı: `PUT /admin/v1/settings/paywall`. Uygulama satın alma arayüzünü bu SUNUCU bayrağına göre açar/kapatır;
 * kayıt ortam değişkenini (`PAYWALL_ENABLED`) ezer. Kapatmak herkesi etkiler: onay penceresinde "anladım" kutusu işaretlenmeden onaylanamaz.
 * Mevcut abonelikler/haklar bayraktan etkilenmez (sunucu bayrağı yalnızca deneme ucunda uygular; mağaza olayları işlenmeye devam eder).
 */
export function PaywallControl({ premium, onChanged }: PaywallControlProps) {
  const api = useApi()
  // Değişiklik sonrası sayaçlar yeniden yüklenene kadar sunucunun döndürdüğü değer gösterilir; yeni sayaç verisi gelince o geçerlidir.
  const [override, setOverride] = useState<{ value: boolean; basis: AdminPremiumStats } | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const enabled = override && override.basis === premium ? override.value : premium.paywallEnabled

  const flow = useConfirmFlow<boolean>(async (next) => {
    const result = await api.setPaywall(next)
    const now = typeof result?.paywallEnabled === 'boolean' ? result.paywallEnabled : next
    setOverride({ value: now, basis: premium })
    setWarnings(Array.isArray(result?.warnings) ? result.warnings.filter((w): w is string => typeof w === 'string') : [])
    setMessage(now ? 'Premium satışı açıldı.' : 'Premium satışı kapatıldı; uygulamada satın alma arayüzü gizlenir.')
    onChanged()
  })

  const ask = (next: boolean) => {
    setMessage(null)
    setWarnings([])
    setAcknowledged(false)
    flow.ask(next)
  }

  const turningOff = flow.pending === false

  return (
    <section className="card" aria-labelledby="paywall-h">
      <h2 id="paywall-h">
        <Ico as={StorefrontIcon} size={20} />
        Premium satışı
      </h2>
      <p className="muted small">
        Uygulamadaki Premium satın alma ekranlarını (App Store / Google Play abonelikleri, günlük geçiş) ve bir kerelik ücretsiz denemeyi HERKES için açar ya da kapatır.
        Sunucu ayarıdır: ortam değişkenini (<code>PAYWALL_ENABLED</code>) ezer, yeniden dağıtım gerekmez. İşlem denetim izine yazılır.
      </p>
      {message ? <SuccessNotice>{message}</SuccessNotice> : null}
      {warnings.length > 0 ? (
        <div className="notice notice-warn" role="alert">
          <strong>Sunucu yapılandırma uyarısı</strong>
          <ul className="plain-list">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <button type="button" role="switch" aria-checked={enabled} aria-label="Premium satışı" className="switch" onClick={() => ask(!enabled)} disabled={flow.busy}>
        <span className="switch-track" aria-hidden="true">
          <span className="switch-thumb" />
        </span>
        <span>Premium satışı</span>
        <Badge tone={enabled ? 'ok' : 'neutral'}>{enabled ? 'Açık' : 'Kapalı'}</Badge>
      </button>

      <ConfirmDialog
        open={flow.pending !== null}
        title={turningOff ? 'Premium satışı KAPATILSIN mı?' : 'Premium satışı açılsın mı?'}
        confirmLabel={turningOff ? 'Satışı kapat' : 'Satışı aç'}
        undoNote={turningOff ? 'Geri alınabilir: satışı yeniden açabilirsin.' : 'Geri alınabilir: satışı yeniden kapatabilirsin (mevcut abonelikler etkilenmez).'}
        confirmDisabled={turningOff && !acknowledged}
        busy={flow.busy}
        error={flow.error}
        onConfirm={() => void flow.confirm()}
        onCancel={flow.cancel}
      >
        {turningOff ? (
          <>
            <p>
              <strong>Uygulamadaki satın alma arayüzü TÜM kullanıcılar için gizlenir:</strong> Premium tanıtımı, abonelik ve günlük geçiş satın alma ekranları görünmez; yeni
              ücretsiz deneme başlatılamaz (sunucu reddeder).
            </p>
            <p>
              Mevcut aboneler ve süresi dolmamış geçiş/deneme/yönetici hakları etkilenmez; mağaza yenilemeleri, iptaller ve iadeler işlenmeye devam eder. Açık uygulamalar
              değişikliği yapılandırmayı yeniden okuduklarında görür.
            </p>
            <label className="choice">
              <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
              Satın alma arayüzünün tüm kullanıcılar için gizleneceğini anladım.
            </label>
          </>
        ) : (
          <>
            <p>Uygulamadaki Premium satın alma ekranları (aylık/haftalık abonelik, günlük geçiş) ve bir kerelik ücretsiz deneme TÜM kullanıcılara görünür olur.</p>
            <p>
              App Store / Google Play ürünleri, RevenueCat (yetki <code>member</code>, teklif <code>default</code>) ve webhook canlıda hazır olmalı. Sunucu yapılandırması
              eksikse uyarı burada gösterilir.
            </p>
          </>
        )}
      </ConfirmDialog>
    </section>
  )
}

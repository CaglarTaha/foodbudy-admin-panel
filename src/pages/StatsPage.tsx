import { ArrowsClockwiseIcon, ChatCircleIcon, CompassIcon, CrownIcon, DeviceMobileIcon, FlagIcon, HandshakeIcon, ImagesIcon, SparkleIcon, UsersIcon } from '@phosphor-icons/react'
import { DailyChart } from '../components/DailyChart'
import { Ico } from '../components/Ico'
import { Link } from 'react-router-dom'
import { Badge, ErrorNotice, Loading, PageHeader } from '../components/feedback'
import { useAuth } from '../lib/auth'
import { formatNumber } from '../lib/format'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useLoad } from '../lib/useLoad'
import type { Icon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import type { AdminStats } from '../api/types'

interface Group {
  /** DOM kimliği için sabit anahtar: başlık boşluk içerebilir, `aria-labelledby` ise boşlukla ayrılmış kimlik listesi bekler. */
  id: string
  title: string
  icon: Icon
  rows: Array<{ label: string; value: number; to?: string }>
  /** Sayaçların anlamını açıklayan kısa not (kartın altında). */
  note?: ReactNode
}

function groupsOf(stats: AdminStats, owner: boolean): Group[] {
  // Premium: eski sunucu sürümünde alan yoktur; o zaman grup çizilmez.
  const premium: Group[] = stats.premium
    ? [
        {
          id: 'premium',
          title: 'Premium',
          icon: CrownIcon,
          rows: [
            { label: 'Premium üye', value: stats.premium.members },
            { label: 'Mağaza aboneliği', value: stats.premium.subscriptions },
            { label: 'Günlük geçiş', value: stats.premium.passes },
            { label: 'Ücretsiz deneme', value: stats.premium.trials },
            { label: 'Yönetici hakkı', value: stats.premium.admin },
            { label: 'Buddy seçimi bekleyen', value: stats.premium.overLimit },
          ],
          // Satış yalnızca Ayarlar'dan açılıp kapanır (2026-12-22); burada durum ve sahip için kısa yol.
          note: (
            <>
              Premium satışı: <Badge tone={stats.premium.paywallEnabled ? 'ok' : 'neutral'}>{stats.premium.paywallEnabled ? 'Açık' : 'Kapalı'}</Badge>
              {owner ? (
                <>
                  {' '}
                  <Link to="/ayarlar">Ayarlarda yönet</Link>
                </>
              ) : null}
            </>
          ),
        },
      ]
    : []
  // Yapay zekâ (2026-12-03): yalnızca içeriksiz toplamlar; eski sunucu sürümünde alan yoktur, kart çizilmez.
  const ai: Group[] = stats.ai
    ? [
        {
          id: 'ai',
          title: 'Yapay zekâ (24 saat)',
          icon: SparkleIcon,
          rows: [
            { label: 'Öğün tahmini', value: stats.ai.mealEstimates24h },
            { label: 'Vücut tipi analizi', value: stats.ai.bodyTypes24h },
            { label: 'Giriş token', value: stats.ai.inputTokens24h },
            { label: 'Çıkış token', value: stats.ai.outputTokens24h },
          ],
          note: 'Tahmin ve analiz: son 24 saatte başarıyla sonuçlananlar. Token: reddedilen ve hatalı çağrılar dahil hepsi. Kullanıcı ve içerik bilgisi gösterilmez.',
        },
      ]
    : []
  // Telefon / SMS (2026-12-15): SMS yalnızca doğrulama kodu içindir (kampanya yok). Bakiye Verimor'dan okunur; okunamazsa satır çizilmez.
  const phone: Group[] = stats.phone
    ? [
        {
          id: 'phone',
          title: 'Telefon doğrulaması',
          icon: DeviceMobileIcon,
          rows: [
            { label: 'Doğrulanmış numara', value: stats.phone.verifiedUsers },
            { label: 'Son 24 saatte SMS', value: stats.phone.sms24h },
            ...(stats.phone.smsBalance !== null ? [{ label: 'SMS bakiyesi', value: stats.phone.smsBalance }] : []),
          ],
          note:
            stats.phone.provider === 'verimor'
              ? 'Sağlayıcı: Verimor. Bakiye azalınca Verimor panelinden yükle.'
              : stats.phone.provider === 'log'
                ? 'Sağlayıcı: günlük (deneme kipi) — gerçek SMS gönderilmiyor.'
                : 'SMS sağlayıcısı yapılandırılmamış.',
        },
      ]
    : []
  return [
    {
      id: 'users',
      title: 'Kullanıcılar',
      icon: UsersIcon,
      rows: [
        { label: 'Toplam', value: stats.users.total, to: '/kullanicilar' },
        { label: 'E-postası doğrulanmış', value: stats.users.verified },
        { label: 'Askıda', value: stats.users.suspended },
        { label: 'Son 7 günde kayıt', value: stats.users.last7dSignups },
      ],
    },
    {
      id: 'matches',
      title: 'Eşleşmeler',
      icon: HandshakeIcon,
      rows: [
        { label: 'Aktif', value: stats.matches.active },
        { label: 'Bekleyen', value: stats.matches.pending },
      ],
    },
    { id: 'messages', title: 'Mesajlar', icon: ChatCircleIcon, rows: [{ label: 'Son 24 saatte', value: stats.messages.last24h }] },
    { id: 'reports', title: 'Şikayetler', icon: FlagIcon, rows: [{ label: 'Açık', value: stats.reports.open, to: '/sikayetler' }] },
    { id: 'explore', title: 'Keşfet', icon: CompassIcon, rows: [{ label: 'Gönderi', value: stats.explore.posts, to: '/icerik' }] },
    { id: 'profile-photos', title: 'Profil fotoğrafları', icon: ImagesIcon, rows: [{ label: 'Toplam', value: stats.profilePhotos.total }] },
    ...premium,
    ...ai,
    ...phone,
  ]
}

export function StatsPage() {
  useDocumentTitle('Sayaçlar')
  const { api, role } = useAuth()
  const { data, error, loading, reload } = useLoad((signal) => api.stats({ signal }), [api])
  // Günlük seri ayrı yüklenir: eski sunucuda uç yoksa (404) grafik sessizce çizilmez, sayaçlar etkilenmez.
  const daily = useLoad((signal) => api.dailyStats(30, { signal }), [api])

  return (
    <>
      <PageHeader title="Sayaçlar">
        <button type="button" className="btn btn-small" onClick={reload} disabled={loading}>
          <Ico as={ArrowsClockwiseIcon} />
          Yenile
        </button>
      </PageHeader>
      {error ? <ErrorNotice error={error} onRetry={reload} title="Sayaçlar yüklenemedi" /> : null}
      {!data && loading ? <Loading /> : null}
      {data ? (
        <div className="grid" aria-busy={loading}>
          {groupsOf(data, role === 'owner').map((group) => (
            <section key={group.id} className="card" aria-labelledby={`stat-${group.id}`}>
              <h2 id={`stat-${group.id}`}>
                <Ico as={group.icon} size={20} />
                {group.title}
              </h2>
              <dl className="stat-list">
                {group.rows.map((row) => (
                  <div key={row.label} className="stat-row">
                    <dt>{row.label}</dt>
                    <dd>{row.to ? <Link to={row.to}>{formatNumber(row.value)}</Link> : formatNumber(row.value)}</dd>
                  </div>
                ))}
              </dl>
              {group.note ? <p className="muted small">{group.note}</p> : null}
            </section>
          ))}
        </div>
      ) : null}
      {daily.data?.length ? <DailyChart points={daily.data} /> : null}
    </>
  )
}

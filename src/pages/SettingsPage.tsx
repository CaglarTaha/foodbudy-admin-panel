import { ArrowCounterClockwiseIcon, ArrowsClockwiseIcon, EnvelopeSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Ico } from '../components/Ico'
import { Empty, ErrorNotice, Loading, PageHeader } from '../components/feedback'
import { useApi } from '../lib/auth'
import { formatDateTime } from '../lib/format'
import { useConfirmFlow } from '../lib/useConfirmFlow'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useLoad } from '../lib/useLoad'
import type { AdminSetting, SettingValue } from '../api/types'

/** Ayar anahtarlarının Türkçe adı ve kısa açıklaması (sunucu yalnızca anahtar ve notlar verir). */
export const SETTING_LABELS: Record<string, { title: string; help: string }> = {
  paywall_enabled: { title: 'Premium satışı', help: 'Uygulamada Premium ekranı ve satın alma.' },
  explore_enabled: { title: 'Keşfet', help: 'Herkese açık Keşfet akışı.' },
  programs_enabled: { title: 'Diyet programları', help: 'Profil menüsündeki programlar.' },
  chat_images_enabled: { title: 'Sohbette fotoğraf', help: 'Buddy sohbetinde görsel gönderme.' },
  profile_photos_enabled: { title: 'Profil fotoğrafları', help: 'Profil sayfasındaki fotoğraf şeridi.' },
  meal_estimate_enabled: { title: 'Kalori tahmini', help: 'Fotoğraftan kalori/makro tahmini (yapay zekâ).' },
  body_type_enabled: { title: 'Vücut tipi analizi', help: 'Bir kerelik vücut tipi (yapay zekâ, Premium).' },
  meal_estimate_free_daily_limit: { title: 'Ücretsiz günlük kalori tahmini', help: 'Ücretsiz planda günde kaç tahmin.' },
  free_match_limit: { title: 'Ücretsiz buddy sınırı', help: 'Ücretsiz planda aynı anda en çok kaç buddy.' },
  phone_verification: { title: 'Telefon doğrulaması', help: 'Kayıtta SMS koduyla telefon doğrulaması.' },
  signup_mode: { title: 'Kayıt kipi', help: 'Herkese açık ya da yalnızca davet listesindekiler.' },
  new_device_verification: { title: 'Yeni cihaz e-posta kodu', help: 'Tanınmayan cihazdan parola girişinde e-posta kodu.' },
}

const ENUM_LABELS: Record<string, string> = { off: 'Kapalı', required: 'Zorunlu', open: 'Herkese açık', allowlist: 'Yalnızca davetliler' }

export function formatSettingValue(value: SettingValue | null): string {
  if (value === null) return '—'
  if (typeof value === 'boolean') return value ? 'Açık' : 'Kapalı'
  if (typeof value === 'string') return ENUM_LABELS[value] ?? value
  return String(value)
}

interface PendingChange {
  setting: AdminSetting
  value: SettingValue | null
}

function SettingRow({ setting, onChange }: { setting: AdminSetting; onChange: (value: SettingValue | null) => void }) {
  const label = SETTING_LABELS[setting.key] ?? { title: setting.key, help: '' }
  const [draft, setDraft] = useState(String(setting.value))
  const id = `setting-${setting.key}`
  return (
    <section className="card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{label.title}</h2>
      <p className="muted small">{label.help}</p>
      <dl className="kv">
        <dt>Geçerli</dt>
        <dd>
          <strong>{formatSettingValue(setting.value)}</strong>
          {setting.override !== null ? <span className="badge badge-warn">panelden</span> : <span className="badge badge-neutral">ortamdan</span>}
        </dd>
        <dt>Ortam değeri</dt>
        <dd>{formatSettingValue(setting.envValue)}</dd>
        {setting.updatedAt ? (
          <>
            <dt>Son değişiklik</dt>
            <dd>{formatDateTime(setting.updatedAt)}</dd>
          </>
        ) : null}
      </dl>
      {setting.blockers.length ? (
        <div className="notice notice-warn" role="note">
          <strong>Açılamaz: önkoşullar eksik</strong>
          <ul className="plain-list">
            {setting.blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {setting.notes.map((n) => (
        <p key={n} className="muted small">
          {n}
        </p>
      ))}
      <div className="actions">
        {setting.kind === 'boolean' ? (
          <button type="button" className={setting.value ? 'btn btn-danger' : 'btn btn-primary'} onClick={() => onChange(!setting.value)} data-testid={`${id}-toggle`}>
            {setting.value ? 'Kapat' : 'Aç'}
          </button>
        ) : null}
        {setting.kind === 'enum'
          ? (setting.values ?? [])
              .filter((v) => v !== setting.value)
              .map((v) => (
                <button key={v} type="button" className="btn" onClick={() => onChange(v)} data-testid={`${id}-${v}`}>
                  {formatSettingValue(v)} yap
                </button>
              ))
          : null}
        {setting.kind === 'int' ? (
          <form
            className="inline-label"
            onSubmit={(e) => {
              e.preventDefault()
              const n = Number(draft)
              if (Number.isInteger(n)) onChange(n)
            }}
          >
            <label htmlFor={`${id}-input`}>Yeni değer</label>
            <input id={`${id}-input`} type="number" min={setting.min} max={setting.max} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button type="submit" className="btn">
              Kaydet
            </button>
          </form>
        ) : null}
        {setting.override !== null ? (
          <button type="button" className="btn btn-small" onClick={() => onChange(null)} data-testid={`${id}-reset`}>
            <Ico as={ArrowCounterClockwiseIcon} />
            Ortam değerine dön
          </button>
        ) : null}
      </div>
    </section>
  )
}

/** Davetle kayıt listesi: `signup_mode = allowlist` iken yalnızca buradaki e-postalar hesap açabilir. */
function AllowlistSection({ active }: { active: boolean }) {
  const api = useApi()
  const { data, error, loading, reload } = useLoad((signal) => api.allowlist({ signal }), [api])
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [addError, setAddError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const remove = useConfirmFlow<string>(async (target) => {
    await api.removeAllowlist(target)
    reload()
  })

  const add = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !email.includes('@')) return
    setBusy(true)
    setAddError(null)
    try {
      await api.addAllowlist(email.trim(), note.trim() || undefined)
      setEmail('')
      setNote('')
      reload()
    } catch (e) {
      setAddError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card section-gap" aria-labelledby="allowlist-title">
      <h2 id="allowlist-title">
        <Ico as={EnvelopeSimpleIcon} size={20} />
        Davet listesi {data ? <span className="muted small">({data.total})</span> : null}
      </h2>
      <p className="muted small">
        {active
          ? 'Kayıt şu an yalnızca davetlilere açık: aşağıdaki e-postalar hesap açabilir.'
          : 'Kayıt şu an herkese açık; liste yalnızca "Kayıt kipi" davetliler yapılınca kullanılır.'}{' '}
        E-posta adresleri denetim izine yazılmaz.
      </p>
      <form className="filters" onSubmit={add} noValidate>
        <label htmlFor="allow-email">E-posta</label>
        <input id="allow-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="allow-note">Not (isteğe bağlı)</label>
        <input id="allow-note" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
        <button type="submit" className="btn btn-primary" disabled={busy || !email.includes('@')}>
          <Ico as={PlusIcon} />
          Ekle
        </button>
      </form>
      {addError ? <ErrorNotice error={addError} /> : null}
      {error ? <ErrorNotice error={error} onRetry={reload} title="Liste yüklenemedi" /> : null}
      {!data && loading ? <Loading /> : null}
      {data && !data.items.length ? <Empty>Listede kimse yok.</Empty> : null}
      {data?.items.length ? (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">E-posta</th>
              <th scope="col">Not</th>
              <th scope="col">Ekleyen</th>
              <th scope="col">Tarih</th>
              <th scope="col">
                <span className="sr-only">Eylem</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((row) => (
              <tr key={row.email}>
                <td className="mono">{row.email}</td>
                <td>{row.note ?? '—'}</td>
                <td>{row.addedBy}</td>
                <td>{formatDateTime(row.createdAt)}</td>
                <td>
                  <button type="button" className="btn btn-small" onClick={() => remove.ask(row.email)} aria-label={`${row.email} adresini listeden çıkar`}>
                    <Ico as={TrashIcon} />
                    Çıkar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <ConfirmDialog
        open={remove.pending !== null}
        title="Listeden çıkarılsın mı?"
        confirmLabel="Çıkar"
        undoNote="Yeniden eklenebilir."
        busy={remove.busy}
        error={remove.error}
        onConfirm={remove.confirm}
        onCancel={remove.cancel}
      >
        <span className="mono">{remove.pending}</span> artık davetle kayıt olamaz (açılmış hesabı etkilenmez).
      </ConfirmDialog>
    </section>
  )
}

/**
 * (2026-12-15) Çalışma ayarları (sözleşme §8.6.x): panel değeri ortam değişkenini ezer ve ~15 sn içinde tüm sunuculara yayılır. Önkoşulu eksik
 * özellik AÇILAMAZ (sunucu 409 `SETTING_BLOCKED`); kapatmak her zaman serbesttir. Her değişiklik onay ister ve denetim izine yazılır.
 */
export function SettingsPage() {
  useDocumentTitle('Ayarlar')
  const api = useApi()
  const { data, error, loading, reload } = useLoad((signal) => api.settings({ signal }), [api])
  const change = useConfirmFlow<PendingChange>(async ({ setting, value }) => {
    await api.putSetting(setting.key, value)
    reload()
  })
  const pending = change.pending
  const signupMode = data?.find((s) => s.key === 'signup_mode')?.value

  return (
    <>
      <PageHeader title="Ayarlar">
        <button type="button" className="btn btn-small" onClick={reload} disabled={loading}>
          <Ico as={ArrowsClockwiseIcon} />
          Yenile
        </button>
      </PageHeader>
      <p className="muted">Değişiklikler tüm kullanıcılar için ~15 saniye içinde geçerli olur. Önkoşulu eksik bir özellik açılamaz; kapatmak her zaman mümkündür.</p>
      {error ? <ErrorNotice error={error} onRetry={reload} title="Ayarlar yüklenemedi" /> : null}
      {!data && loading ? <Loading /> : null}
      {data ? (
        <div className="grid" aria-busy={loading}>
          {data.map((setting) => (
            <SettingRow key={`${setting.key}:${String(setting.value)}`} setting={setting} onChange={(value) => change.ask({ setting, value })} />
          ))}
        </div>
      ) : null}
      {data ? <AllowlistSection active={signupMode === 'allowlist'} /> : null}
      <ConfirmDialog
        open={pending !== null}
        title="Ayar değişsin mi?"
        confirmLabel="Değiştir"
        undoNote="Aynı sayfadan geri alınabilir."
        busy={change.busy}
        error={change.error}
        onConfirm={change.confirm}
        onCancel={change.cancel}
      >
        {pending ? (
          <>
            <strong>{SETTING_LABELS[pending.setting.key]?.title ?? pending.setting.key}</strong>: {formatSettingValue(pending.setting.value)} →{' '}
            {pending.value === null ? `ortam değeri (${formatSettingValue(pending.setting.envValue)})` : formatSettingValue(pending.value)}. Değişiklik tüm kullanıcıları
            etkiler.
          </>
        ) : null}
      </ConfirmDialog>
    </>
  )
}

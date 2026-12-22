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
  explore_enabled: { title: 'Keşfet', help: 'Herkese açık Keşfet akışı.' },
  programs_enabled: { title: 'Diyet programları', help: 'Profil menüsündeki programlar.' },
  chat_images_enabled: { title: 'Sohbette fotoğraf', help: 'Buddy sohbetinde görsel gönderme.' },
  profile_photos_enabled: { title: 'Profil fotoğrafları', help: 'Profil sayfasındaki fotoğraf şeridi.' },
  promo_banner_enabled: { title: 'Uygulama içi afiş', help: 'Buddy\'ler ve Diyet programları listesinin sonundaki "Güzel sürprizler yakında seninle" afişi.' },
  meal_estimate_enabled: { title: 'Kalori tahmini', help: 'Fotoğraftan kalori ve makro tahmini.' },
  body_type_enabled: { title: 'Vücut tipi analizi', help: 'Bir kerelik vücut tipi (Premium).' },
  paywall_enabled: { title: 'Premium satışı', help: 'Premium tanıtımı, abonelik, günlük geçiş ve bir kerelik ücretsiz deneme.' },
  signup_mode: { title: 'Kayıt kipi', help: 'Herkese açık ya da yalnızca davet listesindekiler.' },
  phone_verification: { title: 'Telefon doğrulaması', help: 'Kayıtta SMS koduyla telefon doğrulaması.' },
  new_device_verification: { title: 'Yeni cihaz e-posta kodu', help: 'Tanınmayan cihazdan parola girişinde e-posta kodu.' },
  free_match_limit: { title: 'Ücretsiz buddy sınırı', help: 'Ücretsiz planda aynı anda en çok kaç buddy.' },
  meal_estimate_free_daily_limit: { title: 'Ücretsiz günlük kalori tahmini', help: 'Ücretsiz planda günde kaç tahmin.' },
}

/** Sayfadaki gruplar ve sıra. Burada adı geçmeyen (yeni sunucudan gelen) ayar "Diğer" grubunda, anahtarıyla görünür. */
const GROUPS: ReadonlyArray<{ id: string; title: string; keys: readonly string[] }> = [
  { id: 'app', title: 'Uygulama', keys: ['explore_enabled', 'programs_enabled', 'chat_images_enabled', 'profile_photos_enabled', 'promo_banner_enabled'] },
  { id: 'ai', title: 'Yapay zekâ', keys: ['meal_estimate_enabled', 'body_type_enabled'] },
  { id: 'membership', title: 'Üyelik ve güvenlik', keys: ['paywall_enabled', 'signup_mode', 'phone_verification', 'new_device_verification'] },
  { id: 'limits', title: 'Sınırlar', keys: ['free_match_limit', 'meal_estimate_free_daily_limit'] },
]

export function groupSettings(settings: readonly AdminSetting[]): Array<{ id: string; title: string; items: AdminSetting[] }> {
  const known = new Set(GROUPS.flatMap((g) => g.keys))
  const groups = GROUPS.map(({ id, title, keys }) => ({ id, title, items: keys.flatMap((key) => settings.filter((s) => s.key === key)) }))
  return [...groups, { id: 'other', title: 'Diğer', items: settings.filter((s) => !known.has(s.key)) }].filter((g) => g.items.length > 0)
}

const ENUM_LABELS: Record<string, string> = { off: 'Kapalı', required: 'Zorunlu', open: 'Herkese açık', allowlist: 'Yalnızca davetliler' }

export function formatSettingValue(value: SettingValue | null): string {
  if (value === null) return '—'
  if (typeof value === 'boolean') return value ? 'Açık' : 'Kapalı'
  if (typeof value === 'string') return ENUM_LABELS[value] ?? value
  return String(value)
}

const titleOf = (setting: AdminSetting) => SETTING_LABELS[setting.key]?.title ?? setting.key
const isOff = (value: SettingValue) => value === false || value === 'off'

interface PendingChange {
  setting: AdminSetting
  value: SettingValue | null
}

/** Değişiklikten sonra geçerli olacak değer (`null` = ortam değerine dönüş). */
const nextValue = ({ setting, value }: PendingChange): SettingValue => value ?? setting.envValue
/** Çalışan bir özelliği kapatan değişiklik: onay düğmesi kırmızı olur. */
const turnsOff = (change: PendingChange) => isOff(nextValue(change)) && !isOff(change.setting.value)

function SettingControl({ setting, onChange }: { setting: AdminSetting; onChange: (value: SettingValue) => void }) {
  const [draft, setDraft] = useState(String(setting.value))
  const id = `setting-${setting.key}`
  const title = titleOf(setting)
  // Önkoşulu eksik özellik açılamaz (sunucu da 409 verir); kapatmak her zaman serbesttir.
  const blocked = setting.blockers.length > 0

  if (setting.kind === 'boolean') {
    const on = setting.value === true
    return (
      <button type="button" role="switch" aria-checked={on} aria-label={title} className="switch" disabled={!on && blocked} onClick={() => onChange(!on)} data-testid={`${id}-toggle`}>
        <span>{on ? 'Açık' : 'Kapalı'}</span>
        <span className="switch-track" aria-hidden="true">
          <span className="switch-thumb" />
        </span>
      </button>
    )
  }

  if (setting.kind === 'enum') {
    return (
      <div className="segmented" role="group" aria-label={title}>
        {(setting.values ?? []).map((v) => {
          const active = v === setting.value
          return (
            <button key={v} type="button" aria-pressed={active} className={active ? 'active' : ''} disabled={!active && !isOff(v) && blocked} onClick={() => (active ? undefined : onChange(v))} data-testid={`${id}-${v}`}>
              {formatSettingValue(v)}
            </button>
          )
        })}
      </div>
    )
  }

  const n = Number(draft)
  const valid = draft.trim() !== '' && Number.isInteger(n) && n >= (setting.min ?? -Infinity) && n <= (setting.max ?? Infinity)
  return (
    <form
      className="setting-number"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (valid && n !== setting.value) onChange(n)
      }}
    >
      <label htmlFor={`${id}-input`} className="sr-only">
        {title}: yeni değer
      </label>
      <input id={`${id}-input`} type="number" inputMode="numeric" min={setting.min} max={setting.max} value={draft} onChange={(e) => setDraft(e.target.value)} aria-invalid={valid ? undefined : true} />
      <button type="submit" className="btn" disabled={!valid || n === setting.value}>
        Kaydet
      </button>
    </form>
  )
}

function SettingRow({ setting, onChange }: { setting: AdminSetting; onChange: (value: SettingValue | null) => void }) {
  const id = `setting-${setting.key}`
  const help = SETTING_LABELS[setting.key]?.help
  return (
    <section className="setting" aria-labelledby={`${id}-title`}>
      <div className={setting.kind === 'boolean' ? 'setting-row setting-row-switch' : 'setting-row'}>
        <div className="setting-text">
          <h3 id={`${id}-title`}>{titleOf(setting)}</h3>
          {help ? <p className="muted small">{help}</p> : null}
        </div>
        <SettingControl setting={setting} onChange={onChange} />
      </div>
      {setting.blockers.length ? (
        <div className="notice notice-warn small" role="note">
          <strong>{isOff(setting.value) ? 'Açılamaz: önkoşullar eksik' : 'Önkoşullar eksik'}</strong>
          <ul className="plain-list">
            {setting.blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <details className="setting-more">
        <summary>Ayrıntı</summary>
        <dl className="kv">
          <div>
            <dt>Kaynak</dt>
            <dd>{setting.override !== null ? <span className="badge badge-warn">panelden</span> : <span className="badge badge-neutral">ortamdan</span>}</dd>
          </div>
          <div>
            <dt>Ortam değeri</dt>
            <dd>{formatSettingValue(setting.envValue)}</dd>
          </div>
          {setting.updatedAt ? (
            <div>
              <dt>Son değişiklik</dt>
              <dd>{formatDateTime(setting.updatedAt)}</dd>
            </div>
          ) : null}
        </dl>
        {setting.notes.map((n) => (
          <p key={n} className="muted small">
            {n}
          </p>
        ))}
        {setting.override !== null ? (
          <button type="button" className="btn btn-small" onClick={() => onChange(null)} data-testid={`${id}-reset`}>
            <Ico as={ArrowCounterClockwiseIcon} />
            Ortam değerine dön
          </button>
        ) : null}
      </details>
    </section>
  )
}

/** Onay penceresinin metni: ne değişiyor, bilinmesi gerekenler; satışı kapatmada ayrıca "anladım" kutusu. */
function ChangeSummary({ change, acknowledged, onAcknowledge }: { change: PendingChange; acknowledged: boolean; onAcknowledge: (value: boolean) => void }) {
  const { setting, value } = change
  return (
    <>
      <p>
        <strong>{titleOf(setting)}</strong>: {formatSettingValue(setting.value)} → {value === null ? `ortam değeri (${formatSettingValue(setting.envValue)})` : formatSettingValue(value)}.
        Değişiklik tüm kullanıcıları etkiler.
      </p>
      {setting.notes.length ? (
        <ul className="dialog-list small">
          {setting.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null}
      {needsAcknowledgement(change) ? (
        <>
          <p>
            <strong>Satın alma ekranları TÜM kullanıcılar için gizlenir</strong> ve yeni ücretsiz deneme başlatılamaz. Mevcut aboneler ile süresi dolmamış geçiş, deneme ve
            yönetici hakları etkilenmez; mağaza yenilemeleri, iptaller ve iadeler işlenmeye devam eder.
          </p>
          <label className="choice">
            <input type="checkbox" checked={acknowledged} onChange={(e) => onAcknowledge(e.target.checked)} />
            Satın alma ekranlarının tüm kullanıcılar için gizleneceğini anladım.
          </label>
        </>
      ) : null}
    </>
  )
}

/** Geliri durduran tek ayar: Premium satışını kapatmak. "Anladım" işaretlenmeden onaylanamaz. */
function needsAcknowledgement(change: PendingChange): boolean {
  return change.setting.key === 'paywall_enabled' && turnsOff(change)
}

function confirmTitle({ setting, value }: PendingChange): string {
  if (typeof value !== 'boolean') return 'Ayar değişsin mi?'
  return `${titleOf(setting)} ${value ? 'açılsın' : 'kapatılsın'} mı?`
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
        <div className="field">
          <label htmlFor="allow-email">E-posta</label>
          <input id="allow-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="allow-note">Not (isteğe bağlı)</label>
          <input id="allow-note" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
        </div>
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
        <table className="table responsive">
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
                <td data-label="E-posta" className="mono">
                  {row.email}
                </td>
                <td data-label="Not">{row.note ?? '—'}</td>
                <td data-label="Ekleyen">{row.addedBy}</td>
                <td data-label="Tarih">{formatDateTime(row.createdAt)}</td>
                <td data-label="Eylem">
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
 * (2026-12-22) Ayarlar gruplu; Premium satışı da yalnızca buradan yönetilir (Sayaçlar'daki ikinci anahtar kalktı).
 */
export function SettingsPage() {
  useDocumentTitle('Ayarlar')
  const api = useApi()
  const { data, error, loading, reload } = useLoad((signal) => api.settings({ signal }), [api])
  const [acknowledged, setAcknowledged] = useState(false)
  const change = useConfirmFlow<PendingChange>(async ({ setting, value }) => {
    await api.putSetting(setting.key, value)
    reload()
  })
  const pending = change.pending
  const ask = (next: PendingChange) => {
    setAcknowledged(false)
    change.ask(next)
  }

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
        <div aria-busy={loading}>
          {groupSettings(data).map((group) => (
            <section key={group.id} className="card settings-group" aria-labelledby={`settings-${group.id}`}>
              <h2 id={`settings-${group.id}`}>{group.title}</h2>
              {group.items.map((setting) => (
                <SettingRow key={`${setting.key}:${String(setting.value)}`} setting={setting} onChange={(value) => ask({ setting, value })} />
              ))}
            </section>
          ))}
        </div>
      ) : null}
      {data ? <AllowlistSection active={data.find((s) => s.key === 'signup_mode')?.value === 'allowlist'} /> : null}
      <ConfirmDialog
        open={pending !== null}
        title={pending ? confirmTitle(pending) : ''}
        confirmLabel={typeof pending?.value === 'boolean' ? (pending.value ? 'Aç' : 'Kapat') : 'Değiştir'}
        tone={pending && turnsOff(pending) ? 'danger' : 'primary'}
        undoNote="Aynı sayfadan geri alınabilir."
        confirmDisabled={pending !== null && needsAcknowledgement(pending) && !acknowledged}
        busy={change.busy}
        error={change.error}
        onConfirm={change.confirm}
        onCancel={change.cancel}
      >
        {pending ? <ChangeSummary change={pending} acknowledged={acknowledged} onAcknowledge={setAcknowledged} /> : null}
      </ConfirmDialog>
    </>
  )
}

import { ArrowCounterClockwiseIcon, CrownIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import type { AdminPremiumGrant, AdminSubscriptionRow, AdminUserPremium } from '../api/types'
import { useApi } from '../lib/auth'
import { formatDateTime, formatNumber } from '../lib/format'
import { planLabel, premiumSourceLabel, productLabel, storeEnvironmentLabel, storeLabel, subscriptionStatusLabel } from '../lib/labels'
import {
  ADMIN_PREMIUM_MAX_HOURS,
  PREMIUM_PRESETS,
  buildGrantRequest,
  grantState,
  hasRevocableAdminPremium,
  subscriptionDisplayStatus,
  type GrantDraft,
  type GrantMode,
  type GrantRequest,
} from '../lib/premium'
import { useConfirmFlow } from '../lib/useConfirmFlow'
import { ConfirmDialog } from './ConfirmDialog'
import { Badge, Empty, SuccessNotice } from './feedback'
import { Ico } from './Ico'

export interface UserPremiumSectionProps {
  userId: string
  displayName: string | null
  /** `GET /admin/v1/users/{id}` › `premium`; eski sunucuda yoktur (bölüm yalnızca bilgi verir, eylem göstermez). */
  premium: AdminUserPremium | undefined
  /** Ver/geri al başarılı olunca ayrıntıyı yeniden yükle (özet plan + bu bölüm). */
  onChanged: () => void
}

const INITIAL_DRAFT: GrantDraft = { mode: 'd30', hours: '', until: '' }

/**
 * Kullanıcı ayrıntısındaki Premium bölümü: hesaplanmış hak (uygulamanın gördüğüyle aynı), mağaza abonelikleri, sunucu hakları
 * (deneme/geçiş/yönetici) ve yönetici eylemleri. "Geri al" YALNIZCA yönetici hakkını bitirir; mağaza aboneliği, geçiş ve deneme kalır.
 */
export function UserPremiumSection({ userId, displayName, premium, onChanged }: UserPremiumSectionProps) {
  const api = useApi()
  const name = displayName ?? 'Kullanıcı'
  const [draft, setDraft] = useState<GrantDraft>(INITIAL_DRAFT)
  const [fieldError, setFieldError] = useState<{ field: 'hours' | 'until'; error: string } | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const grantFlow = useConfirmFlow<GrantRequest>(async (request) => {
    const result = await api.grantPremium(userId, request.body)
    const latest = result?.grants?.find((g) => g.source === 'admin' && !g.revokedAt)
    setMessage(latest ? `Premium verildi (bitiş: ${formatDateTime(latest.endsAt)}).` : 'Premium verildi.')
    setDraft(INITIAL_DRAFT)
    onChanged()
  })

  const revokeFlow = useConfirmFlow<'revoke'>(async () => {
    const result = await api.revokePremium(userId)
    const e = result?.entitlements
    let text =
      e?.plan === 'member'
        ? `Yönetici hakları geri alındı. Kullanıcı başka bir kaynaktan (${premiumSourceLabel(e.source)}) Premium olmaya devam ediyor.`
        : 'Yönetici hakları geri alındı; kullanıcı artık ücretsiz planda.'
    const deadline = e?.overLimit?.deadline ?? result?.overLimit?.deadline
    if (deadline) text += ` Buddy seçimi başladı (son tarih: ${formatDateTime(deadline)}).`
    setMessage(text)
    onChanged()
  })

  const setMode = (mode: GrantMode) => {
    setDraft((d) => ({ ...d, mode }))
    setFieldError(null)
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    setMessage(null)
    const result = buildGrantRequest(draft)
    if (!result.ok) {
      setFieldError({ field: result.field, error: result.error })
      return
    }
    setFieldError(null)
    grantFlow.ask(result.request)
  }

  const pendingGrant = grantFlow.pending

  return (
    <section className="card" aria-labelledby="premium-h">
      <h2 id="premium-h">
        <Ico as={CrownIcon} size={20} />
        Premium
      </h2>
      {message ? <SuccessNotice>{message}</SuccessNotice> : null}

      {!premium ? (
        <Empty>Sunucu Premium bilgisini göndermedi (API sürümü eski olabilir); Premium eylemleri gösterilmiyor.</Empty>
      ) : (
        <>
          <EntitlementsView premium={premium} />

          <h3 className="subhead">Mağaza abonelikleri</h3>
          {premium.subscriptions.length === 0 ? <Empty>Abonelik kaydı yok.</Empty> : <SubscriptionTable rows={premium.subscriptions} />}

          <h3 className="subhead">Sunucu hakları (deneme, günlük geçiş, yönetici)</h3>
          {premium.grants.length === 0 ? <Empty>Hak kaydı yok.</Empty> : <GrantTable rows={premium.grants} />}

          <div className="premium-actions">
            <form className="subcard" onSubmit={onSubmit} noValidate aria-labelledby="premium-grant-h">
              <h3 id="premium-grant-h" className="subhead">
                Premium ver
              </h3>
              <p className="muted small">
                Yönetici hakkı hemen başlar ve denetim izine yazılır (en çok {formatNumber(ADMIN_PREMIUM_MAX_HOURS)} saat = 366 gün). Süreler toplanmaz: kullanıcının en geç
                biten hakkı geçerlidir.
              </p>
              <fieldset className="choices">
                <legend>Süre</legend>
                <div className="choice-list">
                  {PREMIUM_PRESETS.map((preset) => (
                    <label key={preset.id} className="choice">
                      <input type="radio" name="premium-mode" value={preset.id} checked={draft.mode === preset.id} onChange={() => setMode(preset.id)} />
                      {preset.label}
                    </label>
                  ))}
                  <label className="choice">
                    <input type="radio" name="premium-mode" value="hours" checked={draft.mode === 'hours'} onChange={() => setMode('hours')} />
                    Özel süre (saat)
                  </label>
                  <label className="choice">
                    <input type="radio" name="premium-mode" value="until" checked={draft.mode === 'until'} onChange={() => setMode('until')} />
                    Bitiş tarihine kadar
                  </label>
                </div>
              </fieldset>
              {draft.mode === 'hours' ? (
                <div className="field">
                  <label htmlFor="premium-hours">Saat (1–{ADMIN_PREMIUM_MAX_HOURS})</label>
                  <input
                    id="premium-hours"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={draft.hours}
                    onChange={(e) => setDraft((d) => ({ ...d, hours: e.target.value }))}
                    aria-invalid={fieldError?.field === 'hours'}
                    aria-describedby={fieldError?.field === 'hours' ? 'premium-grant-error' : undefined}
                  />
                </div>
              ) : null}
              {draft.mode === 'until' ? (
                <div className="field">
                  <label htmlFor="premium-until">Bitiş (bu bilgisayarın saat dilimiyle)</label>
                  <input
                    id="premium-until"
                    type="datetime-local"
                    value={draft.until}
                    onChange={(e) => setDraft((d) => ({ ...d, until: e.target.value }))}
                    aria-invalid={fieldError?.field === 'until'}
                    aria-describedby={fieldError?.field === 'until' ? 'premium-grant-error' : undefined}
                  />
                </div>
              ) : null}
              {fieldError ? (
                <p id="premium-grant-error" className="field-error" role="alert">
                  {fieldError.error}
                </p>
              ) : null}
              <div className="actions">
                <button type="submit" className="btn btn-primary">
                  <Ico as={CrownIcon} />
                  Premium ver
                </button>
              </div>
            </form>

            <RevokeBlock premium={premium} onAsk={() => {
              setMessage(null)
              revokeFlow.ask('revoke')
            }} />
          </div>
        </>
      )}

      <ConfirmDialog
        open={pendingGrant !== null}
        title="Premium verilsin mi?"
        confirmLabel="Premium ver"
        tone="primary"
        undoNote={'Geri alınabilir: "Admin Premium\'unu geri al" yönetici hakkını hemen bitirir.'}
        busy={grantFlow.busy}
        error={grantFlow.error}
        onConfirm={() => void grantFlow.confirm()}
        onCancel={grantFlow.cancel}
      >
        {pendingGrant ? (
          <>
            <p>
              {name} adlı kullanıcıya {pendingGrant.label} yönetici Premium&apos;u verilir; hak hemen başlar (sınırsız buddy, Premium rozeti ve yapay zekâ
              özellikleri: günde daha fazla öğün tahmini ve vücut tipi analizi; bunlar kullanıcının ayrıca vereceği açık rızayla çalışır ve sunucu bayrakları açıksa görünür).
            </p>
            <p>
              Bitiş: <strong>{formatDateTime(pendingGrant.endsAt.toISOString())}</strong>
              {'hours' in pendingGrant.body ? ' (yaklaşık; sunucu saatine göre kesinleşir)' : ''}.
            </p>
            <p>Mağaza aboneliğine dokunulmaz; işlem denetim izine yazılır.</p>
          </>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={revokeFlow.pending !== null}
        title="Yönetici Premium'u geri alınsın mı?"
        confirmLabel="Admin Premium'unu geri al"
        undoNote="Geri alınan hak geri gelmez; gerekirse yeniden Premium verebilirsin."
        busy={revokeFlow.busy}
        error={revokeFlow.error}
        onConfirm={() => void revokeFlow.confirm()}
        onCancel={revokeFlow.cancel}
      >
        <p>{name} adlı kullanıcının süresi dolmamış tüm yönetici Premium hakları hemen sona erer (elle tanınmış eski üyelik de ücretsize döner).</p>
        <p>
          <strong>Mağaza aboneliği (App Store / Google Play), satın alınmış günlük geçiş ve ücretsiz deneme geri ALINMAZ;</strong> bunlardan biri sürüyorsa kullanıcı Premium
          kalır. İade ve iptal yalnızca mağazadan yapılır.
        </p>
        <p>Premium biterse ve buddy sayısı ücretsiz sınırı aşıyorsa kullanıcıya hangi buddy&apos;lerin kalacağını seçmesi için süre tanınır; süre dolunca sunucu otomatik seçer.</p>
      </ConfirmDialog>
    </section>
  )
}

function RevokeBlock({ premium, onAsk }: { premium: AdminUserPremium; onAsk: () => void }) {
  const revocable = hasRevocableAdminPremium(premium)
  return (
    <div className="subcard">
      <h3 className="subhead">Admin Premium&apos;unu geri al</h3>
      <p className="muted small">
        Yalnızca süresi dolmamış YÖNETİCİ haklarını (ve elle tanınmış eski üyeliği) bitirir. Mağaza aboneliği, satın alınmış günlük geçiş ve ücretsiz deneme geri
        alınmaz; iade yalnızca App Store / Google Play üzerinden yapılır.
      </p>
      {revocable ? null : <p className="muted small">Geri alınacak etkin yönetici hakkı yok.</p>}
      <div className="actions">
        <button type="button" className="btn btn-danger" onClick={onAsk} disabled={!revocable}>
          <Ico as={ArrowCounterClockwiseIcon} />
          Admin Premium&apos;unu geri al
        </button>
      </div>
    </div>
  )
}

function ProductName({ id }: { id: string | null }) {
  if (!id) return <>—</>
  const label = productLabel(id)
  return (
    <>
      {label ? `${label} ` : null}
      <code>{id}</code>
    </>
  )
}

function EnvironmentBadge({ value }: { value: string | null }) {
  if (!value) return <>—</>
  return <Badge tone={value === 'sandbox' ? 'warn' : 'neutral'}>{storeEnvironmentLabel(value)}</Badge>
}

function EntitlementsView({ premium }: { premium: AdminUserPremium }) {
  const e = premium.entitlements
  const member = e.plan === 'member'
  const deadline = e.overLimit?.deadline ?? premium.overLimit?.deadline ?? null
  return (
    <>
      <p className="muted small">Uygulamanın bu kullanıcıya gösterdiği hesaplanmış hak (en geç biten etkin kaynak).</p>
      <dl className="kv">
        <div>
          <dt>Plan</dt>
          <dd>
            <Badge tone={member ? 'ok' : 'neutral'}>{planLabel(e.plan)}</Badge>
          </dd>
        </div>
        <div>
          <dt>Kaynak</dt>
          <dd>{premiumSourceLabel(e.source)}</dd>
        </div>
        <div>
          <dt>Durum</dt>
          <dd>{subscriptionStatusLabel(e.status)}</dd>
        </div>
        <div>
          <dt>Bitiş</dt>
          <dd>{e.endsAt ? formatDateTime(e.endsAt) : member ? 'Bitiş yok' : '—'}</dd>
        </div>
        <div>
          <dt>Otomatik yenileme</dt>
          <dd>{e.willRenew === null ? '—' : e.willRenew ? 'Açık' : 'Kapalı'}</dd>
        </div>
        <div>
          <dt>Mağaza</dt>
          <dd>{storeLabel(e.store)}</dd>
        </div>
        <div>
          <dt>Ürün</dt>
          <dd>
            <ProductName id={e.productId} />
          </dd>
        </div>
        <div>
          <dt>Buddy kullanımı</dt>
          <dd>
            {formatNumber(e.matchSlotsUsed)} / {e.matchLimit === null ? 'sınırsız' : formatNumber(e.matchLimit)}
          </dd>
        </div>
        <div>
          <dt>Ücretsiz deneme</dt>
          <dd>{e.trial.available ? `Kullanılabilir (${formatNumber(e.trial.hours)} saat)` : 'Kullanılamaz (kullanıldı ya da şu an Premium)'}</dd>
        </div>
        <div>
          <dt>Buddy seçimi son tarihi</dt>
          <dd>{deadline ? formatDateTime(deadline) : '—'}</dd>
        </div>
      </dl>
      {deadline ? (
        <div className="notice notice-warn">
          <strong>Buddy seçimi bekliyor.</strong>
          <span>
            {e.overLimit ? `${formatNumber(e.overLimit.activeCount)} aktif buddy var, ${formatNumber(e.overLimit.keep)} tanesi kalabilir. ` : null}
            Son tarih {formatDateTime(deadline)}
            {premium.overLimit ? ` (başladı: ${formatDateTime(premium.overLimit.startedAt)})` : ''}. Süre dolarsa sunucu en son etkileşim kurulan buddy&apos;leri tutar,
            diğerlerini bitirir.
          </span>
        </div>
      ) : null}
    </>
  )
}

function SubscriptionTable({ rows }: { rows: AdminSubscriptionRow[] }) {
  return (
    <table className="table responsive">
      <caption className="sr-only">Mağaza abonelikleri</caption>
      <thead>
        <tr>
          <th scope="col">Mağaza</th>
          <th scope="col">Durum</th>
          <th scope="col">Ürün</th>
          <th scope="col">Ortam</th>
          <th scope="col">Başlangıç</th>
          <th scope="col">Bitiş</th>
          <th scope="col">Güncellendi</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const status = subscriptionDisplayStatus(row)
          return (
            <tr key={`${row.provider}-${row.startedAt}-${index}`}>
              <td data-label="Mağaza">{storeLabel(row.provider)}</td>
              <td data-label="Durum">
                <Badge tone={status === 'active' ? 'ok' : status === 'grace' ? 'warn' : 'neutral'}>{subscriptionStatusLabel(status)}</Badge>
                {/* Ham kayıt farklıysa (bitişi geçmiş ama EXPIRATION gelmemiş) destek için ayrıca yazılır. */}
                {status !== row.status ? (
                  <span className="muted small">
                    {' '}
                    (kayıtta <code>{row.status}</code>)
                  </span>
                ) : null}
              </td>
              <td data-label="Ürün">
                <ProductName id={row.productId} />
              </td>
              <td data-label="Ortam">
                <EnvironmentBadge value={row.environment} />
              </td>
              <td data-label="Başlangıç">{formatDateTime(row.startedAt)}</td>
              <td data-label="Bitiş">{formatDateTime(row.endsAt)}</td>
              <td data-label="Güncellendi">{formatDateTime(row.updatedAt)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function GrantStatus({ grant }: { grant: AdminPremiumGrant }) {
  const state = grantState(grant)
  if (state === 'revoked') return <Badge tone="neutral">{`Geri alındı · ${formatDateTime(grant.revokedAt)}`}</Badge>
  if (state === 'ended') return <Badge tone="neutral">Süresi doldu</Badge>
  if (state === 'scheduled') return <Badge tone="warn">Başlamadı</Badge>
  return <Badge tone="ok">Etkin</Badge>
}

function grantedByText(grant: AdminPremiumGrant) {
  if (grant.source === 'admin') return grant.grantedBy ? <code>{grant.grantedBy}</code> : '—'
  if (grant.source === 'trial') return 'Kullanıcı (uygulamadan)'
  if (grant.source === 'pass') return 'Mağaza satın alması'
  return '—'
}

function GrantTable({ rows }: { rows: AdminPremiumGrant[] }) {
  return (
    <table className="table responsive">
      <caption className="sr-only">Sunucu hakları</caption>
      <thead>
        <tr>
          <th scope="col">Tür</th>
          <th scope="col">Başlangıç</th>
          <th scope="col">Bitiş</th>
          <th scope="col">Durum</th>
          <th scope="col">Ürün / ortam</th>
          <th scope="col">Veren</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((grant) => (
          <tr key={grant.id}>
            <td data-label="Tür">{premiumSourceLabel(grant.source)}</td>
            <td data-label="Başlangıç">{formatDateTime(grant.startsAt)}</td>
            <td data-label="Bitiş">{formatDateTime(grant.endsAt)}</td>
            <td data-label="Durum">
              <GrantStatus grant={grant} />
            </td>
            <td data-label="Ürün / ortam">
              {grant.productId || grant.environment ? (
                <>
                  <ProductName id={grant.productId} /> <EnvironmentBadge value={grant.environment} />
                </>
              ) : (
                '—'
              )}
            </td>
            <td data-label="Veren">{grantedByText(grant)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

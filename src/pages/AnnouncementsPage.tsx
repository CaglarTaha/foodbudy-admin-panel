import { ArrowsClockwiseIcon, MegaphoneSimpleIcon, XCircleIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Ico } from '../components/Ico'
import { Empty, ErrorNotice, Loading, PageHeader, SuccessNotice } from '../components/feedback'
import { useApi } from '../lib/auth'
import { formatDateTime, formatNumber } from '../lib/format'
import { useConfirmFlow } from '../lib/useConfirmFlow'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useLoad } from '../lib/useLoad'
import type { AdminAnnouncement } from '../api/types'

export const TITLE_MAX = 80
export const BODY_MAX = 240

const STATUS: Record<AdminAnnouncement['status'], { label: string; tone: string }> = {
  queued: { label: 'Sırada', tone: 'badge-warn' },
  sending: { label: 'Gönderiliyor', tone: 'badge-warn' },
  done: { label: 'Gönderildi', tone: 'badge-ok' },
  cancelled: { label: 'İptal edildi', tone: 'badge-neutral' },
}

interface Draft {
  titleTr: string
  bodyTr: string
  titleEn: string
  bodyEn: string
}

const EMPTY: Draft = { titleTr: '', bodyTr: '', titleEn: '', bodyEn: '' }

export function draftValid(d: Draft): boolean {
  const ok = (v: string, max: number) => v.trim().length > 0 && v.length <= max
  return ok(d.titleTr, TITLE_MAX) && ok(d.titleEn, TITLE_MAX) && ok(d.bodyTr, BODY_MAX) && ok(d.bodyEn, BODY_MAX)
}

function Field({ id, label, value, max, multiline, onChange }: { id: string; label: string; value: string; max: number; multiline?: boolean; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea id={id} value={value} maxLength={max} rows={3} aria-describedby={`${id}-count`} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} value={value} maxLength={max} aria-describedby={`${id}-count`} onChange={(e) => onChange(e.target.value)} />
      )}
      <span id={`${id}-count`} className="muted small">
        {value.length}/{max} karakter
      </span>
    </div>
  )
}

/**
 * (2026-12-15) Herkese duyuru bildirimi (yalnızca sahip; sözleşme §8.6.x). Cihazı olan, askıda olmayan ve "Foodbudy duyuruları"nı kapatmamış
 * herkese kendi dilinde push gider; gönderim dakikada bir parça olarak arka planda yürür. 24 saatte en çok bir duyuru (iptal edilen sayılmaz).
 * Kampanya/pazarlama için DEĞİL: yalnızca ürün duyurusu (yeni özellik, önemli değişiklik).
 */
export function AnnouncementsPage() {
  useDocumentTitle('Duyurular')
  const api = useApi()
  const { data, error, loading, reload } = useLoad((signal) => api.announcements({ signal }), [api])
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [sent, setSent] = useState(false)
  const send = useConfirmFlow<Draft>(async (d) => {
    await api.createAnnouncement({ titleTr: d.titleTr.trim(), bodyTr: d.bodyTr.trim(), titleEn: d.titleEn.trim(), bodyEn: d.bodyEn.trim() })
    setDraft(EMPTY)
    setSent(true)
    reload()
  })
  const cancel = useConfirmFlow<AdminAnnouncement>(async (a) => {
    await api.cancelAnnouncement(a.id)
    reload()
  })
  const set = (key: keyof Draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (draftValid(draft)) {
      setSent(false)
      send.ask(draft)
    }
  }

  return (
    <>
      <PageHeader title="Duyurular">
        <button type="button" className="btn btn-small" onClick={reload} disabled={loading}>
          <Ico as={ArrowsClockwiseIcon} />
          Yenile
        </button>
      </PageHeader>
      <p className="muted">
        Duyuru, bildirimlere izin veren ve "Foodbudy duyuruları"nı kapatmamış herkese telefon bildirimi olarak gider. 24 saatte en çok bir duyuru gönderilebilir.
        Kampanya mesajları için kullanma.
      </p>
      {sent ? <SuccessNotice>Duyuru sıraya alındı; gönderim birkaç dakika içinde başlar.</SuccessNotice> : null}

      <form className="card form section-gap" onSubmit={submit} noValidate aria-labelledby="new-ann-title">
        <h2 id="new-ann-title">
          <Ico as={MegaphoneSimpleIcon} size={20} />
          Yeni duyuru
        </h2>
        <div className="form-columns">
          <div className="form">
            <h3>Türkçe</h3>
            <Field id="ann-title-tr" label="Başlık" value={draft.titleTr} max={TITLE_MAX} onChange={set('titleTr')} />
            <Field id="ann-body-tr" label="Metin" value={draft.bodyTr} max={BODY_MAX} multiline onChange={set('bodyTr')} />
          </div>
          <div className="form">
            <h3>İngilizce</h3>
            <Field id="ann-title-en" label="Title" value={draft.titleEn} max={TITLE_MAX} onChange={set('titleEn')} />
            <Field id="ann-body-en" label="Body" value={draft.bodyEn} max={BODY_MAX} multiline onChange={set('bodyEn')} />
          </div>
        </div>
        <button type="submit" className="btn btn-primary" disabled={!draftValid(draft)}>
          Gönder…
        </button>
      </form>

      {error ? <ErrorNotice error={error} onRetry={reload} title="Duyurular yüklenemedi" /> : null}
      {!data && loading ? <Loading /> : null}
      {data && !data.length ? <Empty>Henüz duyuru gönderilmedi.</Empty> : null}
      {data?.length ? (
        <table className="table responsive section-gap">
          <thead>
            <tr>
              <th scope="col">Başlık</th>
              <th scope="col">Durum</th>
              <th scope="col">Alıcı / ulaşan</th>
              <th scope="col">Oluşturan</th>
              <th scope="col">Tarih</th>
              <th scope="col">
                <span className="sr-only">Eylem</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((a) => (
              <tr key={a.id}>
                <td data-label="Başlık">
                  <div>
                    <strong>{a.titleTr}</strong>
                    <div className="muted small">{a.bodyTr}</div>
                  </div>
                </td>
                <td data-label="Durum">
                  <span className={`badge ${STATUS[a.status].tone}`}>{STATUS[a.status].label}</span>
                </td>
                <td data-label="Alıcı / ulaşan">{`${formatNumber(a.recipients)} / ${formatNumber(a.delivered)}`}</td>
                <td data-label="Oluşturan">{a.createdBy}</td>
                <td data-label="Tarih">{formatDateTime(a.createdAt)}</td>
                <td data-label="Eylem">
                  {a.status === 'queued' || a.status === 'sending' ? (
                    <button type="button" className="btn btn-small btn-danger" onClick={() => cancel.ask(a)}>
                      <Ico as={XCircleIcon} />
                      Durdur
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <ConfirmDialog
        open={send.pending !== null}
        title="Duyuru herkese gönderilsin mi?"
        confirmLabel="Gönder"
        tone="primary"
        undoNote="Gönderim sürerken durdurulabilir; ulaşan bildirimler geri alınamaz."
        busy={send.busy}
        error={send.error}
        onConfirm={send.confirm}
        onCancel={send.cancel}
      >
        {send.pending ? (
          <>
            <strong>{send.pending.titleTr}</strong> — {send.pending.bodyTr}
          </>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={cancel.pending !== null}
        title="Gönderim durdurulsun mu?"
        confirmLabel="Durdur"
        undoNote="Henüz ulaşmamış alıcılara gönderilmez; durdurulan duyuru yeniden başlatılamaz."
        busy={cancel.busy}
        error={cancel.error}
        onConfirm={cancel.confirm}
        onCancel={cancel.cancel}
      >
        {cancel.pending?.titleTr}
      </ConfirmDialog>
    </>
  )
}

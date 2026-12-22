import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface ConfirmDialogProps {
  open: boolean
  title: string
  /** NE OLACAK: somut, kısa açıklama. */
  children: ReactNode
  /** Eylem geri alınabiliyorsa nasıl; verilmezse "Bu işlem geri alınamaz." uyarısı gösterilir. */
  undoNote?: string
  confirmLabel: string
  /** Onay düğmesinin rengi: `danger` (varsayılan) silme, askıya alma, kapatma; `primary` açma, verme, gönderme. */
  tone?: 'danger' | 'primary'
  cancelLabel?: string
  busy?: boolean
  /** Onay düğmesi kapalı (ör. "anladım" kutusu işaretlenmeden herkesi etkileyen eylem onaylanamasın). */
  confirmDisabled?: boolean
  /** Eylem başarısızsa pencerede gösterilen Türkçe metin. */
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}

export const IRREVERSIBLE_TEXT = 'Bu işlem geri alınamaz.'

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Onay penceresi (role=alertdialog, modal): odak İPTAL düğmesinde açılır (yanlışlıkla Enter ile onaylanmasın), Tab pencere
 * içinde döner, Esc ve arka plana tıklama iptal eder, kapanınca odak önceki öğeye döner. Eylem sürerken kapatılamaz.
 */
export function ConfirmDialog({ open, title, children, undoNote, confirmLabel, tone = 'danger', cancelLabel = 'Vazgeç', busy = false, confirmDisabled = false, error, onConfirm, onCancel }: ConfirmDialogProps) {
  const titleId = useId()
  const descId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const root = document.getElementById('root')
    root?.setAttribute('inert', '')
    cancelRef.current?.focus()
    return () => {
      root?.removeAttribute('inert')
      if (previous && previous.isConnected) previous.focus()
    }
  }, [open])

  if (!open) return null

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      if (!busy) onCancel()
      return
    }
    if (event.key !== 'Tab') return
    const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
    if (items.length === 0) return
    const first = items[0]!
    const last = items[items.length - 1]!
    const active = document.activeElement
    if (event.shiftKey && (active === first || !panelRef.current?.contains(active))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (active === last || !panelRef.current?.contains(active))) {
      event.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel()
      }}
    >
      <div ref={panelRef} className="dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descId} onKeyDown={onKeyDown}>
        <h2 id={titleId} className="dialog-title">
          {title}
        </h2>
        <div id={descId} className="dialog-body">
          <div>{children}</div>
          <p className={undoNote ? 'dialog-note' : 'dialog-note dialog-note-danger'}>{undoNote ?? IRREVERSIBLE_TEXT}</p>
          {error ? (
            <p className="dialog-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <div className="dialog-actions">
          <button ref={cancelRef} type="button" className="btn" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" className={`btn btn-${tone}`} onClick={onConfirm} disabled={busy || confirmDisabled} aria-busy={busy}>
            {busy ? 'İşleniyor…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

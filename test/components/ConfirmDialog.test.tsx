import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmDialog, IRREVERSIBLE_TEXT } from '../../src/components/ConfirmDialog'

function Harness(props: { tone?: 'danger' | 'primary'; onConfirm?: () => void; undoNote?: string; busy?: boolean; error?: string | null }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button onClick={() => setOpen(true)}>aç</button>
      <ConfirmDialog
        open={open}
        title="Silinsin mi?"
        confirmLabel="Sil"
        tone={props.tone}
        undoNote={props.undoNote}
        busy={props.busy}
        error={props.error}
        onConfirm={props.onConfirm ?? (() => setOpen(false))}
        onCancel={() => setOpen(false)}
      >
        <p>Fotoğraf depodan silinir.</p>
      </ConfirmDialog>
    </div>
  )
}

describe('ConfirmDialog', () => {
  it('onay düğmesi varsayılan olarak kırmızıdır; açma/gönderme eyleminde yeşil', () => {
    const { unmount } = render(<Harness />)
    fireEvent.click(screen.getByText('aç'))
    expect(screen.getByRole('button', { name: 'Sil' }).className).toBe('btn btn-danger')
    unmount()
    render(<Harness tone="primary" />)
    fireEvent.click(screen.getByText('aç'))
    expect(screen.getByRole('button', { name: 'Sil' }).className).toBe('btn btn-primary')
  })

  it('kapalıyken hiçbir şey çizmez', () => {
    render(<Harness />)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('ne olacağını ve geri alınamaz uyarısını gösterir; erişilebilir ad/açıklama bağlıdır', () => {
    render(<Harness />)
    fireEvent.click(screen.getByText('aç'))
    const dialog = screen.getByRole('alertdialog', { name: 'Silinsin mi?' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy()
    expect(screen.getByText('Fotoğraf depodan silinir.')).toBeTruthy()
    expect(screen.getByText(IRREVERSIBLE_TEXT)).toBeTruthy()
  })

  it('geri alınabilir eylemde "geri alınamaz" yerine açıklanan geri alma notunu gösterir', () => {
    render(<Harness undoNote="Askıyı kaldırarak geri alabilirsin." />)
    fireEvent.click(screen.getByText('aç'))
    expect(screen.getByText('Askıyı kaldırarak geri alabilirsin.')).toBeTruthy()
    expect(screen.queryByText(IRREVERSIBLE_TEXT)).toBeNull()
  })

  it('odak güvenli seçenekte (Vazgeç) açılır; kapanınca açan düğmeye döner', () => {
    render(<Harness />)
    const opener = screen.getByText('aç')
    opener.focus()
    fireEvent.click(opener)
    expect(document.activeElement).toBe(screen.getByText('Vazgeç'))
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('Esc ve arka plana tıklama iptal eder, Sil yalnızca onay düğmesiyle çalışır', () => {
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)
    fireEvent.click(screen.getByText('aç'))
    fireEvent.mouseDown(screen.getByRole('alertdialog').parentElement!)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onConfirm).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('aç'))
    fireEvent.click(screen.getByText('Sil'))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('Tab odağı pencere içinde döndürür', () => {
    render(<Harness />)
    fireEvent.click(screen.getByText('aç'))
    const cancel = screen.getByText('Vazgeç')
    const confirm = screen.getByText('Sil')
    confirm.focus()
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Tab' })
    expect(document.activeElement).toBe(cancel)
    cancel.focus()
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(confirm)
  })

  it('eylem sürerken düğmeler kilitli, Esc/arka plan iptal etmez', () => {
    render(<Harness busy />)
    fireEvent.click(screen.getByText('aç'))
    expect((screen.getByText('Vazgeç') as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByText('İşleniyor…') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' })
    fireEvent.mouseDown(screen.getByRole('alertdialog').parentElement!)
    expect(screen.getByRole('alertdialog')).toBeTruthy()
  })

  it('hata metnini pencerede (role=alert) gösterir', () => {
    render(<Harness error="Kayıt bulunamadı." />)
    fireEvent.click(screen.getByText('aç'))
    expect(screen.getByRole('alert').textContent).toBe('Kayıt bulunamadı.')
  })
})

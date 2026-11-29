import { CopyIcon } from '@phosphor-icons/react'
import { Ico } from './Ico'
import { useRef, useState } from 'react'

export interface CopyableIdProps {
  /** Tam kimlik (kısaltma yok: moderatör bunu "Mesaj kaldır" alanına yapıştırır). */
  value: string
  /** Kimliğin adı, ör. "Mesaj kimliği": düğmenin erişilebilir adında da kullanılır. */
  label: string
}

type CopyState = 'idle' | 'copied' | 'manual'

/**
 * Tam kimliği seçilebilir (tek tıkla seçilen) metin olarak gösterir ve panoya kopyalama düğmesi sunar. Pano erişimi yoksa
 * (güvenli olmayan bağlam, izin reddi) kimlik seçilir ve elle kopyalama yönergesi duyurulur. Durum `role="status"` ile duyurulur.
 */
export function CopyableId({ value, label }: CopyableIdProps) {
  const [state, setState] = useState<CopyState>('idle')
  const codeRef = useRef<HTMLElement>(null)

  const selectText = () => {
    const node = codeRef.current
    const selection = window.getSelection()
    if (!node || !selection) return
    const range = document.createRange()
    range.selectNodeContents(node)
    selection.removeAllRanges()
    selection.addRange(range)
  }

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('pano yok')
      await navigator.clipboard.writeText(value)
      setState('copied')
    } catch {
      selectText()
      setState('manual')
    }
  }

  return (
    <div className="id-row">
      <span className="muted small">{label}:</span>
      <code ref={codeRef} className="id-full" onClick={selectText}>
        {value}
      </code>
      <button type="button" className="btn btn-small" onClick={() => void copy()} aria-label={`${label} kopyala`}>
        <Ico as={CopyIcon} />
        Kopyala
      </button>
      <span role="status" className="small muted">
        {state === 'copied' ? 'Kopyalandı.' : state === 'manual' ? 'Otomatik kopyalanamadı: kimlik seçildi, Ctrl/Cmd+C ile kopyala.' : ''}
      </span>
    </div>
  )
}

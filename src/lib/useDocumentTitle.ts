import { useEffect } from 'react'

const BASE = 'Foodbudy Yönetim'

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · ${BASE}` : BASE
  }, [title])
}

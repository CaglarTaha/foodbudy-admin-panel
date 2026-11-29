/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Yönetici API'sinin kökeni (yol yok). Üretimde varsayılan https://api.foodbudy.com; geliştirmede boş = vekil. */
  readonly VITE_API_BASE?: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}

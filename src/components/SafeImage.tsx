import { useState } from 'react'

export interface SafeImageProps {
  src: string
  alt: string
  width?: number | null
  height?: number | null
  /** Tam boyutu yeni sekmede aç (kısa ömürlü imzalı adres; yönlendiren gönderilmez). */
  linkLabel?: string
}

/** Hata metni: süresi dolmuş imzalı adres en olası neden; sürekli oluyorsa CSP `img-src` / CORP engeli aranır (README "Sorun giderme"). */
export const IMAGE_FAILED_TEXT =
  'Görsel yüklenemedi: bağlantının süresi dolmuş olabilir (sayfayı yenile). Yenilemek işe yaramıyorsa görselin kökeni CSP img-src ya da Cross-Origin-Resource-Policy tarafından engelleniyor olabilir.'

/**
 * Moderatör kapsamlı kısa ömürlü görselleri güvenle gösterir: tembel yükleme, yönlendiren yok, hata/süre dolumunda metin.
 * Satır içi `style` kullanılmaz (CSP `style-src 'self'`); boyutlar CSS sınıflarıyla sınırlanır.
 * Adres değişince (ör. yenilenen imzalı URL) hata durumu sıfırlanır: görsel yeniden yüklenir.
 */
export function SafeImage(props: SafeImageProps) {
  return <SafeImageInner key={props.src} {...props} />
}

function SafeImageInner({ src, alt, width, height, linkLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <span className="img-failed" role="img" aria-label={alt}>
        {IMAGE_FAILED_TEXT}
      </span>
    )
  }
  const img = (
    <img
      className="thumb"
      src={src}
      alt={alt}
      width={width && width > 0 ? width : undefined}
      height={height && height > 0 ? height : undefined}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
  if (!linkLabel) return img
  return (
    <span className="thumb-wrap">
      {img}
      <a className="small" href={src} target="_blank" rel="noopener noreferrer">
        {linkLabel}
      </a>
    </span>
  )
}

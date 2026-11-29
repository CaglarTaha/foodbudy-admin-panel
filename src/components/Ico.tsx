import type { Icon } from '@phosphor-icons/react'

/**
 * Süs amaçlı ikon (Phosphor kütüphanesi; mobil uygulamayla aynı aile). Metin her zaman yanındadır: ikon ekran okuyucudan gizlenir.
 * İkonlar elle SVG çizilmez; yeni ikon gerekirse kütüphaneden içe aktarılır.
 */
export function Ico({ as: Glyph, size = 18 }: { as: Icon; size?: number }) {
  return <Glyph className="ico" size={size} weight="bold" aria-hidden="true" focusable="false" />
}

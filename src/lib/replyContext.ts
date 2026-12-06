// Yorum yanıtı bağlamı (2026-12-06, YAN; foodbudy-backend docs/api-contract.md §6.4, §8.6). Yanıt yeni bir şikayet hedef türü
// DEĞİLDİR: `comment` (öğün) ve `explore_comment` (Keşfet) içeriklerinde `parentId` doluysa şikayet edilen yorum bir yanıttır.
import type { AdminReport, ReportContent } from '../api/types'

/** Yanıt alabilen (ve yanıtı şikayet edilebilen) içerik türleri. */
const REPLYABLE_TYPES = new Set(['comment', 'explore_comment'])

/** Yanıtlanan yorumun durumu: alıntılı (canlı ya da kaldırılmış) / silinmiş / bilinmiyor (sunucu alıntı alanını göndermedi). */
export type ReplyParent = { kind: 'quoted'; excerpt: string; removed: boolean } | { kind: 'deleted' } | { kind: 'unknown' }

/** Şikayet edilen içerik bir yorum YANITI mı? Eski sunucu `parentId` göndermez → `false` (arayüz eskisi gibi kalır). */
export function isReplyContent(content: ReportContent | null | undefined): content is ReportContent & { parentId: string } {
  return !!content && REPLYABLE_TYPES.has(content.type) && typeof content.parentId === 'string' && content.parentId !== ''
}

/**
 * Sunucu yanıt bağlamını biliyor mu (yeni sunucu: yorum içeriğinde `parentId` alanı VAR, `null` olsa da)? Eski sunucuda yanıt
 * yoktur; bu durumda "yanıtı varsa…" açıklamaları gösterilmez.
 */
export function knowsReplies(content: ReportContent | null | undefined): boolean {
  return !!content && REPLYABLE_TYPES.has(content.type) && content.parentId !== undefined
}

/** Yanıtlanan (kök) yorumun alıntısı. `parentExcerpt: null` = kökün metni yok (silinmiş/temizlenmiş ya da satır yok). */
export function replyParent(content: ReportContent): ReplyParent {
  const excerpt = content.parentExcerpt
  if (typeof excerpt === 'string' && excerpt.trim() !== '') return { kind: 'quoted', excerpt, removed: content.parentRemoved === true }
  if (excerpt === null || excerpt === '') return { kind: 'deleted' }
  return { kind: 'unknown' }
}

/** "İçeriği kaldır" onayında türe göre ne olacağı (ana cümle; sonuna " ve şikayet … kapatılır." eklenir). */
export function removeNote(report: AdminReport, typeLabel: string): string {
  const reply = isReplyContent(report.content)
  if (report.targetType === 'explore_comment') {
    return reply
      ? 'Şikayet edilen Keşfet yanıtı kaldırılır (hiçbir kullanıcıya görünmez; metni şikayet incelemesi için saklanır)'
      : 'Şikayet edilen Keşfet yorumu kaldırılır (hiçbir kullanıcıya görünmez; metni şikayet incelemesi için saklanır)'
  }
  if (report.targetType === 'comment') return reply ? 'Şikayet edilen yanıt silinir' : 'Şikayet edilen yorum silinir'
  return `Şikayet edilen ${typeLabel.toLowerCase()} kaldırılır (metin "[removed]" olur, görsel dosyası silinir)`
}

/**
 * Kaldırmanın yorum dizisine etkisi (yalnızca yanıtları bilen sunucuda). Yanıt: yalnızca kendisi gider; yanıtladığı yorum zaten
 * canlı değilse (`parentRemoved`, yer tutucu) ve bu onun son canlı yanıtıysa yer tutucu da kullanıcılardan kalkar (§6.4 budama:
 * öğünde kök satırı silinir; Keşfet'te kaldırılan yanıt kanıt olarak kaldığından kök satırı durur ama listede çizilmez).
 * Üst düzey yorum: yanıtı varsa satır "Bu yorum silindi" yer tutucusu olarak kalır, yanıtlar yerinde durur.
 */
export function threadNote(report: AdminReport): string | null {
  const content = report.content
  if (!knowsReplies(content)) return null
  if (isReplyContent(content)) {
    if (content.parentRemoved !== true) return 'Bu bir yanıt: yalnızca yanıt kaldırılır; yanıtladığı yorum ve diğer yanıtlar yerinde kalır.'
    return content.type === 'explore_comment'
      ? 'Bu bir yanıt: yalnızca yanıt kaldırılır; diğer yanıtlar yerinde kalır. Yanıtlanan yorum zaten silinmiş ya da kaldırılmış: bu onun son canlı yanıtıysa "Bu yorum silindi" yer tutucusu da kullanıcılardan kalkar.'
      : 'Bu bir yanıt: yalnızca yanıt kaldırılır; diğer yanıtlar yerinde kalır. Yanıtlanan yorum zaten silinmiş: bu onun son yanıtıysa "Bu yorum silindi" yer tutucusu da silinir.'
  }
  return content?.type === 'explore_comment'
    ? 'Yorumun yanıtları varsa yanıtlar kalır; kullanıcılar yorumun yerinde "Bu yorum silindi" yer tutucusunu görür.'
    : 'Yorumun yanıtları varsa yorum "Bu yorum silindi" yer tutucusuna döner (metni temizlenir); yanıtlar kalır.'
}

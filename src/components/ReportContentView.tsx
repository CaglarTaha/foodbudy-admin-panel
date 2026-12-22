import type { AdminReport, ReportContent } from '../api/types'
import { formatDateTime } from '../lib/format'
import { aiFeatureLabel, mealTypeLabel, postStatusLabel, targetTypeLabel } from '../lib/labels'
import { isReplyContent, replyParent } from '../lib/replyContext'
import { CopyableId } from './CopyableId'
import { Badge } from './feedback'
import { SafeImage } from './SafeImage'

/** Tam kimliği gösterilen içerik türleri: moderatör bunları kimlikle kaldırır (İçerik sayfası). */
const IDENTIFIED_TYPES: Record<string, string> = { message: 'Mesaj kimliği', explore_post: 'Gönderi kimliği', explore_comment: 'Yorum kimliği' }

/**
 * Kaldırılmış olsa da inceleme için METNİYLE dönen türler (2026-12-03): şikayetli Keşfet yorumu silinmez, kullanıcılardan gizlenir.
 * Diğer türlerde kaldırılmış içerik yalnızca `{ type, id, removed: true }` döner ("zaten kaldırılmış").
 */
const KEPT_FOR_REVIEW = new Set(['explore_comment'])

/**
 * Yanıtlanan (kök) yorumun bağlamı (2026-12-06, YAN): kısa alıntı ya da "silinmiş" notu. Alıntı kullanıcı metnidir: React
 * kaçışlar, HTML olarak yorumlanmaz.
 */
function ReplyParentView({ content }: { content: ReportContent }) {
  const parent = replyParent(content)
  if (parent.kind === 'deleted') return <p className="small muted reply-parent-missing">Yanıtlanan yorum silinmiş.</p>
  if (parent.kind === 'unknown') return null
  return (
    <figure className="reply-parent">
      <figcaption className="small muted">{parent.removed ? 'Yanıtlanan yorum (kaldırılmış; kullanıcılar metnini görmüyor):' : 'Yanıtlanan yorum:'}</figcaption>
      <blockquote className="reply-quote content-text">{parent.excerpt}</blockquote>
    </figure>
  )
}

/** Şikayet edilen içeriğin özeti. Metinler React tarafından kaçışlanır (HTML olarak yorumlanmaz). */
export function ReportContentView({ report }: { report: AdminReport }) {
  const content = report.content
  if (!content) {
    // Kullanıcı şikayetinde ekli içerik zaten olmaz; "hesap silinmiş olabilir" yalnız hedef gerçekten yoksa söylenir.
    const text =
      report.targetType === 'user' && report.target
        ? 'Kişinin kendisi şikayet edildi; ekli bir içerik yok.'
        : 'İçerik bilgisi yok (hedef hesap silinmiş olabilir).'
    return <p className="muted small">{text}</p>
  }
  // (2026-12-13) Kullanıcı kendi yapay zekâ sonucunu bildirdi: kaldırılacak içerik ve askıya alınacak kişi yoktur.
  if (content.type === 'ai_result') {
    return (
      <div className="content-box">
        <p className="small muted">
          {targetTypeLabel(content.type)} · {aiFeatureLabel(content.feature)}
        </p>
        <p className="small muted">Sonuç ve fotoğraf gizlilik nedeniyle burada gösterilmez. Aynı özellikten sık bildirim geliyorsa özelliği ayarlardan kapatmayı değerlendir.</p>
      </div>
    )
  }
  // Canlı yorumun metni en az 1 karakterdir; boş metin yalnızca temizlenmiş yer tutucuda olur (şema: `deleted_at` → `body = ''`).
  const keptForReview = content.removed === true && KEPT_FOR_REVIEW.has(content.type) && typeof content.body === 'string' && content.body !== ''
  // (2026-12-06, YAN) Silinmiş ama yanıt satırları olduğu için duran Keşfet yorumu (yer tutucu): metni temizlenmiş. Sözleşme
  // `body: null` der; sunucu sütunun değerini (`''`) dönerse de aynı kabul edilir (metinsiz "Kaldırıldı" kartı çizilmez).
  // Satır hiç yoksa sunucu `body` alanını hiç göndermez (`{ type, id, removed: true }`): o durum "zaten kaldırılmış" kalır.
  const textCleared = content.removed === true && KEPT_FOR_REVIEW.has(content.type) && (content.body === null || content.body === '')
  if (content.removed && !keptForReview && !textCleared) {
    return <p className="muted small">{targetTypeLabel(content.type)} zaten kaldırılmış ya da silinmiş.</p>
  }
  const text = content.body ?? content.note ?? null
  const imageUrl = content.imageUrl ?? content.photoUrl ?? null
  const idLabel = IDENTIFIED_TYPES[content.type]
  const fullId = content.id || report.targetId
  // Keşfet yorumunda gönderi ve yazar kimlikleri de (öğün yorumu davranışı değişmez).
  const exploreComment = content.type === 'explore_comment'
  const reply = isReplyContent(content)
  return (
    <div className="content-box">
      <p className="small muted">
        {targetTypeLabel(content.type)}
        {content.mealType ? ` · ${mealTypeLabel(content.mealType)}` : ''}
        {content.status ? ` · ${postStatusLabel(content.status === 'active' ? 'published' : content.status)}` : ''}
        {keptForReview ? ` · ${postStatusLabel('removed')}` : ''}
        {textCleared ? ' · Silindi' : ''}
        {content.createdAt || content.eatenAt ? ` · ${formatDateTime(content.createdAt ?? content.eatenAt)}` : ''}
        {reply ? (
          <>
            {' '}
            <Badge tone="neutral">Yanıt</Badge>
          </>
        ) : null}
      </p>
      {reply ? <ReplyParentView content={content} /> : null}
      {text ? <p className="content-text">{text}</p> : null}
      {keptForReview ? <p className="small muted">Kullanıcılara görünmüyor; şikayet incelemesi için saklanıyor.</p> : null}
      {textCleared ? (
        <p className="small muted">
          Metin temizlendi: yorum silinmiş; satır yanıtları için duruyor. Canlı yanıtı varsa kullanıcılar yerinde &quot;Bu yorum silindi&quot; yer tutucusunu görür.
        </p>
      ) : null}
      {content.caption ? <p className="content-text">{content.caption}</p> : null}
      {imageUrl ? <SafeImage src={imageUrl} alt="Şikayet edilen görsel" width={content.width} height={content.height} linkLabel="Tam boyutu aç" /> : null}
      {idLabel && fullId ? <CopyableId value={fullId} label={idLabel} /> : null}
      {exploreComment && reply ? <CopyableId value={content.parentId} label="Yanıtlanan yorum kimliği" /> : null}
      {exploreComment && content.postId ? <CopyableId value={content.postId} label="Gönderi kimliği" /> : null}
      {exploreComment && content.postId === null ? <p className="small muted">Gönderi silinmiş; yorum şikayet incelemesi için gönderisiz saklanıyor.</p> : null}
      {exploreComment && content.authorId ? <CopyableId value={content.authorId} label="Yazar kimliği" /> : null}
      {exploreComment && content.authorId === null ? <p className="small muted">Yazarın hesabı silinmiş.</p> : null}
    </div>
  )
}

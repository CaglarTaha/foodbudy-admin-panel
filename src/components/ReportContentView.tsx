import type { AdminReport } from '../api/types'
import { formatDateTime } from '../lib/format'
import { mealTypeLabel, postStatusLabel, targetTypeLabel } from '../lib/labels'
import { CopyableId } from './CopyableId'
import { SafeImage } from './SafeImage'

/** Tam kimliği gösterilen içerik türleri: moderatör bunları kimlikle kaldırır (İçerik sayfası). */
const IDENTIFIED_TYPES: Record<string, string> = { message: 'Mesaj kimliği', explore_post: 'Gönderi kimliği' }

/** Şikayet edilen içeriğin özeti. Metinler React tarafından kaçışlanır (HTML olarak yorumlanmaz). */
export function ReportContentView({ report }: { report: AdminReport }) {
  const content = report.content
  if (!content) {
    return <p className="muted small">İçerik bilgisi yok (hedef hesap silinmiş olabilir).</p>
  }
  if (content.removed) {
    return <p className="muted small">{targetTypeLabel(content.type)} zaten kaldırılmış ya da silinmiş.</p>
  }
  const text = content.body ?? content.note ?? null
  const imageUrl = content.imageUrl ?? content.photoUrl ?? null
  const idLabel = IDENTIFIED_TYPES[content.type]
  const fullId = content.id || report.targetId
  return (
    <div className="content-box">
      <p className="small muted">
        {targetTypeLabel(content.type)}
        {content.mealType ? ` · ${mealTypeLabel(content.mealType)}` : ''}
        {content.status ? ` · ${postStatusLabel(content.status === 'active' ? 'published' : content.status)}` : ''}
        {content.createdAt || content.eatenAt ? ` · ${formatDateTime(content.createdAt ?? content.eatenAt)}` : ''}
      </p>
      {text ? <p className="content-text">{text}</p> : null}
      {content.caption ? <p className="content-text">{content.caption}</p> : null}
      {imageUrl ? <SafeImage src={imageUrl} alt="Şikayet edilen görsel" width={content.width} height={content.height} linkLabel="Tam boyutu aç" /> : null}
      {idLabel && fullId ? <CopyableId value={fullId} label={idLabel} /> : null}
    </div>
  )
}

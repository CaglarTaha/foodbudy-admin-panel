import { useState } from 'react'
import type { AdminDailyPoint } from '../api/types'
import { formatNumber } from '../lib/format'

export type DailySeries = 'signups' | 'meals' | 'messages' | 'matches'

export const SERIES_LABELS: Record<DailySeries, string> = {
  signups: 'Yeni kayıt',
  meals: 'Paylaşılan öğün',
  messages: 'Mesaj',
  matches: 'Yeni eşleşme',
}

const WIDTH = 600
const HEIGHT = 160
const PAD_TOP = 12
const PAD_BOTTOM = 20

/** `2026-12-15` → `15.12` (eksen etiketi; saat dilimi kaydırması olmasın diye metinden ayrıştırılır). */
export function shortDay(day: string): string {
  const [, m, d] = day.split('-')
  return d && m ? `${d}.${m}` : day
}

/** Eksenin üst sınırı: en büyük değerin üstündeki "yuvarlak" sayı (en az 1). */
export function niceMax(max: number): number {
  if (max <= 1) return 1
  const exp = 10 ** Math.floor(Math.log10(max))
  const steps = [1, 2, 2.5, 5, 10]
  for (const s of steps) if (s * exp >= max) return s * exp
  return 10 * exp
}

/**
 * (2026-12-15) Son N günün sütun grafiği (kütüphanesiz SVG). Ekran okuyucular için aynı veri görünmez bir tabloda da verilir; sütunun üstüne
 * gelince günün değeri `title` ile görünür. Yalnızca toplamlar: kişi/içerik bilgisi yok.
 */
export function DailyChart({ points }: { points: AdminDailyPoint[] }) {
  const [series, setSeries] = useState<DailySeries>('signups')
  const values = points.map((p) => p[series])
  const total = values.reduce((a, b) => a + b, 0)
  const top = niceMax(Math.max(0, ...values))
  const plotH = HEIGHT - PAD_TOP - PAD_BOTTOM
  const slot = points.length ? WIDTH / points.length : WIDTH
  const barW = Math.max(2, slot * 0.7)
  const labelEvery = Math.max(1, Math.ceil(points.length / 8))

  return (
    <section className="card section-gap" aria-labelledby="daily-h">
      <h2 id="daily-h">Son {points.length} gün</h2>
      <div className="tabs" role="tablist" aria-label="Gösterilen sayaç">
        {(Object.keys(SERIES_LABELS) as DailySeries[]).map((key) => (
          <button key={key} type="button" role="tab" aria-selected={series === key} className={series === key ? 'tab tab-active' : 'tab'} onClick={() => setSeries(key)}>
            {SERIES_LABELS[key]}
          </button>
        ))}
      </div>
      <p className="muted small">
        Toplam: <strong>{formatNumber(total)}</strong> · Gün başına en çok: {formatNumber(Math.max(0, ...values))}
      </p>
      <svg className="daily-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`${SERIES_LABELS[series]}, son ${points.length} gün, toplam ${total}`}>
        <line x1={0} x2={WIDTH} y1={HEIGHT - PAD_BOTTOM} y2={HEIGHT - PAD_BOTTOM} className="daily-axis" />
        <text x={2} y={PAD_TOP - 2} className="daily-label">
          {formatNumber(top)}
        </text>
        {points.map((p, i) => {
          const v = p[series]
          const h = top ? (v / top) * plotH : 0
          const x = i * slot + (slot - barW) / 2
          return (
            <g key={p.day}>
              <rect x={x} y={HEIGHT - PAD_BOTTOM - h} width={barW} height={Math.max(h, v > 0 ? 1 : 0)} rx={2} className="daily-bar">
                <title>{`${shortDay(p.day)}: ${formatNumber(v)}`}</title>
              </rect>
              {i % labelEvery === 0 ? (
                <text x={i * slot + slot / 2} y={HEIGHT - 6} textAnchor="middle" className="daily-label">
                  {shortDay(p.day)}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>
      <table className="sr-only">
        <caption>{SERIES_LABELS[series]} (günlük)</caption>
        <thead>
          <tr>
            <th scope="col">Gün</th>
            <th scope="col">Değer</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.day}>
              <td>{p.day}</td>
              <td>{p[series]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

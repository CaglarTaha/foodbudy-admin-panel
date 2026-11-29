const dateTime = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })
const dateOnly = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium' })
const numberFmt = new Intl.NumberFormat('tr-TR')

function toDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDateTime(value: string | null | undefined): string {
  const date = toDate(value)
  return date ? dateTime.format(date) : '—'
}

export function formatDate(value: string | null | undefined): string {
  const date = toDate(value)
  return date ? dateOnly.format(date) : '—'
}

export function formatNumber(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? numberFmt.format(value) : '—'
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID_RE.test(value.trim())
}

/** Kimliğin okunabilir kısa biçimi (tam kimlik `title`/kopyalama için ayrıca verilir). */
export function shortId(id: string | null | undefined): string {
  return id ? `${id.slice(0, 8)}…` : '—'
}

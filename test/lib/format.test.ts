import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, formatNumber, isUuid, shortId } from '../../src/lib/format'
import { consentKindLabel, reportReasonLabel, reportStatusLabel } from '../../src/lib/labels'

describe('biçimlendirme', () => {
  it('geçersiz/boş tarih ve sayı için çizgi döner', () => {
    expect(formatDateTime(null)).toBe('—')
    expect(formatDateTime('bozuk')).toBe('—')
    expect(formatDate(undefined)).toBe('—')
    expect(formatNumber(null)).toBe('—')
    expect(formatNumber(Number.NaN)).toBe('—')
  })

  it('tarihi tr-TR biçiminde, sayıyı binlik ayraçla yazar', () => {
    expect(formatDateTime('2026-11-20T10:00:00.000Z')).toMatch(/Kas 2026/)
    expect(formatNumber(1234567)).toBe('1.234.567')
  })

  it('UUID doğrular, kimliği kısaltır', () => {
    expect(isUuid('11111111-1111-4111-8111-111111111111')).toBe(true)
    expect(isUuid(' 11111111-1111-4111-8111-111111111111 ')).toBe(true)
    expect(isUuid('../stats')).toBe(false)
    expect(isUuid('')).toBe(false)
    expect(shortId('11111111-1111-4111-8111-111111111111')).toBe('11111111…')
    expect(shortId(null)).toBe('—')
  })

  it('bilinmeyen sunucu değerini ham gösterir (yeni değer paneli bozmaz)', () => {
    expect(reportReasonLabel('harassment')).toBe('Taciz')
    expect(reportReasonLabel('yeni_sebep')).toBe('yeni_sebep')
    expect(reportStatusLabel(null)).toBe('—')
    expect(consentKindLabel('chat_media_scanning')).toBe('Fotoğraf tarama')
  })

  it('Premium yapay zekâ rıza türlerini Türkçe adlandırır (2026-12-03)', () => {
    expect(consentKindLabel('meal_estimate')).toBe('Kalori tahmini')
    expect(consentKindLabel('body_type_analysis')).toBe('Vücut tipi analizi')
  })
})

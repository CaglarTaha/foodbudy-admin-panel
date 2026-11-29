import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(__dirname, '../..')

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(full) : [full]
  })
}

const sourceFiles = walk(path.join(ROOT, 'src')).filter((f) => /\.(ts|tsx)$/.test(f))
const read = (file: string) => fs.readFileSync(file, 'utf8')
/** Yorum satırlarını at: kurallar çalışan koda uygulanır, açıklama metinlerine değil. */
const code = (file: string) =>
  read(file)
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join('\n')

const offenders = (pattern: RegExp) => sourceFiles.filter((f) => pattern.test(code(f))).map((f) => path.relative(ROOT, f))

describe('kaynak kodu güvenlik kuralları', () => {
  it('kaynak dosyalar bulundu', () => {
    expect(sourceFiles.length).toBeGreaterThan(20)
  })

  it('dangerouslySetInnerHTML, innerHTML, outerHTML, insertAdjacentHTML, document.write yok', () => {
    expect(offenders(/dangerouslySetInnerHTML|\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/)).toEqual([])
  })

  it('eval / new Function / dinamik betik yok', () => {
    expect(offenders(/\beval\s*\(|new Function\s*\(|createElement\(\s*['"]script['"]/)).toEqual([])
  })

  it('satır içi style yok (CSP style-src self)', () => {
    expect(offenders(/\bstyle=\{|\.style\.|setAttribute\(\s*['"]style['"]/)).toEqual([])
  })

  it('localStorage, IndexedDB, çerez ve konsol günlüğü yok', () => {
    expect(offenders(/localStorage|indexedDB|document\.cookie|console\./)).toEqual([])
  })

  it('sessionStorage yalnızca oturum modülünde kullanılır', () => {
    expect(offenders(/sessionStorage/)).toEqual(['src/lib/session.ts'])
  })

  it('anahtar yalnızca oturum modülü üzerinden okunur/yazılır (URL, gövde ve konum yok)', () => {
    expect(offenders(/location\.(search|hash|href)|history\.(push|replace)State|navigate\([^)]*key/i)).toEqual([])
    expect(offenders(/\b(readKey|writeKey|clearKey)\b/).sort()).toEqual(['src/lib/auth.tsx', 'src/lib/session.ts'])
  })

  it('mutlak http(s) adresi yalnızca varsayılan API kökenidir', () => {
    const urls = new Set(sourceFiles.flatMap((f) => code(f).match(/https?:\/\/[^\s'"`)]+/g) ?? []))
    expect([...urls]).toEqual(['https://api.foodbudy.com'])
  })

  it('hedefi dışarı açılan bağlantılar noopener noreferrer taşır', () => {
    for (const file of sourceFiles) {
      const text = code(file)
      if (text.includes('target="_blank"')) expect(text, file).toContain('rel="noopener noreferrer"')
    }
  })

  it('tüm istekler tek istemciden geçer: fetch yalnızca src/api/client.ts içinde', () => {
    expect(offenders(/\bfetch\s*\(/)).toEqual(['src/api/client.ts'])
    expect(offenders(/XMLHttpRequest|navigator\.sendBeacon|new WebSocket|new EventSource/)).toEqual([])
  })
})

describe('index.html', () => {
  const html = read(path.join(ROOT, 'index.html'))

  it('noindex, no-referrer ve CSP meta etiketleri vardır', () => {
    expect(html).toMatch(/<meta name="robots" content="noindex/)
    expect(html).toContain('<meta name="referrer" content="no-referrer"')
    expect(html).toContain('http-equiv="Content-Security-Policy"')
  })

  it('harici betik, stil, yazı tipi ya da satır içi betik yok', () => {
    expect(html).not.toMatch(/(src|href)="https?:\/\//)
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/)
    expect(html).not.toMatch(/<style|\sstyle=|\sonclick=|\sonload=/)
  })
})

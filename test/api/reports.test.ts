import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createHttpClient } from '../../src/api/client'
import { PAGE_SIZE, createAdminApi, isOffsetCursor, offsetCursor, offsetOfCursor } from '../../src/api/endpoints'
import { usePagedList } from '../../src/lib/useLoad'
import { BASE, ID_A, ID_B, TEST_KEY, installFetch, makeReport, ok } from '../helpers'

const LIST = 'GET /admin/v1/reports'

function api() {
  return createAdminApi(createHttpClient({ baseUrl: BASE, getKey: () => TEST_KEY }))
}

/** `n` adet şikayet; `target` verilirse hepsi o kullanıcı hakkında. */
function reports(n: number, prefix = 'a', target = ID_B) {
  return Array.from({ length: n }, (_, i) =>
    makeReport({ id: `${prefix}${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`, target: { userId: target, displayName: null, suspended: false } }),
  )
}

describe('listReports: yeni sunucu ({ items, nextCursor })', () => {
  it('ilk sayfada imleç de ofset de gitmez; gerçek imleç olduğu gibi döner', async () => {
    const f = installFetch({ [LIST]: ok({ items: reports(2), nextCursor: 'eyJ0IjoiMjAyNi0xMS0yMFQxMDowMDowMC4wMDAwMDBaIn0' }) })
    const page = await api().listReports()
    const q = f.calls[0]!.url.searchParams
    expect(q.has('cursor')).toBe(false)
    expect(q.has('offset')).toBe(false)
    expect(q.get('limit')).toBe(String(PAGE_SIZE))
    expect(page.items).toHaveLength(2)
    expect(page.nextCursor).toBe('eyJ0IjoiMjAyNi0xMS0yMFQxMDowMDowMC4wMDAwMDBaIn0')
  })

  it('gerçek imleç OLDUĞU GİBİ cursor ile gider; offset gitmez', async () => {
    const f = installFetch({ [LIST]: ok({ items: [], nextCursor: null }) })
    await api().listReports({ cursor: 'eyJ0IjoxfQ_-' })
    const q = f.calls[0]!.url.searchParams
    expect(q.get('cursor')).toBe('eyJ0IjoxfQ_-')
    expect(q.has('offset')).toBe(false)
  })

  it('son sayfada nextCursor null; imleç dize değilse de null sayılır', async () => {
    installFetch({ [LIST]: ok({ items: reports(1), nextCursor: null }) })
    expect((await api().listReports()).nextCursor).toBeNull()
    installFetch({ [LIST]: ok({ items: reports(1), nextCursor: 42 }) })
    expect((await api().listReports()).nextCursor).toBeNull()
  })

  it('yeni biçimde istemci süzgeci UYGULANMAZ (süzgeç sunucunundur)', async () => {
    installFetch({ [LIST]: ok({ items: reports(2, 'c', ID_A), nextCursor: null }) })
    const page = await api().listReports({ targetUserId: ID_B })
    expect(page.items).toHaveLength(2)
    expect(page.clientFiltered).toBeUndefined()
  })
})

describe('listReports: eski sunucu (düz dizi + offset) yedeği', () => {
  it('dolu sayfada `o:<offset>` imleci üretir; o imleçle offset gider, cursor gitmez', async () => {
    const f = installFetch({ [LIST]: (call) => ok(call.url.searchParams.get('offset') === '25' ? reports(3, 'b') : reports(25)) })
    const first = await api().listReports()
    expect(first.items).toHaveLength(25)
    expect(first.nextCursor).toBe(offsetCursor(25))
    const second = await api().listReports({ cursor: first.nextCursor! })
    const q = f.calls[1]!.url.searchParams
    expect(q.get('offset')).toBe('25')
    expect(q.has('cursor')).toBe(false)
    // Sayfa dolmadı: devamı yok (tahmin).
    expect(second.nextCursor).toBeNull()
  })

  it('sonraki sayfa tahmini limite göre yapılır (items.length >= limit)', async () => {
    installFetch({ [LIST]: ok(reports(5)) })
    expect((await api().listReports({ limit: 5 })).nextCursor).toBe(offsetCursor(5))
    installFetch({ [LIST]: ok(reports(4)) })
    expect((await api().listReports({ limit: 5 })).nextCursor).toBeNull()
  })

  it('biçimsiz ofset imleci ilk sayfa sayılır (ne offset ne cursor)', async () => {
    const f = installFetch({ [LIST]: ok([]) })
    await api().listReports({ cursor: 'o:-3' })
    expect(f.calls[0]!.url.searchParams.has('offset')).toBe(false)
    expect(f.calls[0]!.url.searchParams.has('cursor')).toBe(false)
  })

  it('targetUserId tanınmazsa süzgeç istemcide uygulanır; ofset HAM satır sayısıyla ilerler', async () => {
    const mixed = [...reports(3, 'a', ID_B), ...reports(22, 'c', ID_A)]
    installFetch({ [LIST]: ok(mixed) })
    const page = await api().listReports({ targetUserId: ID_B })
    expect(page.items.map((r) => r.target?.userId)).toEqual([ID_B, ID_B, ID_B])
    expect(page.nextCursor).toBe(offsetCursor(25))
    expect(page.clientFiltered).toBe(true)
  })

  it('eşleşmesiz dolu ham sayfa: öğe yok ama devamı var ve istemci süzgeci işaretlenir (arayüz "şikayet yok" demez)', async () => {
    installFetch({ [LIST]: ok(reports(25, 'c', ID_A)) })
    const page = await api().listReports({ targetUserId: ID_B })
    expect(page.items).toHaveLength(0)
    expect(page.nextCursor).toBe(offsetCursor(25))
    expect(page.clientFiltered).toBe(true)
  })

  it('kullanıcı süzgeci yokken istemci süzgeci işareti de yok', async () => {
    installFetch({ [LIST]: ok(reports(2)) })
    expect((await api().listReports()).clientFiltered).toBeUndefined()
  })

  it('hedef hesabı silinmiş (target null) şikayet kullanıcı süzgecine uymaz', async () => {
    installFetch({ [LIST]: ok([makeReport({ target: null }), ...reports(1, 'a', ID_B)]) })
    const page = await api().listReports({ targetUserId: ID_B })
    expect(page.items).toHaveLength(1)
  })
})

describe('listReports: süzgeçler sorguya eklenir', () => {
  it('status ve targetUserId (küçük harfe çevrilmiş) birlikte gider', async () => {
    const f = installFetch({ [LIST]: ok({ items: [], nextCursor: null }) })
    await api().listReports({ status: 'reviewed', targetUserId: ID_B.toUpperCase() })
    const q = f.calls[0]!.url.searchParams
    expect(q.get('status')).toBe('reviewed')
    expect(q.get('targetUserId')).toBe(ID_B)
  })

  it('süzgeç verilmezse status ve targetUserId gitmez', async () => {
    const f = installFetch({ [LIST]: ok({ items: [], nextCursor: null }) })
    await api().listReports({ targetUserId: '  ' })
    const q = f.calls[0]!.url.searchParams
    expect(q.has('status')).toBe(false)
    expect(q.has('targetUserId')).toBe(false)
  })
})

describe('ofset imleci yardımcıları', () => {
  it('yalnız `o:` önekli imleç ofset imlecidir', () => {
    expect(isOffsetCursor(offsetCursor(7))).toBe(true)
    expect(isOffsetCursor('eyJ0IjoxfQ')).toBe(false)
    expect(isOffsetCursor(null)).toBe(false)
    expect(offsetOfCursor(offsetCursor(7))).toBe(7)
    expect(offsetOfCursor('eyJ0IjoxfQ')).toBeUndefined()
    expect(offsetOfCursor('o:x')).toBeUndefined()
  })
})

describe('sayfa sonu: nextCursor null iken ek istek yok', () => {
  it('usePagedList + listReports: son sayfada "daha fazla" istek göndermez', async () => {
    const f = installFetch({ [LIST]: ok({ items: reports(2), nextCursor: null }) })
    const client = api()
    const { result } = renderHook(() => usePagedList((cursor, signal) => client.listReports({ cursor, signal }), [client]))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.items).toHaveLength(2)
    expect(result.current.hasMore).toBe(false)
    act(() => result.current.loadMore())
    expect(f.calls).toHaveLength(1)
  })

  it('imleç varken sonraki sayfayı o imleçle ister, son sayfadan sonra durur', async () => {
    const f = installFetch({
      [LIST]: (call) => ok(call.url.searchParams.get('cursor') === 'CUR1' ? { items: reports(1, 'b'), nextCursor: null } : { items: reports(2), nextCursor: 'CUR1' }),
    })
    const client = api()
    const { result } = renderHook(() => usePagedList((cursor, signal) => client.listReports({ cursor, signal }), [client]))
    await waitFor(() => expect(result.current.hasMore).toBe(true))
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.items).toHaveLength(3))
    expect(result.current.hasMore).toBe(false)
    act(() => result.current.loadMore())
    expect(f.calls).toHaveLength(2)
    expect(f.calls[1]!.url.searchParams.get('cursor')).toBe('CUR1')
    expect(f.calls[1]!.url.searchParams.has('offset')).toBe(false)
  })
})

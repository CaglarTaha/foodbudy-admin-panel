import { describe, expect, it, vi } from 'vitest'
import { ApiError, buildUrl, createHttpClient, errorDetail, redactKey, userMessage } from '../../src/api/client'
import { createAdminApi, offsetCursor } from '../../src/api/endpoints'
import { BASE, TEST_KEY, fail, installFetch, makeReport, noContent, ok } from '../helpers'

function client(onUnauthorized?: () => void, key: string | null = TEST_KEY, timeoutMs?: number) {
  return createHttpClient({ baseUrl: BASE, getKey: () => key, onUnauthorized, timeoutMs })
}

describe('istek başlıkları ve güvenli fetch seçenekleri', () => {
  it('anahtarı X-Admin-Key başlığıyla gönderir; GET isteğinde Content-Type yoktur', async () => {
    const f = installFetch({ 'GET /admin/v1/stats': ok({ users: {} }) })
    await client().request('GET', '/stats')
    const call = f.calls[0]!
    expect(call.headers.get('x-admin-key')).toBe(TEST_KEY)
    expect(call.headers.get('accept')).toBe('application/json')
    expect(call.headers.get('content-type')).toBeNull()
    expect(call.headers.get('authorization')).toBeNull()
  })

  it('anahtar ASLA URL ya da gövdede yer almaz; çerez/önbellek/yönlendirme/yönlendiren kapalıdır', async () => {
    const f = installFetch({ 'PATCH /admin/v1/reports/abc': ok(makeReport()) })
    await client().request('PATCH', '/reports/abc', { query: { a: 1 }, body: { status: 'reviewed' } })
    const call = f.calls[0]!
    expect(call.url.href).not.toContain(TEST_KEY)
    expect(String(call.init?.body)).not.toContain(TEST_KEY)
    expect(call.init).toMatchObject({ credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', mode: 'cors' })
  })

  it('gövdeli istekte JSON Content-Type ve serileştirilmiş gövde gönderir', async () => {
    const f = installFetch({ 'PATCH /admin/v1/reports/abc': ok(makeReport()) })
    await client().request('PATCH', '/reports/abc', { body: { status: 'actioned', action: 'remove_content' } })
    const call = f.calls[0]!
    expect(call.method).toBe('PATCH')
    expect(call.headers.get('content-type')).toBe('application/json')
    expect(call.body).toEqual({ status: 'actioned', action: 'remove_content' })
  })

  it('gövdesiz POST gövde ve Content-Type göndermez', async () => {
    const f = installFetch({ 'POST /admin/v1/users/x/suspend': noContent })
    await client().request('POST', '/users/x/suspend')
    expect(f.calls[0]!.init?.body).toBeUndefined()
    expect(f.calls[0]!.headers.get('content-type')).toBeNull()
  })

  it('sorgu dizesinde boş/undefined/null değerleri atar ve değerleri kaçışlar', () => {
    expect(buildUrl(BASE, '/users', { query: 'ay şe&x=1', status: '', limit: 25, cursor: undefined, c: null })).toBe(`${BASE}/admin/v1/users?query=ay+%C5%9Fe%26x%3D1&limit=25`)
    expect(buildUrl('', '/stats')).toBe('/admin/v1/stats')
  })
})

describe('yanıt işleme', () => {
  it('{ data } zarfını açar, 204 için undefined döner', async () => {
    installFetch({ 'GET /admin/v1/a': ok({ x: 1 }), 'DELETE /admin/v1/b': noContent })
    await expect(client().request('GET', '/a')).resolves.toEqual({ x: 1 })
    await expect(client().request('DELETE', '/b')).resolves.toBeUndefined()
  })

  it('hata zarfını ApiError olarak (kod, durum, ayrıntı) çözer', async () => {
    installFetch({
      'GET /admin/v1/a': { status: 400, body: { error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: { fields: { query: ['too long'] } } } } },
    })
    const error = await client().request('GET', '/a').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', message: 'Invalid request', details: { fields: { query: ['too long'] } } })
  })

  it('JSON olmayan hata gövdesini (vekil sayfası) göstermez, HTTP_<durum> koduna indirger', async () => {
    installFetch({ 'GET /admin/v1/a': new Response('<html>gizli ayrıntı</html>', { status: 502 }) })
    const error = (await client().request('GET', '/a').catch((e: unknown) => e)) as ApiError
    expect(error.code).toBe('HTTP_502')
    expect(error.message).not.toContain('gizli')
  })

  it('sunucu iletisinde anahtar yankılanırsa siler', async () => {
    installFetch({ 'GET /admin/v1/a': fail(400, 'X', `bad key ${TEST_KEY} here`) })
    const error = (await client().request('GET', '/a').catch((e: unknown) => e)) as ApiError
    expect(error.message).not.toContain(TEST_KEY)
    expect(error.message).toContain('[gizli]')
    expect(redactKey('abc', null)).toBe('abc')
  })

  it('bozuk başarılı JSON için BAD_RESPONSE fırlatır', async () => {
    installFetch({ 'GET /admin/v1/a': new Response('{bozuk', { status: 200 }) })
    await expect(client().request('GET', '/a')).rejects.toMatchObject({ code: 'BAD_RESPONSE' })
  })
})

describe('401, anahtar yokluğu, ağ ve zaman aşımı', () => {
  it('kimlik doğrulanmış istekte 401 oturum kancasını çağırır; giriş denemesinde (skip) çağırmaz', async () => {
    installFetch({ 'GET /admin/v1/a': fail(401, 'UNAUTHORIZED') })
    const onUnauthorized = vi.fn()
    await expect(client(onUnauthorized).request('GET', '/a')).rejects.toMatchObject({ status: 401 })
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    await expect(client(onUnauthorized).request('GET', '/a', { skipUnauthorizedHandler: true })).rejects.toMatchObject({ status: 401 })
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('anahtar yoksa istek HİÇ gönderilmez', async () => {
    const f = installFetch({})
    const onUnauthorized = vi.fn()
    await expect(client(onUnauthorized, null).request('GET', '/a')).rejects.toMatchObject({ code: 'NO_KEY' })
    expect(f.fn).not.toHaveBeenCalled()
    expect(onUnauthorized).toHaveBeenCalled()
  })

  it('ağ hatası NETWORK koduna çevrilir', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(client().request('GET', '/a')).rejects.toMatchObject({ status: 0, code: 'NETWORK' })
  })

  it('zaman aşımında isteği iptal eder (TIMEOUT)', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))),
    )
    const pending = client(undefined, TEST_KEY, 5000).request('GET', '/a').catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(5000)
    expect(await pending).toMatchObject({ code: 'TIMEOUT' })
  })

  it('çağıran iptal ederse ABORTED döner', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))),
    )
    const controller = new AbortController()
    const pending = client().request('GET', '/a', { signal: controller.signal }).catch((e: unknown) => e)
    controller.abort()
    expect(await pending).toMatchObject({ code: 'ABORTED' })
  })
})

describe('kullanıcıya gösterilen hata metinleri', () => {
  it('Türkçe metne çevirir; sunucunun İngilizce iletisini ve anahtarı göstermez', () => {
    const cases: Array<[ApiError, RegExp]> = [
      [new ApiError(0, 'NETWORK', 'x'), /ulaşılamadı/],
      [new ApiError(0, 'TIMEOUT', 'x'), /zaman aşımı/],
      [new ApiError(401, 'UNAUTHORIZED', 'x'), /anahtarı geçersiz/],
      [new ApiError(403, 'FORBIDDEN', 'x'), /yetkin yok/],
      [new ApiError(404, 'NOT_FOUND', 'x'), /bulunamadı/],
      [new ApiError(409, 'CONFLICT', 'x'), /çakış/],
      [new ApiError(429, 'RATE_LIMITED', 'x'), /Çok fazla/],
      [new ApiError(400, 'VALIDATION_ERROR', 'x'), /geçersiz/],
      [new ApiError(500, 'INTERNAL', 'x'), /Sunucu hatası/],
    ]
    for (const [error, pattern] of cases) expect(userMessage(error)).toMatch(pattern)
    expect(userMessage(new ApiError(400, 'X', `secret ${TEST_KEY}`))).not.toContain(TEST_KEY)
    expect(userMessage(new Error('boom'))).toBe('Beklenmeyen bir hata oluştu.')
    expect(errorDetail(new ApiError(404, 'NOT_FOUND', 'x'))).toBe('Kod: NOT_FOUND · Durum: 404')
  })
})

describe('uç noktalar', () => {
  const api = () => createAdminApi(client())

  it('şikayet listesi: dizi yanıtı ofset imlecine çevrilir (dolu sayfada imleç var, kısa sayfada yok)', async () => {
    const full = Array.from({ length: 25 }, (_, i) => makeReport({ id: `r${i}` }))
    const f = installFetch({ 'GET /admin/v1/reports': ok(full) })
    const page = await api().listReports({ status: 'open' })
    expect(f.calls[0]!.url.searchParams.get('status')).toBe('open')
    expect(f.calls[0]!.url.searchParams.get('limit')).toBe('25')
    expect(page.nextCursor).toBe(offsetCursor(25))

    const next = await api().listReports({ status: 'open', cursor: offsetCursor(25) })
    expect(f.calls[1]!.url.searchParams.get('offset')).toBe('25')
    expect(f.calls[1]!.url.searchParams.get('cursor')).toBeNull()
    expect(next.nextCursor).toBe(offsetCursor(50))

    installFetch({ 'GET /admin/v1/reports': ok([makeReport()]) })
    expect((await api().listReports()).nextCursor).toBeNull()
  })

  it('şikayet listesi: sunucu ileride imleçli biçim dönerse o imleç aynen kullanılır', async () => {
    const f = installFetch({ 'GET /admin/v1/reports': ok({ items: [makeReport()], nextCursor: 'opaque-1' }) })
    const page = await api().listReports({ cursor: 'opaque-0' })
    expect(page.nextCursor).toBe('opaque-1')
    expect(f.calls[0]!.url.searchParams.get('cursor')).toBe('opaque-0')
    expect(f.calls[0]!.url.searchParams.get('offset')).toBeNull()
  })

  it('kullanıcı araması: sorguyu kırpar, durum ve imleci iletir; boş sorguyu göndermez', async () => {
    const f = installFetch({ 'GET /admin/v1/users': ok({ items: [], nextCursor: null }) })
    await api().listUsers({ query: '  ay  ', status: 'suspended', cursor: 'c1' })
    const params = f.calls[0]!.url.searchParams
    expect(params.get('query')).toBe('ay')
    expect(params.get('status')).toBe('suspended')
    expect(params.get('cursor')).toBe('c1')
    expect(params.get('limit')).toBe('25')
    await api().listUsers({ query: '   ' })
    expect(f.calls[1]!.url.searchParams.has('query')).toBe(false)
  })

  it('yol parçalarını kaçışlar (kimlikle yol enjeksiyonu yok)', async () => {
    const f = installFetch({})
    await api().user('../stats?x=1').catch(() => undefined)
    expect(f.calls[0]!.url.pathname).toBe('/admin/v1/users/..%2Fstats%3Fx%3D1')
  })

  it('yazma uçları doğru yöntem ve yolu kullanır', async () => {
    const f = installFetch({
      'DELETE /admin/v1/users/u1/profile-photos/p1': noContent,
      'POST /admin/v1/users/u1/revoke-sessions': noContent,
      'POST /admin/v1/users/u1/suspend': noContent,
      'POST /admin/v1/users/u1/unsuspend': noContent,
      'DELETE /admin/v1/messages/m1': noContent,
      'DELETE /admin/v1/explore/posts/e1': noContent,
    })
    const a = api()
    await a.removeUserPhoto('u1', 'p1')
    await a.revokeSessions('u1')
    await a.suspendUser('u1')
    await a.unsuspendUser('u1')
    await a.removeMessage('m1')
    await a.removeExplorePost('e1')
    expect(f.calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      'DELETE /admin/v1/users/u1/profile-photos/p1',
      'POST /admin/v1/users/u1/revoke-sessions',
      'POST /admin/v1/users/u1/suspend',
      'POST /admin/v1/users/u1/unsuspend',
      'DELETE /admin/v1/messages/m1',
      'DELETE /admin/v1/explore/posts/e1',
    ])
  })

  it('profil fotoğrafı yanıtını açar; eksik/bozuk yanıtta boş liste döner', async () => {
    installFetch({ 'GET /admin/v1/users/u1/profile-photos': ok({ photos: [{ id: 'p', url: 'u', width: 1, height: 2, position: 0 }] }) })
    expect(await api().userPhotos('u1')).toHaveLength(1)
    installFetch({ 'GET /admin/v1/users/u1/profile-photos': ok({}) })
    expect(await api().userPhotos('u1')).toEqual([])
  })

  it('giriş doğrulaması verilen anahtarı kullanır ve 401 kancasını tetiklemez', async () => {
    const f = installFetch({ 'GET /admin/v1/stats': fail(401, 'UNAUTHORIZED') })
    const onUnauthorized = vi.fn()
    const a = createAdminApi(createHttpClient({ baseUrl: BASE, getKey: () => null, onUnauthorized }))
    await expect(a.verifyKey('candidate-key')).rejects.toMatchObject({ status: 401 })
    expect(f.calls[0]!.headers.get('x-admin-key')).toBe('candidate-key')
    expect(onUnauthorized).not.toHaveBeenCalled()
  })
})

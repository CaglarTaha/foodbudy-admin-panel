import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react'
import { isAbort } from '../api/client'
import type { Page } from '../api/types'

export interface LoadState<T> {
  data: T | undefined
  error: unknown
  loading: boolean
  reload: () => void
}

interface LoadData<T> {
  data: T | undefined
  error: unknown
  loading: boolean
}

const INITIAL_LOAD: LoadData<never> = { data: undefined, error: null, loading: true }

function sameDeps(a: DependencyList, b: DependencyList): boolean {
  return a.length === b.length && a.every((value, i) => Object.is(value, b[i]))
}

/**
 * Tek kaynak yükleyici: bağımlılık değişince/yeniden yüklemede önceki istek iptal edilir; iptal hata sayılmaz.
 * Bağımlılık değişince (ör. başka kullanıcı kimliği) önceki kaynağın verisi/hatası ATILIR: yeni kaynak yüklenirken eski veri
 * ekranda kalmaz (aksi halde eylemler URL'deki yeni kaynağı hedeflerken ekran eskisini gösterir). `reload` ise veriyi korur.
 */
export function useLoad<T>(loader: (signal: AbortSignal) => Promise<T>, deps: DependencyList): LoadState<T> {
  const [state, setState] = useState<LoadData<T>>(INITIAL_LOAD)
  const [seenDeps, setSeenDeps] = useState(deps)
  const [tick, setTick] = useState(0)
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  // Render sırasında (boyamadan önce) sıfırla: etki (effect) çalışana kadar bir kare bile eski veri görünmez.
  let current = state
  if (!sameDeps(seenDeps, deps)) {
    setSeenDeps(deps)
    setState(INITIAL_LOAD)
    current = INITIAL_LOAD
  }

  useEffect(() => {
    const controller = new AbortController()
    setState((s) => ({ ...s, error: null, loading: true }))
    loaderRef.current(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ data, error: null, loading: false })
      },
      (error: unknown) => {
        if (!controller.signal.aborted && !isAbort(error)) setState((s) => ({ ...s, error, loading: false }))
      },
    )
    return () => controller.abort()
  }, [tick, ...deps])

  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { ...current, reload }
}

export interface PagedState<T> {
  items: T[]
  hasMore: boolean
  loading: boolean
  loadingMore: boolean
  error: unknown
  moreError: unknown
  /** `override`: bir sonraki sayfa için imleci elle ver (ör. şikayetlerde kayma düzeltmeli ofset). */
  loadMore: (override?: string) => void
  reload: () => void
  /** Yüklenmiş öğeleri yerinde güncelle (ör. eylem sonrası durum rozeti, öğe kaldırma). */
  update: (fn: (items: T[]) => T[]) => void
}

interface InternalState<T> {
  items: T[]
  nextCursor: string | null
  loading: boolean
  loadingMore: boolean
  error: unknown
  moreError: unknown
}

const EMPTY = { items: [], nextCursor: null, loading: true, loadingMore: false, error: null, moreError: null }

/** İmleçli liste yükleyici: ilk sayfa bağımlılıklarla yenilenir, "Daha fazla" sonraki sayfayı ekler. */
export function usePagedList<T>(fetchPage: (cursor: string | undefined, signal: AbortSignal) => Promise<Page<T>>, deps: DependencyList): PagedState<T> {
  const [state, setState] = useState<InternalState<T>>(EMPTY as InternalState<T>)
  const [tick, setTick] = useState(0)
  const fetchRef = useRef(fetchPage)
  fetchRef.current = fetchPage
  const controllerRef = useRef<AbortController | null>(null)
  const busyRef = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    controllerRef.current = controller
    busyRef.current = false
    setState(EMPTY as InternalState<T>)
    fetchRef.current(undefined, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setState({ items: page.items, nextCursor: page.nextCursor, loading: false, loadingMore: false, error: null, moreError: null })
      },
      (error: unknown) => {
        if (!controller.signal.aborted && !isAbort(error)) setState({ ...(EMPTY as InternalState<T>), loading: false, error })
      },
    )
    return () => controller.abort()
  }, [tick, ...deps])

  const loadMore = useCallback(
    (override?: string) => {
      const cursor = override ?? state.nextCursor
      const controller = controllerRef.current
      if (!cursor || !controller || busyRef.current) return
      busyRef.current = true
      setState((s) => ({ ...s, loadingMore: true, moreError: null }))
      fetchRef.current(cursor, controller.signal).then(
        (page) => {
          busyRef.current = false
          if (controller.signal.aborted) return
          setState((s) => ({ ...s, items: [...s.items, ...page.items], nextCursor: page.nextCursor, loadingMore: false }))
        },
        (error: unknown) => {
          busyRef.current = false
          if (controller.signal.aborted || isAbort(error)) return
          setState((s) => ({ ...s, loadingMore: false, moreError: error }))
        },
      )
    },
    [state.nextCursor],
  )

  const reload = useCallback(() => setTick((n) => n + 1), [])
  const update = useCallback((fn: (items: T[]) => T[]) => setState((s) => ({ ...s, items: fn(s.items) })), [])

  return {
    items: state.items,
    hasMore: state.nextCursor !== null,
    loading: state.loading,
    loadingMore: state.loadingMore,
    error: state.error,
    moreError: state.moreError,
    loadMore,
    reload,
    update,
  }
}

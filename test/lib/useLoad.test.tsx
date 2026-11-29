import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useLoad } from '../../src/lib/useLoad'

describe('useLoad', () => {
  it('bağımlılık değişince önceki kaynağın verisi ve hatası atılır (yeni yükleme sürerken eski veri görünmez)', async () => {
    let releaseA!: () => void
    const gateA = new Promise<void>((resolve) => {
      releaseA = resolve
    })
    const loader = (id: string) => async () => {
      if (id === 'A') await gateA
      return `veri-${id}`
    }
    const { result, rerender } = renderHook(({ id }) => useLoad(loader(id), [id]), { initialProps: { id: 'B' } })
    await waitFor(() => expect(result.current.data).toBe('veri-B'))

    rerender({ id: 'A' })
    expect(result.current.data).toBeUndefined()
    expect(result.current.loading).toBe(true)
    expect(result.current.error).toBeNull()

    await act(async () => releaseA())
    await waitFor(() => expect(result.current.data).toBe('veri-A'))
  })

  it('eski kaynağın geç gelen yanıtı yenisinin verisini ezmez', async () => {
    let releaseB!: () => void
    const gateB = new Promise<void>((resolve) => {
      releaseB = resolve
    })
    const loader = (id: string) => async () => {
      if (id === 'B') await gateB
      return `veri-${id}`
    }
    const { result, rerender } = renderHook(({ id }) => useLoad(loader(id), [id]), { initialProps: { id: 'B' } })
    rerender({ id: 'A' })
    await waitFor(() => expect(result.current.data).toBe('veri-A'))
    await act(async () => releaseB())
    expect(result.current.data).toBe('veri-A')
  })

  it('reload veriyi korur (yalnızca bağımlılık değişimi sıfırlar)', async () => {
    let calls = 0
    let release!: () => void
    const { result } = renderHook(() =>
      useLoad(async () => {
        calls += 1
        if (calls === 2) await new Promise<void>((resolve) => (release = resolve))
        return `veri-${calls}`
      }, []),
    )
    await waitFor(() => expect(result.current.data).toBe('veri-1'))
    act(() => result.current.reload())
    expect(result.current.data).toBe('veri-1')
    expect(result.current.loading).toBe(true)
    await act(async () => release())
    await waitFor(() => expect(result.current.data).toBe('veri-2'))
  })
})

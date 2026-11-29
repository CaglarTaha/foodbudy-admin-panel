import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { clearKey } from '../src/lib/session'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  clearKey()
  window.sessionStorage.clear()
  window.localStorage.clear()
})

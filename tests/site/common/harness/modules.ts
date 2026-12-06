import { afterAll, vi } from 'vitest'

// A worker keeps its modules and its clock from one file to the next, so each file starts and ends on an empty registry and the real clock.
vi.resetModules()
vi.useRealTimers()
afterAll(() => {
  vi.resetModules()
  vi.useRealTimers()
})

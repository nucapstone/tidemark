import { afterAll, vi } from 'vitest'

// A worker keeps its modules from one file to the next, so each file starts and ends on an empty registry.
vi.resetModules()
afterAll(() => { vi.resetModules() })

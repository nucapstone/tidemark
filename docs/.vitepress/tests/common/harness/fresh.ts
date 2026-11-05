import { vi } from 'vitest'

/**
 * Has each test file load every module outside the installed packages afresh,
 * since a worker keeps the modules it loads from one file to the next, so no
 * module an earlier file loaded under its own mocks reaches the file about to
 * run.
 */
vi.resetModules()

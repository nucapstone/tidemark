import { vi } from 'vitest'

/**
 * Clears the module cache of the worker before each test file loads, since a
 * worker keeps the modules it loads from one file to the next, so no module an
 * earlier file loaded under its own mocks reaches the file about to run.
 */
vi.resetModules()

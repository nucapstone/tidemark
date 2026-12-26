// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

import { canvases } from './stage.ts'

/**
 * The canvas methods a stand-in replaces on the page.
 */
const replaced = (): string[] =>
  (['getContext', 'toBlob', 'toDataURL'] as const).filter(method =>
    vi.isMockFunction(HTMLCanvasElement.prototype[method])
  )

// The second case reads what the first case's canvas leaves behind, so the two run in order.
describe('the canvas a test leaves to the test after it', { shuffle: false }, () => {
  it('stands in for each method while a test draws on it', () => {
    canvases()
    expect(replaced()).toStrictEqual(['getContext', 'toBlob', 'toDataURL'])
  })

  it('holds its own methods again once that test ends', () => {
    expect(replaced()).toStrictEqual([])
  })
})

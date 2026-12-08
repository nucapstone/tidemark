// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

import { after, test } from './mounting.ts'

describe('the stopped clock a drawing on animation frames runs on', () => {
  test.override({ frame: 'clocked' })

  test('fires a frame and moves the performance clock only as far as after moves it', async () => {
    const fired   = vi.fn<FrameRequestCallback>()
    const started = performance.now()
    requestAnimationFrame(fired)
    expect(fired).not.toHaveBeenCalled()
    await after(1000)
    expect([fired.mock.calls.length, performance.now() - started]).toStrictEqual([1, 1000])
  })
})

// The second case reads what the first case's page leaves behind, so the two run in order.
describe('the clock a page leaves to the test after it', { shuffle: false }, () => {
  test('stubs the frames of a page whose frames never fire', () => {
    expect(vi.isMockFunction(requestAnimationFrame)).toBe(true)
  })

  it('fires a frame on the real clock once the page is gone', { timeout: 2000 }, async () => {
    await expect(new Promise(requestAnimationFrame)).resolves.toBeTypeOf('number')
  })
})

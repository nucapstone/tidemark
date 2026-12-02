// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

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

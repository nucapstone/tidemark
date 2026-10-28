// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'

import { after, test } from './mounting.ts'

describe('the stopped clock every component test runs on', () => {
  test('fires no frame of itself on a page whose frames never fire', async () => {
    const fired = vi.fn<FrameRequestCallback>()
    requestAnimationFrame(fired)
    await after(1000)
    expect(fired).not.toHaveBeenCalled()
  })

  test('runs a timer a minute away at once, waiting for no real time', async () => {
    const fired = vi.fn<() => void>()
    const began = Date.now()
    setTimeout(fired, 60_000)
    await after(60_000)
    expect([fired.mock.calls.length, Date.now() - began]).toStrictEqual([1, 60_000])
  })
})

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

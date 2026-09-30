// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { driving, ticking } from '../../../lib/shared/front/frames.ts'
import { SEA, TIMING }      from '../../../lib/shared/front/strip/schemas.ts'
import type { Frame }       from '../../../lib/shared/front/strip/strip.ts'
import { range }            from '../../../lib/shared/svg.ts'

/**
 * The strip driven from the page's own window, with each frame it asks for held
 * back until `tick` runs it at a moment the test names.
 */
function strip(): {
  cancel : ReturnType<typeof vi.spyOn>
  frames : Frame[]
  start  : () => void
  stop   : () => void
  tick   : (now: number) => void
} {
  const frames: Frame[] = []
  let next: FrameRequestCallback | undefined
  let handle = 0

  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(run => {
    next = run
    handle += 1
    return handle
  })
  const drive = driving(window, frame => { frames.push(frame) })

  return {
    cancel : vi.spyOn(window, 'cancelAnimationFrame'),
    frames : frames,
    start  : drive.start,
    stop   : drive.stop,
    tick   : now => { const run = next!; next = undefined; run(now) }
  }
}

afterEach(() => { vi.restoreAllMocks() })

describe('driving the strip', () => {
  it('asks for a frame when it starts, and draws one for every frame it is given', () => {
    const clock = strip()
    clock.start()
    clock.tick(0)
    clock.tick(16)
    expect(clock.frames).toHaveLength(2)
  })

  it('gives the handle back when it stops, so nothing draws after the page leaves', () => {
    const clock = strip()
    clock.start()
    clock.tick(0)
    clock.stop()
    expect(clock.cancel).toHaveBeenCalledTimes(1)
  })

  it('absorbs a long stall rather than skipping the drawing forward', () => {
    const clock = strip()
    clock.start()
    clock.tick(16)
    clock.tick(600_016)
    const [first, second] = clock.frames
    expect(second!.reach - first!.reach).toBeLessThan(SEA.span / 10)
  })

  it('carries the readings between frames, so a reading outlives the frame that took it', () => {
    const clock = strip()
    clock.start()
    for (const step of range(1, Math.ceil(SEA.sweep * 1000 / 16), 1)) clock.tick(step * 16)
    const heights = clock.frames.map(frame => frame.pins[0]!.y)
    const held    = heights.slice(1).filter((y, index) => y === heights[index])
    expect(new Set(heights.map(y => y.toFixed(2))).size).toBeGreaterThan(1)
    expect(held.length / heights.length).toBeGreaterThan(0.5)
  })
})

describe('ticking', () => {
  it('hands each frame the seconds since the one before, a stall counting as the strip’s at most', () => {
    let next: FrameRequestCallback | undefined
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(run => {
      next = run
      return 1
    })
    const seconds: number[] = []
    const clock             = ticking(step => { seconds.push(step) }, window)
    clock.start()
    for (const now of [16, 32, 600_032]) next!(now)
    expect(seconds).toStrictEqual([0, 0.016, TIMING.stall])
    expect(clock.active.value).toBe(true)
  })
})

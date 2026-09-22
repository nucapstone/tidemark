// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { driving }    from '../../lib/shared/frames.ts'
import { SEA }        from '../../lib/shared/schemas.ts'
import type { Frame } from '../../lib/shared/strip.ts'
import { range }      from '../../lib/shared/svg.ts'

/**
 * The strip driven from the page's own window, with each frame it asks for held
 * back until `tick` runs it at a moment the test names.
 */
function ticking(): {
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
    frames,
    start  : drive.start,
    stop   : drive.stop,
    tick   : now => { const run = next!; next = undefined; run(now) }
  }
}

afterEach(() => { vi.restoreAllMocks() })

describe('driving the strip', () => {
  it('asks for a frame when it starts, and draws one for every frame it is given', () => {
    const clock = ticking()
    clock.start()
    clock.tick(0)
    clock.tick(16)
    expect(clock.frames).toHaveLength(2)
  })

  it('gives the handle back when it stops, so nothing draws after the page leaves', () => {
    const clock = ticking()
    clock.start()
    clock.tick(0)
    clock.stop()
    expect(clock.cancel).toHaveBeenCalledTimes(1)
  })

  // A tab left in the background hands back one enormous gap, and carrying it
  // whole would jump the pulse across the plate the moment the tab returns.
  it('absorbs a long stall rather than skipping the drawing forward', () => {
    const clock = ticking()
    clock.start()
    clock.tick(16)
    clock.tick(600_016)
    const [first, second] = clock.frames
    expect(second!.reach - first!.reach).toBeLessThan(SEA.span / 10)
  })

  // A reading is taken once and then held, so it survives only because the clock
  // carries the same readings from one frame to the next.
  it('carries the readings between frames, so a reading outlives the frame that took it', () => {
    const clock = ticking()
    clock.start()
    for (const step of range(1, Math.ceil(SEA.sweep * 1000 / 16), 1)) clock.tick(step * 16)
    const heights = clock.frames.map(frame => frame.pins[0]!.y)
    const held    = heights.slice(1).filter((y, index) => y === heights[index])
    expect(new Set(heights.map(y => y.toFixed(2))).size).toBeGreaterThan(1)
    expect(held.length / heights.length).toBeGreaterThan(0.5)
  })
})

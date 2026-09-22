import { describe, expect, it } from 'vitest'

import { driving }        from '../../lib/shared/frames.ts'
import { SEA }            from '../../lib/shared/recorder.ts'
import type { Frame }     from '../../lib/shared/strip.ts'
import { range }          from '../../lib/shared/svg.ts'

/** A clock a test turns by hand, standing in for the one the browser keeps. */
function ticking(): {
  cancelled : number[]
  frames    : Frame[]
  start     : () => void
  stop      : () => void
  tick      : (now: number) => void
} {
  const cancelled: number[] = []
  const frames: Frame[]     = []
  let next: ((now: number) => void) | null = null
  let handle = 0

  const drive = driving({
    cancelAnimationFrame  : given => { cancelled.push(given) },
    requestAnimationFrame : run => { next = run; handle += 1; return handle }
  }, frame => { frames.push(frame) })

  return {
    cancelled,
    frames,
    start : drive.start,
    stop  : drive.stop,
    tick  : now => { const run = next!; next = null; run(now) }
  }
}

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
    expect(clock.cancelled).toHaveLength(1)
  })

  // A tab left in the background hands back one enormous gap, and carrying it
  // whole would jump the pulse across the plate the moment the tab returns.
  it('absorbs a long stall rather than skipping the drawing forward', () => {
    const clock = ticking()
    clock.start()
    clock.tick(0)
    clock.tick(600_000)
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

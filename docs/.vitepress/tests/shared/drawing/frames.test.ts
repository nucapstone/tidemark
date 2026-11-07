// @vitest-environment happy-dom
import { range }                               from '@tidemark/kit/drawing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope }                         from 'vue'

import { driving, ticking } from '../../../lib/shared/drawing/frames.ts'
import { SEA, TIMING }      from '../../../lib/shared/front/strip/schemas.ts'
import type { Frame }       from '../../../lib/shared/front/strip/strip.ts'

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
  const tick            = stepping()
  const drive           = driving(window, frame => { frames.push(frame) })

  return {
    cancel : vi.spyOn(window, 'cancelAnimationFrame'),
    frames : frames,
    start  : drive.start,
    stop   : drive.stop,
    tick   : tick
  }
}

/**
 * Holds back each frame the page asks for, and hands back what runs the one
 * asked for last at a moment the test names.
 */
function stepping(): (now: number) => void {
  let next: FrameRequestCallback | undefined
  let handle = 0
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(run => {
    next = run
    handle += 1
    return handle
  })
  return now => {
    const run = next!
    next      = undefined
    run(now)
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
  it.each([
    {
      fps     : undefined,
      nows    : [16, 32, 600_032],
      seconds : [0, 0.016, TIMING.stall],
      steps   : 'every frame, a stall counting as the strip’s at most'
    },
    {
      fps     : 25,
      nows    : [16, 32, 56, 72, 96],
      seconds : [0.04, 0.04],
      steps   : 'at most as many frames a second as a rate it is given'
    },
    {
      fps     : 30,
      nows    : [1000, 1017, 1033, 1050, 1067, 1083],
      seconds : [0.033, 0.034],
      steps   : 'every other frame of a display at sixty frames a second, its stamps rounded to the millisecond'
    }
  ])('hands the seconds since the frame before to $steps', ({ fps, nows, seconds }) => {
    const tick              = stepping()
    const stepped: number[] = []
    const clock             = ticking(step => { stepped.push(step) }, window, TIMING, fps)
    clock.start()
    for (const now of nows) tick(now)
    expect([stepped, clock.active.value]).toStrictEqual([seconds, true])
  })
})

describe('ticking’s own frames', () => {
  it('hands each step the frame’s own time, asking for every frame through one callback', () => {
    const tick           = stepping()
    const nows: number[] = []
    const clock          = ticking((_, now) => { nows.push(now) }, window)
    clock.start()
    clock.start()
    for (const now of [16, 32, 48]) tick(now)
    const { calls } = vi.mocked(window.requestAnimationFrame).mock
    expect([nows, calls.length, new Set(calls.map(([run]) => run)).size]).toStrictEqual([[16, 32, 48], 4, 1])
  })

  it('stops with the scope it was made in, giving its frame back', () => {
    stepping()
    const cancel = vi.spyOn(window, 'cancelAnimationFrame')
    const scope  = effectScope()
    const clock  = scope.run(() => ticking(() => {}, window))!
    clock.start()
    scope.stop()
    expect([clock.active.value, cancel.mock.calls.length]).toStrictEqual([false, 1])
  })

  it('starts nothing where the page has no window, as when the site is built', () => {
    const clock = ticking(() => {}, null as unknown as Window)
    clock.start()
    clock.stop()
    expect(clock.active.value).toBe(false)
  })
})

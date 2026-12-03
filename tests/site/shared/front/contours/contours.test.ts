// @vitest-environment happy-dom
import values                                  from '@tidemark/kit/manifest.json' with { type: 'json' }
import { type Point, range }                   from '@tidemark/kit/drawing'
import { afterEach, describe, expect, it, vi } from 'vitest'

import * as contours from '../../../../../docs/.vitepress/lib/shared/front/contours/contours.ts'
import { DEPTHS }    from '../../../../../docs/.vitepress/lib/shared/front/contours/schemas.ts'
import { spread }    from '../../../common/harness/measure.ts'

const LAST                  = DEPTHS.lines - 1
const LINES                 = range(0, LAST, 1)
const stops: (() => void)[] = []

/**
 * How far below the shallowest line the deepest one sits once the scroll has
 * gone `travel` down the page.
 */
const apart = (travel: number): number =>
  middle(contours.contourAt(LAST, travel, 0)) - middle(contours.contourAt(0, travel, 0))

const crestsOf = (line: readonly Point[]): number[] => {
  const ys = depths(line)
  return ys.filter((y, step) => step > 0 && step < ys.length - 1 && y < ys[step - 1]! && y <= ys[step + 1]!)
}

const depths = (line: readonly Point[]): number[] => line.map(([, y]) => y)

const middle = (line: readonly Point[]): number =>
  depths(line).reduce((sum, y) => sum + y, 0) / line.length

const moved = (index: number, from: number, to: number): number => {
  const other = depths(contours.contourAt(index, to, 0))
  return Math.max(...depths(contours.contourAt(index, from, 0)).map((y, step) => Math.abs(y - other[step]!)))
}

const scrolled = (): boolean => window.dispatchEvent(new Event('scroll'))

const startsAt = (line: readonly Point[]): number => line[0]![1]

/**
 * The page's own window, with every frame it is asked for held back until a
 * test runs it, so a test sets when time passes. Each drive lets go of the
 * window once its test ends, so no listener outlives the test that added it.
 */
function viewing(write: (travel: number, roll: number) => void = () => {}): {
  cancel   : ReturnType<typeof vi.spyOn>
  drive    : ReturnType<typeof contours.driving>
  frames   : FrameRequestCallback[]
  unlisten : ReturnType<typeof vi.spyOn>
} {
  const frames: FrameRequestCallback[] = []
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(run => frames.push(run))
  const drive = contours.driving(window, write)
  stops.push(drive.stop)

  return {
    cancel   : vi.spyOn(window, 'cancelAnimationFrame'),
    drive    : drive,
    frames   : frames,
    unlisten : vi.spyOn(window, 'removeEventListener')
  }
}

describe('the weight the contours carry', () => {
  it('picks the shallowest out by its width, which is what survives being sat behind type', () => {
    expect(contours.inkAt(0).width).toBeGreaterThan(contours.inkAt(1).width)
  })

  it('keeps every line near the paper, so nothing reads as a rule across a heading', () => {
    const drawn = LINES.map(index => contours.inkAt(index).opacity)
    expect(Math.max(...drawn)).toBeLessThanOrEqual(0.4)
    expect(Math.min(...drawn)).toBeGreaterThan(0)
  })

  it('draws every line at a declared opacity', () => {
    expect(new Set(LINES.map(index => Math.round(contours.inkAt(index).opacity * 100)))
      .difference(new Set(values.opacities))).toStrictEqual(new Set())
  })

  it('sinks each contour further back than the one above it', () => {
    const deep = LINES.slice(1).map(index => contours.inkAt(index).opacity)
    expect(deep).toStrictEqual(deep.toSorted((one, other) => other - one))
  })
})

describe('the contours themselves', () => {
  it('draws one line for each depth the plate carries', () => {
    expect(contours.contoursAt(0, 0)).toHaveLength(DEPTHS.lines)
  })

  it('samples every line from one edge of the span to the other', () => {
    const line = contours.contourAt(0, 0, 0)
    expect(line[0]![0]).toBe(0)
    expect(line.at(-1)![0]).toBe(DEPTHS.span)
  })

  it('moves the water on its own, with nothing scrolled at all', () => {
    expect(startsAt(contours.contourAt(0, 0, 0.25))).not.toBe(startsAt(contours.contourAt(0, 0, 0)))
  })

  it('rolls each line at its own rate, so the set never reads as one shape moved', () => {
    const shifted = [0, 1, 2].map(index =>
      startsAt(contours.contourAt(index, 0, 0.3)) - startsAt(contours.contourAt(index, 0, 0)))
    expect(new Set(shifted.map(one => one.toFixed(2))).size).toBe(shifted.length)
  })

  it('rises and falls on its own clock, rather than only running side to side', () => {
    const sits = range(0, 0.875, 0.125).map(roll => middle(contours.contourAt(0, 0, roll)))
    expect(spread(sits)).toBeGreaterThan(10)
  })

  it('gives its crests different heights, which is what a surface of several runs does', () => {
    const crests = crestsOf(contours.contourAt(0, 0, 0))
    expect(crests.length).toBeGreaterThan(2)
    expect(spread(crests)).toBeGreaterThan(4)
  })

  it('keeps the one line carrying real weight on top of the set', () => {
    const sits = LINES.map(index => middle(contours.contourAt(index, 0, 0)))
    expect(sits[0]).toBe(Math.min(...sits))
  })
})

describe('what the scroll does to the water', () => {
  it('opens the lines away from one another as the scroll goes down', () => {
    expect(apart(DEPTHS.run)).toBeGreaterThan(apart(0) + 40)
  })

  it('carries the whole surface across the screen as the scroll goes down', () => {
    expect(moved(0, 0, 0.1)).toBeGreaterThan(20)
  })

  it('carries the shallowest line furthest, so the set parts rather than sliding as one', () => {
    expect(moved(0, 0, 0.1)).toBeGreaterThan(moved(LAST, 0, 0.1))
  })

  it('keeps sweeping however far past its own run the page is scrolled', () => {
    expect(moved(0, 8, 8.1)).toBeGreaterThan(20)
  })

  it('keeps every line on the plate, however far the scroll and the turn have gone', () => {
    const drawn = [0, 0.25, 0.5, 0.75]
      .flatMap(roll => [0, 0.8, DEPTHS.run, 6].flatMap(travel =>
        LINES.flatMap(index => depths(contours.contourAt(index, travel, roll)))))
    expect(Math.min(...drawn)).toBeGreaterThan(0)
    expect(Math.max(...drawn)).toBeLessThan(DEPTHS.height)
  })
})

afterEach(() => {
  stops.splice(0).forEach(stop => stop())
  window.scrollTo(0, 0)
})

describe('driving the backdrop', () => {
  it('reads the scroll once at the start, so the first frame is not blank', () => {
    const seen: number[] = []
    viewing(travel => seen.push(travel)).drive.start()
    expect(seen).toStrictEqual([0])
  })

  it('reports the scroll in windows of the page, and follows the clock beside it', () => {
    const seen: [number, number][] = []
    const view                     = viewing((travel, roll) => seen.push([travel, roll]))
    view.drive.start()
    window.scrollTo(0, 800)
    scrolled()
    for (const time of [12_000, 12_050]) view.frames.slice().forEach(run => run(time))
    expect(seen.map(([travel]) => travel)).toContain(800 / window.innerHeight)
    expect(Math.max(...seen.map(([, roll]) => roll))).toBeGreaterThan(0)
  })

  it('reads a scroll once a frame however many events the browser sends', () => {
    const view = viewing()
    view.drive.start()
    const before = view.frames.length
    scrolled()
    scrolled()
    scrolled()
    expect(view.frames.length - before).toBe(1)
  })

  it('keeps answering the wheel however far down the page a reader has gone', () => {
    const seen: number[] = []
    const view           = viewing(travel => seen.push(travel))
    window.scrollTo(0, 99_000)
    view.drive.start()
    expect(seen.at(-1)).toBe(99_000 / window.innerHeight)
  })

  it('lets go of the window when the splash does', () => {
    const view = viewing()
    view.drive.start()
    view.drive.stop()
    expect(view.unlisten).toHaveBeenCalledWith('scroll', expect.any(Function), { passive: true })
    expect(view.cancel).toHaveBeenCalled()
  })
})

describe('driving the backdrop in a frame the page hides', () => {
  it('leaves the surface where it was carried while the window stands no height', () => {
    const seen: number[] = []
    const view           = viewing(travel => seen.push(travel))
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(0)
    window.scrollTo(0, 800)
    view.drive.start()
    scrolled()
    view.frames.slice().forEach(run => run(12_000))
    expect([...new Set(seen)]).toStrictEqual([0])
    expect(contours.contoursAt(seen.at(-1)!, 0).filter(d => d.includes('NaN'))).toStrictEqual([])
  })
})

describe('the water’s roll', () => {
  it('rolls on from where it stood once the backdrop is stopped and started again', () => {
    const rolls: number[] = []
    const view            = viewing((_, roll) => rolls.push(roll))
    const tick            = (now: number): void => { view.frames.at(-1)!(now) }
    view.drive.start()
    for (const now of [1000, 1040]) tick(now)
    view.drive.stop()
    view.drive.start()
    for (const now of [600_000, 600_040]) tick(now)
    expect(rolls.map(roll => Math.round(roll * DEPTHS.period))).toStrictEqual([0, 40, 40, 80])
  })
})

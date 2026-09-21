import { describe, expect, it } from 'vitest'

import { DEPTHS, type View, contourAt, contoursAt, driving, inkAt } from '../../lib/shared/contours.ts'

/** Every depth one contour reaches, which is what has to stay on the plate. */
const depths = (path: string): number[] =>
  [...path.matchAll(/[ML][\d.]+ ([\d.]+)/gu)].map(([, y]) => Number(y))

/** Where one contour sits on average, which its own rise and fall moves. */
const middle = (path: string): number =>
  depths(path).reduce((sum, y) => sum + y, 0) / depths(path).length

/** Where one contour sits at its own left edge, which is what a roll or a scroll moves. */
const startsAt = (path: string): number => Number(/^M[\d.]+ ([\d.]+)/u.exec(path)![1])

/** Every crest one contour shows, which a surface built from several runs varies in height. */
const crestsOf = (path: string): number[] => {
  const ys = depths(path)
  return ys.filter((y, step) => step > 0 && step < ys.length - 1 && y < ys[step - 1]! && y <= ys[step + 1]!)
}

/** The furthest one line has moved between two points in the scroll. */
const moved = (index: number, from: number, to: number): number => {
  const other = depths(contourAt(index, to, 0))
  return Math.max(...depths(contourAt(index, from, 0)).map((y, step) => Math.abs(y - other[step]!)))
}

describe('the weight the contours carry', () => {
  it('picks the shallowest out by its width, which is what survives being sat behind type', () => {
    expect(inkAt(0).width).toBeGreaterThan(inkAt(1).width)
  })

  it('keeps every line near the paper, so nothing reads as a rule across a heading', () => {
    const drawn = [0, 1, 2, 3, 4].map(index => inkAt(index).opacity)
    expect(Math.max(...drawn)).toBeLessThanOrEqual(0.4)
    expect(Math.min(...drawn)).toBeGreaterThan(0)
  })

  it('sinks each contour further back than the one above it', () => {
    const deep = [1, 2, 3, 4].map(index => inkAt(index).opacity)
    expect(deep).toStrictEqual(deep.toSorted((one, other) => other - one))
  })
})

describe('the contours themselves', () => {
  it('draws one line for each depth the plate carries', () => {
    expect(contoursAt(0, 0)).toHaveLength(DEPTHS.lines)
  })

  it('samples every line from one edge of the span to the other', () => {
    const path = contourAt(0, 0, 0)
    expect(path.startsWith('M0 ')).toBe(true)
    expect(path).toContain(`L${DEPTHS.span} `)
  })

  // A page with little to scroll still has to read as water, which is what the roll is for.
  it('moves the water on its own, with nothing scrolled at all', () => {
    expect(startsAt(contourAt(0, 0, 0.25))).not.toBe(startsAt(contourAt(0, 0, 0)))
  })

  it('rolls each line at its own rate, so the set never reads as one shape moved', () => {
    const shifted = [0, 1, 2].map(index =>
      startsAt(contourAt(index, 0, 0.3)) - startsAt(contourAt(index, 0, 0)))
    expect(new Set(shifted.map(one => one.toFixed(2))).size).toBe(shifted.length)
  })

  it('rises and falls on its own clock, rather than only running side to side', () => {
    const sits = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map(roll => middle(contourAt(0, 0, roll)))
    expect(Math.max(...sits) - Math.min(...sits)).toBeGreaterThan(10)
  })

  it('gives its crests different heights, which is what a surface of several runs does', () => {
    const crests = crestsOf(contourAt(0, 0, 0))
    expect(crests.length).toBeGreaterThan(2)
    expect(Math.max(...crests) - Math.min(...crests)).toBeGreaterThan(4)
  })

  it('keeps the one line carrying real weight on top of the set', () => {
    const sits = [0, 1, 2, 3, 4].map(index => middle(contourAt(index, 0, 0)))
    expect(sits[0]).toBe(Math.min(...sits))
  })
})

describe('what the scroll does to the water', () => {
  it('opens the lines away from one another as the scroll goes down', () => {
    const apart = (travel: number): number =>
      middle(contourAt(4, travel, 0)) - middle(contourAt(0, travel, 0))
    expect(apart(RUN)).toBeGreaterThan(apart(0) + 40)
  })

  it('carries the whole surface across the screen as the scroll goes down', () => {
    expect(moved(0, 0, 0.1)).toBeGreaterThan(20)
  })

  it('carries the shallowest line furthest, so the set parts rather than sliding as one', () => {
    expect(moved(0, 0, 0.1)).toBeGreaterThan(moved(4, 0, 0.1))
  })

  it('keeps sweeping however far past its own run the page is scrolled', () => {
    expect(moved(0, 8, 8.1)).toBeGreaterThan(20)
  })

  it('keeps every line on the plate, however far the scroll and the turn have gone', () => {
    const drawn = [0, 0.25, 0.5, 0.75]
      .flatMap(roll => [0, 0.8, RUN, 6].flatMap(travel => contoursAt(travel, roll)))
      .flatMap(depths)
    expect(Math.min(...drawn)).toBeGreaterThan(0)
    expect(Math.max(...drawn)).toBeLessThan(DEPTHS.height)
  })
})

/** How many windows of scrolling open the set as far apart as it goes, as the module holds it. */
const RUN = 1.6

/** A window the driver can read, which hands back every frame it was asked for. */
function viewing(): View & { frames: ((now: number) => void)[], listeners: Map<string, () => void> } {
  const frames: ((now: number) => void)[] = []
  const listeners = new Map<string, () => void>()
  return {
    addEventListener      : (name, run) => { listeners.set(name, run) },
    cancelAnimationFrame  : () => { frames.length = 0 },
    frames,
    innerHeight           : 1000,
    listeners,
    removeEventListener   : name => { listeners.delete(name) },
    requestAnimationFrame : run => frames.push(run),
    scrollY               : 0
  }
}

describe('driving the backdrop', () => {
  it('reads the scroll once at the start, so the first frame is not blank', () => {
    const view = viewing()
    const seen: number[] = []
    driving(view, travel => seen.push(travel)).start()
    expect(seen).toStrictEqual([0])
  })

  it('reports the scroll in windows of the page, and follows the clock beside it', () => {
    const view = viewing()
    const seen: [number, number][] = []
    driving(view, (travel, roll) => seen.push([travel, roll])).start()
    view.scrollY = 800
    view.listeners.get('scroll')!()
    view.frames.slice().forEach(run => run(12_000))
    expect(seen.at(-1)![0]).toBeCloseTo(0.8, 2)
    expect(seen.some(([, roll]) => roll > 0)).toBe(true)
  })

  it('reads a scroll once a frame however many events the browser sends', () => {
    const view = viewing()
    driving(view, () => {}).start()
    const before = view.frames.length
    view.listeners.get('scroll')!()
    view.listeners.get('scroll')!()
    view.listeners.get('scroll')!()
    expect(view.frames.length - before).toBe(1)
  })

  it('keeps answering the wheel however far down the page a reader has gone', () => {
    const view = viewing()
    const seen: number[] = []
    const drive = driving(view, travel => seen.push(travel))
    view.scrollY = 99_000
    drive.start()
    expect(seen.at(-1)).toBe(99)
  })

  it('lets go of the window when the splash does', () => {
    const view  = viewing()
    const drive = driving(view, () => {})
    drive.start()
    drive.stop()
    expect(view.listeners.size).toBe(0)
    expect(view.frames).toHaveLength(0)
  })
})

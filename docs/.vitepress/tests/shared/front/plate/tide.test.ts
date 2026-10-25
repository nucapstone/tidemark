import { describe, expect, it } from 'vitest'

import { range }                            from '../../../../lib/shared/drawing/svg.ts'
import * as tide                            from '../../../../lib/shared/front/plate/tide.ts'
import { attributeOf, elementsIn, partsOf } from '../../../common/harness/markup.ts'
import { spread }                           from '../../../common/harness/measure.ts'

/**
 * A staff read upward from its datum at 300 on lines twenty high, where the
 * lowest section spans two lines of its question, the next one, and the top
 * one three.
 */
const LAID: tide.Laid = { floor: 300, line: 20, reach: 48, tops: [260, 240, 180], width: 320 }

/**
 * How far apart the highest and the lowest points of a traced line stand.
 */
const heightsOf = (drawn: string): number =>
  spread([...drawn.matchAll(/ (-?[\d.]+)(?= L|$)/gu)].map(([, y]) => Number(y)))

/**
 * The path the ruling draws as `mark`.
 */
const pathOf = (mark: string): string =>
  attributeOf(partsOf(elementsIn(tide.ruling(LAID)), `tr-${mark}`)[0]!, 'd')!

/**
 * Where the water stands at each frame of `seconds`, rising from rest at the
 * top of the staff toward a rung standing at `to`.
 */
const settled = (to: number, seconds: number): number[] => {
  let level: tide.Level = { a: 0, v: 0, y: 0 }
  return range(1 / 60, seconds, 1 / 60).map(() => {
    level = tide.risen(level, to, 1 / 60)
    return level.y
  })
}

/**
 * The height each tick of a ruled path stands at.
 */
const ticksIn = (drawn: string): number[] =>
  [...drawn.matchAll(/M[\d.]+ ([\d.]+)/gu)].map(([, y]) => Number(y))

describe('the staff the sections stand on', () => {
  it('ticks every half line from the datum to the top section, a longer tick marking each whole line', () => {
    expect(ticksIn(pathOf('tick'))).toStrictEqual([290, 270, 250, 230, 210, 190])
    expect(ticksIn(pathOf('tick-mid'))).toStrictEqual([280, 220, 200])
  })

  it('stands the rail from the top section’s edge to the datum, and the datum across the staff', () => {
    expect([pathOf('rail'), pathOf('datum')]).toStrictEqual(['M14 180 V300', 'M0 300 H320'])
  })

  it('runs each section’s graduation from the rail along its top edge until it clears the number', () => {
    expect(tide.graduations(LAID)).toStrictEqual(['M14 260 H48', 'M14 240 H48', 'M14 180 H48'])
  })

  it.each([
    { least: 20, lines: [5, 5, 6, 8],  rows: [5, 5, 6, 8],  stands: 'as they are where they already run that far'   },
    { least: 32, lines: [5, 5, 6, 8],  rows: [8, 8, 8, 8],  stands: 'evenly apart where every row is raised'        },
    { least: 32, lines: [5, 5, 6, 10], rows: [8, 8, 8, 10], stands: 'evenly apart below a row taller than the rest' },
    { least: 30, lines: [5, 5, 6, 8],  rows: [8, 8, 8, 8],  stands: 'evenly apart, running past the least height'  }
  ])('spreads the rows in whole lines to stand the rungs $stands', ({ least, lines, rows }) => {
    expect(tide.spread(lines, least)).toStrictEqual(rows)
  })
})

describe('the water behind First Soundings', () => {
  it('sets off from rest, so the first step moves it less than any after it', () => {
    const [first, second] = settled(400, 1 / 30)
    expect(first).toBeGreaterThan(0)
    expect(second! - first!).toBeGreaterThan(first!)
  })

  it('runs a few percent past the rung before it comes back', () => {
    const past = Math.max(...settled(400, 2)) / 400 - 1
    expect(past).toBeGreaterThan(0.02)
    expect(past).toBeLessThan(0.05)
  })

  it('settles at the rung within about a second and a half', () => {
    const heights = settled(400, 3)
    expect(Math.abs(heights[Math.round(1.4 * 60)]! - 400)).toBeLessThan(400 * 0.01)
  })

  it('lies flat save for its swells at rest, and choppier and tilted while it moves', () => {
    const still  = tide.waterline({ a: 0, v: 0, y: 200 }, 0, 300, 500)
    const moving = tide.waterline({ a: 5000, v: 400, y: 200 }, 0, 300, 500)
    expect(heightsOf(moving.line)).toBeGreaterThan(heightsOf(still.line))
    expect(still.top).toBeLessThan(200)
    expect(still.top + still.depth).toBe(500)
  })

  it('fills its body down to the datum and never below nothing', () => {
    expect(tide.waterline({ a: 0, v: 0, y: 600 }, 0, 300, 500).depth).toBe(0)
    expect(tide.waterline({ a: 0, v: 0, y: 200 }, 0, 300, 500).body.endsWith('Z')).toBe(true)
  })
})

import { hash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import * as found   from '../../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { layoutOf } from '../../../../../docs/.vitepress/lib/shared/front/pier/layout.ts'
import * as pier    from '../../../../../docs/.vitepress/lib/shared/front/pier/passes.ts'
import water        from '../../../../../docs/.vitepress/lib/shared/front/pier/water.json' with { type: 'json' }

const KEPT = found.tracesAt(found.PORTLAND).filter(trace => !trace.screened)
const DOTS = pier.PLACED

describe('the water at Maine State Pier', () => {
  it('preserves the checked hourly extremes and the order of both neighboring readings at NOAA 8418150', () => {
    const rows = Object.entries(water).toSorted(([a], [b]) => a.localeCompare(b))
    expect(hash('sha256', JSON.stringify(rows))).toBe('5c8f3a0e85dc2f46fc7eefaef722172251e72ce18743c8cf62cb313d03c88fd2')
  })

  it('pairs the hourly observations with exactly the retained passes by UTC minute', () => {
    expect(Object.keys(water).toSorted()).toStrictEqual(KEPT.map(trace => trace.time).toSorted())
    expect(DOTS.map(item => item.trace).toSorted((a, b) => a.time.localeCompare(b.time))).toStrictEqual(KEPT)
    expect(pier.OVERALL).toMatchObject({ mad: 2.1, median: 7.7, passes: KEPT.length })
  })

  it('rises in gauge order, returns in reverse order, and separates even tied levels', () => {
    const levels = DOTS.map(item => item.trace.level)
    expect(levels).toStrictEqual(levels.toSorted((a, b) => a - b))
    expect(DOTS.slice(1).every(({ rise }, i) => rise > DOTS[i]!.rise)).toBe(true)
    expect(DOTS.slice(1).every(({ ebb }, i) => ebb < DOTS[i]!.ebb)).toBe(true)
    expect(DOTS.every(({ rise, ebb }) => rise < ebb)).toBe(true)
  })

  it('puts observations at the measured fraction of their local range on the correct side of high water', () => {
    for (const { phase, trace } of DOTS) {
      const [bottom, top, before, after] = water[trace.time as keyof typeof water]!
      const lo = Math.min(bottom!, trace.level)
      const hi = Math.max(top!, trace.level)
      expect((after! - before!) * (0.5 - phase)).toBeGreaterThanOrEqual(0)
      expect(lo + (hi - lo) * (1 - Math.cos(2 * Math.PI * (phase - 0.03) / 0.94)) / 2).toBeCloseTo(trace.level)
    }
  })

  it.each(pier.BANDS)('takes the median and MAD over just the passes in [$low, $high)', band => {
    const traces = KEPT.filter(trace => trace.level >= band.low).filter(trace => trace.level < band.high)
    expect(band).toMatchObject({ ...found.spreadOf(traces.map(trace => trace.residual)), count: traces.length })
    expect(band.level).toBe(found.median(traces.map(trace => trace.level)))
    expect(pier.alongBar(band.median + band.mad) - pier.alongBar(band.median)).toBeCloseTo(band.mad / 12)
  })

  it.each([300, 390, 560, 688, 1000, 1920])('keeps all readings on the same scale at %i pixels', width => {
    const frame = layoutOf(width)
    expect(frame.y(0)).toBeCloseTo(frame.top + frame.height * 0.56, 1)
    const xs = frame.dots.map(([x]) => x)
    const ys = frame.dots.map(([, y]) => y)
    expect(Math.min(...xs)).toBeGreaterThan(frame.start)
    expect(Math.max(...xs)).toBeLessThan(frame.right)
    expect(Math.min(...ys)).toBeGreaterThan(frame.top)
    expect(Math.max(...ys)).toBeLessThan(frame.foot)
    expect(frame.dots.map(frame.nearest)).toStrictEqual(DOTS.map((_, i) => i))
  })
})

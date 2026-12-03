import { sum }                  from 'd3-array'
import { describe, expect, it } from 'vitest'

import * as predicted from '../../../../docs/.vitepress/lib/shared/findings/predicted.ts'
import * as tides     from '../../../../docs/.vitepress/lib/shared/findings/tides.ts'

const EASTPORT = predicted.checksAt('Eastport')

describe('the tide the two sets of constants sum to', () => {
  it.each(tides.STATIONS)('reads the constituents at %s in the order the figures draw them', station => {
    expect(predicted.checksAt(station).map(check => check.constituent)).toStrictEqual([...tides.WAVES])
  })

  it('sets the fit’s amplitude off NOAA’s by the millimeters they differ by', () => {
    const check = EASTPORT[0]!
    expect(predicted.amplitudeOf(check, 'noaa')).toBe(check.noaa_amplitude)
    expect(predicted.amplitudeOf(check)).toBeCloseTo(check.noaa_amplitude + check.amplitude / 10)
  })

  it('crests where a constituent has turned through its own lag', () => {
    const check = EASTPORT[0]!
    const crest = check.noaa_phase / 360 * tides.PERIODS.M2
    expect(predicted.turnOf(check, crest, 'noaa')).toBeCloseTo(0)
    expect(predicted.heightOf(check, crest, 'noaa')).toBeCloseTo(check.noaa_amplitude)
    expect(predicted.turnOf(check, crest)).toBeCloseTo(-check.phase)
  })

  it('sums the constituents to the tide and measures the fit’s miss in millimeters', () => {
    const [fit, noaa] = (['fit', 'noaa'] as const).map(side =>
      sum(EASTPORT, check => predicted.heightOf(check, 31, side)))
    expect(predicted.tideAt(31, 'Eastport')).toBeCloseTo(fit!)
    expect(predicted.missAt(31, 'Eastport')).toBeCloseTo((fit! - noaa!) * 10)
  })

  it('stacks the constituents from zero to the tide, each from where the last ended', () => {
    const stack = predicted.stackAt(31, 'Eastport')
    expect(stack.map(([from]) => from)).toStrictEqual([0, ...stack.slice(0, -1).map(([, to]) => to)])
    expect(stack.at(-1)![1]).toBeCloseTo(predicted.tideAt(31, 'Eastport'))
  })

  it.each(tides.STATIONS)('stands within its largest miss of NOAA’s at %s over a lunar month', station => {
    const { most, range } = predicted.MONTHS[station]!
    const misses          = Array.from(
      { length: 1000 },
      (_, at) => Math.abs(predicted.missAt(at * 0.7, station))
    )
    expect(Math.max(...misses)).toBeLessThanOrEqual(most + 0.05)
    expect(range).toBeLessThan(2 * sum(predicted.checksAt(station), check => predicted.amplitudeOf(check)))
  })
})

describe('the clock an hour reads as', () => {
  it.each([
    [0, 'Day 1, 00:00'],
    [23.999, 'Day 1, 23:59'],
    [48, 'Day 3, 00:00'],
    [61.5, 'Day 3, 13:30']
  ] as const)('writes hour %s as %s', (hour, said) => {
    expect(predicted.clockOf(hour)).toBe(said)
  })
})

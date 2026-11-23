import { describe, expect, it } from 'vitest'

import * as predicted from '../../../lib/shared/findings/predicted.ts'
import * as tides     from '../../../lib/shared/findings/tides.ts'

const EASTPORT = predicted.checksAt('Eastport')

describe('the tide the two sets of constants sum to', () => {
  it('reads each station’s constituents in the order the figures draw them', () => {
    for (const station of tides.STATIONS) {
      expect(predicted.checksAt(station).map(check => check.constituent)).toStrictEqual([...tides.WAVES])
    }
  })

  it('raises the fit’s amplitude on NOAA’s by the millimeters they part by', () => {
    const check = EASTPORT[0]!
    expect(predicted.amplitudeOf(check, 'noaa')).toBe(check.noaa_amplitude)
    expect(predicted.amplitudeOf(check)).toBeCloseTo(check.noaa_amplitude + check.amplitude / 10)
  })

  it('crests where a constituent has turned through its own lag', () => {
    const check = EASTPORT[0]!
    const crest = check.noaa_phase / 360 * tides.PERIODS['M2']!
    expect(predicted.turnOf(check, crest, 'noaa')).toBeCloseTo(0)
    expect(predicted.heightOf(check, crest, 'noaa')).toBeCloseTo(check.noaa_amplitude)
    expect(predicted.turnOf(check, crest)).toBeCloseTo(-check.phase)
  })

  it('sums the constituents to the tide and parts the two tides in millimeters', () => {
    const [fit, noaa] = (['fit', 'noaa'] as const).map(side =>
      EASTPORT.reduce((sum, check) => sum + predicted.heightOf(check, 31, side), 0))
    expect(predicted.tideAt(31, 'Eastport')).toBeCloseTo(fit!)
    expect(predicted.missAt(31, 'Eastport')).toBeCloseTo((fit! - noaa!) * 10)
  })

  it.each(tides.STATIONS)('never stands further from NOAA’s at %s over a lunar month than its largest miss', station => {
    const { most, range } = predicted.MONTHS[station]!
    const misses = Array.from({ length: 1000 }, (_, at) => Math.abs(predicted.missAt(at * 0.7, station)))
    expect(Math.max(...misses)).toBeLessThanOrEqual(most + 0.05)
    expect(range).toBeLessThan(2 * predicted.checksAt(station).reduce((sum, check) => sum + predicted.amplitudeOf(check), 0))
  })

  it.each([[0, 'Day 1, 00:00'], [48, 'Day 3, 00:00'], [61.5, 'Day 3, 13:30']] as const)('writes hour %s as %s', (hour, said) => {
    expect(predicted.clockOf(hour)).toBe(said)
  })
})

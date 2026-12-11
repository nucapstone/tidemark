import { describe, expect, it } from 'vitest'

import * as records from '../../../../docs/.vitepress/lib/shared/findings/records.ts'
import * as tides   from '../../../../docs/.vitepress/lib/shared/findings/tides.ts'

const [BROOK] = records.GAUGES
const LONGEST = records.GAUGES.at(-1)!

describe('the gauges the short records figure draws', () => {
  it('draws each gauge once, shortest record first', () => {
    const days = records.GAUGES.map(gauge => gauge.days)
    expect(days).toStrictEqual(days.toSorted((one, other) => one - other))
    expect(records.GAUGES.map(gauge => gauge.label).toSorted())
      .toStrictEqual([...new Set(tides.SHORT.map(row => row.label))].toSorted())
  })

  it.each(records.GAUGES)('names each departure’s worst wave at $label', ({ height, minutes, worst }) => {
    expect(height[worst.height]).toBe(Math.max(...tides.WAVES.map(wave => height[wave])))
    expect(minutes[worst.minutes]).toBe(Math.max(...tides.WAVES.map(wave => minutes[wave])))
  })

  it('lands every departure inside its target', () => {
    const departures = records.GAUGES.flatMap(({ height, minutes }) =>
      tides.WAVES.flatMap(wave => [height[wave], minutes[wave]]))
    expect(Math.max(...departures)).toBeLessThan(records.REACH)
  })

  it('names a gauge by its place alone unless another shares it', () => {
    expect(records.namedOf(BROOK!)).toBe('Lindsey Brook')
    expect(records.GAUGES.filter(gauge => gauge.place === 'Machias').map(gauge => records.namedOf(gauge)))
      .toStrictEqual(['Machias, radar', 'Machias, ultrasonic'])
  })

  it('writes a record’s length and its departures', () => {
    expect(records.daysOf(LONGEST)).toBe('1,219 days of record')
    expect(records.saidOf(BROOK!, 'M2')).toStrictEqual(['19.6 mm', '1.9 min'])
    expect(records.saidOf(BROOK!, 'K1')).toStrictEqual(['26.4 mm', '46 min'])
    expect(records.gaugeSaid({ ...BROOK!, stretches: 1 })).toContain('fit once at each NOAA station')
  })
})

describe('a departure’s timing as a reader reads it', () => {
  it.each([
    [0, '0.0 min'],
    [9.96, '10.0 min'],
    [10, '10 min']
  ] as const)('writes %s minutes as %s', (minutes, said) => {
    const gauge = { ...BROOK!, minutes: { ...BROOK!.minutes, M2: minutes } }
    expect(records.saidOf(gauge, 'M2')[1]).toBe(said)
  })
})

describe('where a departure lands', () => {
  it('lands on a square-root scale, the edge at the reach', () => {
    expect(records.outOf(0, 100)).toBe(0)
    expect(records.outOf(records.REACH / 4, 100)).toBe(50)
    expect(records.outOf(records.REACH * 2, 100)).toBe(100)
  })

  it('lands a wave right by its minutes and up by its millimeters', () => {
    const { at, wave } = records.hitsOf(BROOK!, 100)[1]!
    expect(wave).toBe('S2')
    expect(at).toStrictEqual([records.outOf(BROOK!.minutes.S2, 100), -records.outOf(BROOK!.height.S2, 100)])
  })

  it('moves heights apart in their order, none past an edge', () => {
    expect(records.spaced([0, 1, 2], 10, 0, 40)).toStrictEqual([0, 10, 20])
    expect(records.spaced([39, 38], 10, 0, 40)).toStrictEqual([40, 30])
  })

  it('moves heights past the top where the room between the edges is too little', () => {
    expect(records.spaced([0, 0, 0], 30, 0, 40)).toStrictEqual([-20, 10, 40])
  })
})

describe('how hits travel', () => {
  it('mixes two gauges on the scale the targets draw', () => {
    expect(records.mixed(BROOK!, LONGEST, 0).height.M2).toBeCloseTo(BROOK!.height.M2)
    expect(records.mixed(BROOK!, LONGEST, 1).height.M2).toBeCloseTo(LONGEST.height.M2)
    const halfway = (records.outOf(BROOK!.height.M2, 1) + records.outOf(LONGEST.height.M2, 1)) / 2
    expect(records.outOf(records.mixed(BROOK!, LONGEST, 0.5).height.M2, 1)).toBeCloseTo(halfway)
  })

  it('settles from the shortest record to the gauge’s own', () => {
    const shortest = records.settledAt(LONGEST, 0).height
    for (const wave of tides.WAVES) expect(shortest[wave]).toBeCloseTo(BROOK!.height[wave])
    expect(records.settledAt(LONGEST, 1)).toBe(LONGEST)
    const { height } = records.settledAt(LONGEST, 0.05)
    expect(height.M2).not.toBe(BROOK!.height.M2)
  })

  it('holds the shortest record where it stands', () => {
    const held = records.settledAt(BROOK!, 0.5).height
    for (const wave of tides.WAVES) expect(held[wave]).toBeCloseTo(BROOK!.height[wave])
  })
})

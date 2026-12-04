import { describe, expect, it } from 'vitest'

import * as tides from '../../../../docs/.vitepress/lib/shared/findings/tides.ts'

describe('the constituents the tide figures name', () => {
  it('draws each constituent checked against NOAA, and no other', () => {
    expect(tides.WAVES.toSorted()).toStrictEqual(tides.CONSTITUENTS)
  })

  it.each([
    ['K1', 'The moon and sun once a day, 23.93 h'],
    ['M2', 'The moon twice a day, 12.42 h'],
    ['N2', 'The moon’s changing distance, 12.66 h'],
    ['O1', 'The moon once a day, 25.82 h'],
    ['S2', 'The sun twice a day, 12.00 h']
  ] as const)('describes %s as %s', (name, described) => {
    expect(tides.describedOf(name)).toBe(described)
  })
})

describe('the timing a phase lag sets a constituent back by', () => {
  it.each([
    [360, 'M2', 12.4206 * 60],
    [30, 'S2', 60],
    [-30, 'S2', -60]
  ] as const)('reads %s degrees of %s', (degrees, name, minutes) => {
    expect(tides.minutesOf(degrees, name)).toBeCloseTo(minutes, 2)
  })
})

describe('the record lengths the short records figure draws', () => {
  it('groups every gauge sharing a length into one, shortest first', () => {
    const days = tides.LENGTHS.map(length => length.days)
    expect(days).toStrictEqual([...new Set(tides.SHORT.map(row => row.days))].toSorted((one, other) => one - other))
    expect(tides.LENGTHS.flatMap(length => length.gauges).toSorted()).toStrictEqual([...new Set(tides.SHORT.map(row => row.label))].toSorted())
  })

  it.for(tides.LENGTHS)('holds a departure of every constituent at the length of $days days', length => {
    expect(tides.CONSTITUENTS.filter(name => length.values[name]?.constituent !== name)).toStrictEqual([])
  })
})

describe('the gaps the gap figure names', () => {
  it.each([
    [0.5, '30 min'],
    [6, '6 h'],
    [48, '2 d']
  ] as const)('names a gap of %s hours %s', (hours, named) => {
    expect(tides.gapNamed(hours)).toBe(named)
  })

  it('names one station per row the check sets, in the order the table sets them', () => {
    expect(tides.STATIONS).toStrictEqual([...new Set(tides.CHECKED.map(row => row.label))].toSorted())
  })
})

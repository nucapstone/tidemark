import { mean, min, pairs } from 'd3-array'
import { describe, expect, it } from 'vitest'

import * as datums from '../../../../docs/.vitepress/lib/shared/network/datums.ts'

const PORTLAND = datums.seaFor('NWLON_8418150')

describe('the datum tables the figure reads', () => {
  it('keeps the six NOAA stations whose tables set mean lower low water against NAVD 88, west to east', () => {
    expect(datums.TABLES.map(table => table.label))
      .toStrictEqual(['Seavey Island', 'Wells', 'Portland', 'Bar Harbor', 'Cutler Farris Wharf', 'Eastport'])
    expect(datums.TABLES.every(table => table.below > 0)).toBe(true)
  })

  it('reads a station’s own table, the nearest one for a gauge that keeps none, and the westernmost for no gauge', () => {
    expect(PORTLAND.label).toBe('Portland')
    expect(datums.seaFor('Greenstream_tide_ME_RKL').label).toBe('Bar Harbor')
    expect(datums.seaFor('not a gauge').label).toBe(datums.TABLES[0]!.label)
  })

  it('reads each table once, so every figure shares one tide', () => {
    expect(datums.seaFor('NWLON_8418150')).toBe(PORTLAND)
    expect(datums.seasOf()).toContain(PORTLAND)
  })
})

describe('the tide on NAVD 88', () => {
  it('lifts the tide so each lunar day’s lower low averages to the table’s mean lower low water', () => {
    const lowOf = (day: number): number =>
      min(Array.from({ length: 100 }, (_, step) => datums.heightAt(PORTLAND, (day + step / 100) * datums.LUNAR)))!
    const days  = Array.from({ length: 300 }, (_, day) => lowOf(day))
    expect(mean(days)).toBeCloseTo(-PORTLAND.below, 1)
    expect(min(days)).toBeGreaterThanOrEqual(PORTLAND.low - 0.01)
  })

  it('holds every water of two lunar days within a centimeter of the year’s highest and lowest', () => {
    const turns = datums.turnsIn(PORTLAND, 2 * datums.LUNAR)
    expect(turns.every(turn => turn.height <= PORTLAND.high + 0.01)).toBe(true)
    expect(turns.every(turn => turn.height >= PORTLAND.low - 0.01)).toBe(true)
  })

  it('turns from high water to low water and back, four turns a lunar day', () => {
    const turns = datums.turnsIn(PORTLAND, 2 * datums.LUNAR)
    expect(turns.length).toBeGreaterThanOrEqual(7)
    expect(pairs(turns).every(([one, two]) => one.high !== two.high)).toBe(true)
  })

  it('rests on a high water inside the first lunar day and a half', () => {
    const start = datums.peakIn(PORTLAND, datums.LUNAR) - 5
    const rest  = datums.restOf(PORTLAND)
    const high  = datums.turnsIn(PORTLAND, start + 1.5 * datums.LUNAR).find(turn => turn.at === rest)
    expect(high?.high).toBe(true)
    expect(rest).toBeGreaterThan(start)
    expect(rest).toBeLessThan(start + 1.5 * datums.LUNAR)
  })
})

import { describe, expect, it } from 'vitest'

import { FETCHED }             from '../../../../docs/.vitepress/lib/shared/data/clone.ts'
import { type Tar, Unpacking } from '../../../../docs/.vitepress/lib/shared/data/unpack.ts'

/**
 * A release of two gauge tars, a manifest and a run of three cycles for the
 * passes, and one tar no place holds.
 */
const TARS: readonly Tar[] = [
  { asset: 'coops.tar.zst', from: 'CO-OPS', name: 'NOAA stations', place: 'series', tars: 1 },
  { asset: 'usgs.tar.zst', from: 'USGS', name: 'USGS gauges', place: 'series', tars: 1 },
  { asset: 'swot.tar.zst', from: 'PO.DAAC', name: 'Level 2 manifest', place: 'passes', tars: 1 },
  { asset: 'swot-1.tar.zst', from: 'PO.DAAC', name: 'Level 2 cycles', place: 'passes', tars: 3 },
  { asset: 'geoid.tar.zst', from: null, name: 'GEOID18', place: null, tars: 1 }
]

describe('an unpack', () => {
  const unpacking = new Unpacking(TARS)

  it('gives each tar one beat and a run of cycles six, each starting where the last ends', () => {
    expect([unpacking.beats, unpacking.starts, unpacking.total])
      .toStrictEqual([[1, 1, 1, 6, 1], [0, 1, 2, 3, 9], 10])
  })

  it('counts every tar a run stands for', () => {
    expect(unpacking.count).toBe(7)
  })

  it.each([[0, 0], [3, 0], [6, 0.5], [9, 1], [10, 1]])('has the run unpacked by beat %i as far as %f', (beat, done) => {
    expect(unpacking.done(3, beat)).toBe(done)
  })

  it.each([
    [0, { passes: 0, series: 0 }],
    [1, { passes: 0, series: 0.5 }],
    [6, { passes: 0.625, series: 1 }],
    [10, { passes: 1, series: 1 }]
  ])('fills each place by beat %i as far as the share of its tars unpacked', (beat, shares) => {
    expect(unpacking.shares(beat)).toStrictEqual(shares)
  })

  it('leaves out a place no tar fills', () => {
    expect(Object.keys(new Unpacking(TARS.slice(0, 2)).shares(0))).toStrictEqual([FETCHED[0]!.key])
  })

  it.each([[0, 0], [4, 3], [6, 4], [9, 6], [10, 7]])('has %i beats unpack %i tars, the cycles of a run counted whole', (beat, tars) => {
    expect(unpacking.unpacked(beat)).toBe(tars)
  })
})

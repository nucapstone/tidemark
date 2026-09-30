import { geoBounds, geoCircle } from 'd3-geo'
import { describe, expect, it } from 'vitest'

import { SHORE, lonLat }        from '../../../lib/shared/gauges/coast.ts'
import { footOf, ringPlate }    from '../../../lib/shared/schedule/ring.ts'
import { SCHEDULE }             from '../../../lib/shared/schedule/schemas.ts'
import * as schedule            from '../../../lib/shared/schedule/schedule.ts'
import * as svg                 from '../../../lib/shared/svg.ts'

const PLATE = ringPlate()

describe('the plate the ring map draws on', () => {
  it('takes in the frame around every place, inside its margin', () => {
    const { frame, margin } = SCHEDULE.ring
    for (const place of schedule.PLACES) {
      const [x, y] = PLATE.place(place)
      const reach  = PLATE.reach(place.latitude, frame)
      expect(x - reach).toBeGreaterThanOrEqual(margin - 1)
      expect(x + reach).toBeLessThanOrEqual(PLATE.width - margin + 1)
      expect(y - reach).toBeGreaterThanOrEqual(margin - 1)
      expect(y + reach).toBeLessThanOrEqual(PLATE.height - margin + 1)
    }
  })

  it('draws on land that reaches past the ring around every place, so no ring meets the land’s cut edge', () => {
    const [[west, south], [east, north]] = geoBounds(SHORE)
    const rings = schedule.PLACES.map(place => geoBounds(
      geoCircle().center(lonLat(place)).radius(schedule.SWATH.outer / schedule.RADIUS / svg.DEGREE)()))
    expect(Math.min(...rings.map(([[far]]) => far))).toBeGreaterThan(west)
    expect(Math.min(...rings.map(([[, far]]) => far))).toBeGreaterThan(south)
    expect(Math.max(...rings.map(([, [far]]) => far))).toBeLessThan(east)
    expect(Math.max(...rings.map(([, [, far]]) => far))).toBeLessThan(north)
  })

  it('stretches a distance by the secant of its latitude, as the projection does', () => {
    const ratio = PLATE.reach(45, 1000) / PLATE.reach(43, 1000)
    expect(ratio).toBeCloseTo(Math.cos(43 * Math.PI / 180) / Math.cos(45 * Math.PI / 180), 6)
  })

  it('carries a track for every pass the schedule holds, and traces the shore', () => {
    expect([...PLATE.tracks.keys()]).toStrictEqual([...schedule.PASSES.keys()])
    expect(PLATE.shore).toMatch(/^M/u)
    expect(PLATE.trace({ coordinates: [], type: 'MultiPoint' })).toBe('')
  })
})

describe('where a track runs nearest a place', () => {
  it.each([
    { at: [5, 3],  foot: [5, 0] },
    { at: [-4, 2], foot: [0, 0] },
    { at: [14, 1], foot: [10, 0] }
  ] as const)('finds $foot as the point of the track nearest $at', ({ at, foot }) => {
    expect(footOf(at, [[0, 0], [10, 0]])).toStrictEqual(foot)
  })

  it('reads a track of one point as that point, and a repeated point as no span', () => {
    expect(footOf([3, 3], [[1, 1]])).toStrictEqual([1, 1])
    expect(footOf([3, 3], [[1, 1], [1, 1]])).toStrictEqual([1, 1])
  })
})

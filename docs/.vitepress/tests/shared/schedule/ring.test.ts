import * as svg                 from '@tidemark/kit/drawing'
import { geoBounds, geoCircle } from 'd3-geo'
import { describe, expect, it } from 'vitest'

import { SHORE, lonLat }                     from '../../../lib/shared/gauges/map/coast.ts'
import { alongOf, footOf }                   from '../../../lib/shared/schedule/passes.ts'
import { ringPlate, runOn }                  from '../../../lib/shared/schedule/ring.ts'
import { SCHEDULE }                          from '../../../lib/shared/schedule/schemas.ts'
import * as schedule                         from '../../../lib/shared/schedule/schedule.ts'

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

  it('records the box the shore covers, which reaches past the plate on every side', () => {
    const [left, top, across, down] = PLATE.ground
    expect([left < 0, top < 0, left + across > PLATE.width, top + down > PLATE.height])
      .toStrictEqual([true, true, true, true])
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

describe('a track run on past the lines the fetch kept', () => {
  it('runs every track on to the edge of the coast it draws, or leaves an end already past it', () => {
    const [left, top, across, down] = PLATE.ground
    const gaps = ([x, y]: svg.Point) => [x - left, y - top, left + across - x, top + down - y]
    const ends = [...PLATE.tracks.values()].flatMap(track => [track[0]!, track.at(-1)!])
    expect(ends.map(end => Math.min(...gaps(end)) < 1e-6)).not.toContain(false)
  })

  it('follows a track it runs on within a quarter of a plate unit over the last 80', () => {
    const misses = [...schedule.PASSES.values()].flatMap(pass => {
      const flown = pass.track.map(PLATE.project)
      const kept  = flown.filter(point => svg.distance(point, flown.at(-1)!) >= 80)
      const [end, on] = [kept.at(-1)!, runOn(kept, [-1000, -1000, 3000, 3000])]
      const apart     = svg.distance(end, on)
      return flown.slice(kept.length).map(([x, y]) =>
        Math.abs((x - end[0]) * (on[1] - end[1]) - (y - end[1]) * (on[0] - end[0])) / apart)
    })
    expect(Math.max(...misses)).toBeLessThan(0.25)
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

  it.each([
    { along: 0, at: [-2, 1] },
    { along: 4, at: [4, -3] },
    { along: 16, at: [12, 6] }
  ] as const)('measures $along along a bent track to its point nearest $at', ({ along, at }) => {
    expect(alongOf(at, [[0, 0], [10, 0], [10, 10]])).toBe(along)
  })

  it('reads a track of one point as that point, and a repeated point as no span', () => {
    expect(footOf([3, 3], [[1, 1]])).toStrictEqual([1, 1])
    expect(footOf([3, 3], [[1, 1], [1, 1]])).toStrictEqual([1, 1])
  })
})

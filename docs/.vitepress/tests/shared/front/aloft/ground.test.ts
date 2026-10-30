import { distance }             from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { Ground }        from '../../../../lib/shared/front/aloft/ground.ts'
import * as schedule     from '../../../../lib/shared/schedule/schedule.ts'
import { NETWORK, WAYS } from '../../../common/front/cycle.ts'

const { plate }  = NETWORK
const WIDEST     = Ground.of(NETWORK.widest, plate)
const { height } = plate
/**
 * How far down the plate, as a share of its height, each way's track enters
 * and leaves it, a pass flying north entering at the foot.
 */
const ENTERS     = { north: [1, 0], south: [0, 1] } as const
/**
 * How far along each way's track, as a share of it, a level far above the
 * plate and one far below it hold to, a pass flying north ending at the top.
 */
const HELD       = { north: [1, 0], south: [0, 1] } as const

describe('a pass’s ground on the plate', () => {
  it('projects each pass once, keeping its ground for every drawing that reads it', () => {
    expect(Ground.of(NETWORK.widest, plate)).toBe(WIDEST)
  })

  it.each(WAYS)('runs the %s pass’s half swaths beside its track, as far apart as set', (_, flight) => {
    const ground                   = Ground.of(flight, plate)
    const [[left, far], [right]]   = ground.across(ground.length / 2)
    const gap                      = distance(left, right)
    const { inner, outer }         = schedule.SWATH
    expect(gap / distance(left, far)).toBeCloseTo(2 * inner / (outer - inner), 1)
    expect(distance(left, ground.nadir(ground.length / 2)) / gap).toBeCloseTo(0.5, 2)
  })

  it.each(WAYS)('enters the plate’s height on the side the %s pass flies in from', (way, flight) => {
    const ground         = Ground.of(flight, plate)
    const [enter, leave] = ground.shown({ height, top: 0 }).map(along => ground.nadir(along)[1] / height)
    expect(enter).toBeCloseTo(ENTERS[way][0], 4)
    expect(leave).toBeCloseTo(ENTERS[way][1], 4)
  })

  it.each(WAYS)('holds a level the %s pass never reaches to its track’s nearer end', (way, flight) => {
    const ground = Ground.of(flight, plate)
    const held   = [-10 * height, 10 * height].map(y => ground.level(y) / ground.length)
    expect(held).toStrictEqual([...HELD[way]])
  })

})

describe('a stretch of a pass’s ground', () => {
  it('measures the stretch a drawing shows once for each part it shows in turn', () => {
    const [part, other] = [{ height, top: 0 }, { height: height / 2, top: 0 }]
    const first         = WIDEST.shown(part)
    expect([WIDEST.shown({ ...part }), WIDEST.shown(other) === first, WIDEST.shown(part)])
      .toStrictEqual([first, false, first])
  })

  it('outlines each half swath over a stretch out along its inner edge and back along its outer edge', () => {
    const [from, to]  = [WIDEST.length / 3, WIDEST.length / 2]
    const outlines    = WIDEST.stretch(from, to)
    const ends        = WIDEST.across(from)
    expect(outlines.map(outline => [outline[0], outline.at(-1)]))
      .toStrictEqual(ends.map(([inner, outer]) => [inner, outer]))
    expect(new Set(outlines.map(outline => outline.length % 2))).toStrictEqual(new Set([0]))
  })

  it('runs the track over a stretch from the point at its start to the point at its end', () => {
    const tracked = WIDEST.tracked(10, 50)
    expect([tracked[0], tracked.at(-1)]).toStrictEqual([WIDEST.nadir(10), WIDEST.nadir(50)])
  })

  it('finds each place’s foot where the line across the swath through the place meets the track', () => {
    const place          = NETWORK.place(NETWORK.widest.covers[0]!)
    const foot           = WIDEST.foot(place)
    const [x, y]         = plate.at(place)
    const [footX, footY] = WIDEST.nadir(foot)
    const [aheadX, aheadY] = WIDEST.nadir(foot + 1)
    const dot            = (x - footX) * (aheadX - footX) + (y - footY) * (aheadY - footY)
    const across         = dot / distance([x, y], [footX, footY])
    expect([Math.abs(across) < 0.05, WIDEST.foot(place)]).toStrictEqual([true, foot])
  })
})

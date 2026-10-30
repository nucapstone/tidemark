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
    const ground                 = Ground.of(flight, plate)
    const middle                 = ground.length / 2
    const [[left, far], [right]] = ground.across(middle)
    const [nadir]                = ground.tracked(middle, middle)
    const gap                    = distance(left, right)
    const { inner, outer }       = schedule.SWATH
    expect(gap / distance(left, far)).toBeCloseTo(2 * inner / (outer - inner), 1)
    expect(distance(left, nadir!) / gap).toBeCloseTo(0.5, 2)
  })

  it.each(WAYS)('enters the plate’s height on the side the %s pass flies in from', (way, flight) => {
    const ground         = Ground.of(flight, plate)
    const tracked        = ground.tracked(...ground.shown({ height, top: 0 }))
    const [enter, leave] = [tracked[0]!, tracked.at(-1)!].map(([, y]) => y / height)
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

  it('runs the track over a stretch from midway across the gap at its start to midway at its end', () => {
    const tracked = WIDEST.tracked(10, 50)
    const middles = [10, 50].map(at => {
      const [[left], [right]] = WIDEST.across(at)
      return [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2]
    })
    expect([tracked[0], tracked.at(-1)].flatMap((point, index) => point!.map((value, axis) =>
      Math.abs(value - middles[index]![axis]!) < 0.05))).toStrictEqual([true, true, true, true])
  })

  it.each([
    ['the lowest of the whole track', () => true, Math.max(...WIDEST.track.map(([, y]) => y))],
    ['the lowest above the plate’s middle', ([, y]: readonly [number, number]) => y < height / 2,
      Math.max(...WIDEST.track.map(([, y]) => y).filter(y => y < height / 2))]
  ])('finds %s, beside how far along the track it lies', (_, open, lowest) => {
    const found = WIDEST.lowest(open)!
    const index = WIDEST.track.indexOf(found.point)
    expect([found.point[1], found.at]).toStrictEqual([lowest, WIDEST.along[index]])
  })

  it('finds no lowest point where the test lets none stand', () => {
    expect(WIDEST.lowest(() => false)).toBeUndefined()
  })

  it('steps along the track on whole steps from its start, however much of it a stretch shows', () => {
    expect([WIDEST.steps(12, 47, 10), WIDEST.steps(20, 40, 10)]).toStrictEqual([[20, 30, 40], [20, 30, 40]])
  })
})

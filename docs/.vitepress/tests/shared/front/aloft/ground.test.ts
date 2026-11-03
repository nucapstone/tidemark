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

/**
 * Whether a point stands on or past the plate's top or its foot.
 */
const beyond = ([, y]: readonly [number, number]): boolean => y <= 1e-6 || y >= height - 1e-6

describe('a pass’s ground on the plate', () => {
  it('projects each pass once, keeping its ground for every drawing that reads it', () => {
    expect(Ground.of(NETWORK.widest, plate)).toBe(WIDEST)
  })

  it.each(WAYS)('runs the %s pass’s half swaths beside its track, as far apart as set', (_, flight) => {
    const ground                 = Ground.of(flight, plate)
    const middle                 = ground.length / 2
    const [[left, far], [right]] = ground.across(middle)
    const gap                    = distance(left, right)
    const { inner, outer }       = schedule.SWATH
    expect(gap / distance(left, far)).toBeCloseTo(2 * inner / (outer - inner), 1)
    expect(distance(left, ground.nadir(middle)) / gap).toBeCloseTo(0.5, 2)
  })

  it.each(WAYS)('crosses the plate’s own height from the side the %s pass flies in from', (way, flight) => {
    const ground         = Ground.of(flight, plate)
    const [enter, leave] = ground.crossing.map(at => ground.nadir(at)[1] / height)
    expect([enter, leave]).toStrictEqual(ENTERS[way].map(share => expect.closeTo(share, 4)))
  })

  it.each(WAYS)('holds a level the %s pass never reaches to its track’s nearer end', (way, flight) => {
    const ground = Ground.of(flight, plate)
    const held   = [-10 * height, 10 * height].map(y => ground.level(y) / ground.length)
    expect(held).toStrictEqual([...HELD[way]])
  })

  it('finds a place’s foot where the line of the swath crossing it meets the track', () => {
    const place = NETWORK.place(NETWORK.widest.covers[0]!)
    expect(WIDEST.foot(plate.at(place))).toBe(plate.along(schedule.PASSES.get(NETWORK.widest.number)!)(place))
  })
})

describe('a stretch of a pass’s ground', () => {
  it('measures the stretch a drawing shows once for each part it shows in turn', () => {
    const [part, other] = [{ height, top: 0 }, { height: height / 2, top: 0 }]
    const first         = WIDEST.shown(part)
    expect([WIDEST.shown({ ...part }), WIDEST.shown(other) === first, WIDEST.shown(part)])
      .toStrictEqual([first, false, first])
  })

  it.each(WAYS)('runs the %s pass’s shown stretch on until a line across it stands outside the part shown',
    (_, flight) => {
      const ground         = Ground.of(flight, plate)
      const [enter, leave] = ground.shown({ height, top: 0 })
      const outside        = [enter, leave].map(at => ground.across(at).flat().every(beyond))
      expect([outside, enter < ground.crossing[0], leave > ground.crossing[1]])
        .toStrictEqual([[true, true], true, true])
    })

  it('outlines each half swath over a stretch, its inner edge the way the pass flies and its outer edge back',
    () => {
      const [left, right] = WIDEST.across(30)
      expect(WIDEST.stretch(30, 120).map(outline => [outline[0], outline.at(-1)]))
        .toStrictEqual([left, right])
    })

  it('outlines the whole swath over a stretch, one outer edge the way the pass flies and the other back',
    () => {
      const [[, left], [, right]] = WIDEST.across(30)
      const outline              = WIDEST.outline(30, 120)
      expect([outline[0], outline.at(-1)]).toStrictEqual([left, right])
    })

  it('runs each outer edge over a stretch in the order the pass flies', () => {
    const [[, outer]] = WIDEST.across(120)
    expect(WIDEST.rims(30, 120)[0]!.at(-1)).toStrictEqual(outer)
  })
})

import { DEGREE, type Point, between } from '@tidemark/kit/drawing'
import { describe, expect, it }       from 'vitest'

import { opacityOf }          from '../../../../lib/shared/drawing/paint.ts'
import { Ground }             from '../../../../lib/shared/front/aloft/ground.ts'
import { Backdrop }           from '../../../../lib/shared/front/cycle/backdrop.ts'
import type { Flight }        from '../../../../lib/shared/front/cycle/flight.ts'
import { SETTLING }           from '../../../../lib/shared/front/cycle/schemas.ts'
import * as cycle             from '../../../common/front/cycle.ts'
import * as markup            from '../../../common/harness/markup.ts'

const { NETWORK } = cycle
const { light }   = SETTLING.card

/**
 * Three passes flying each way, the first the cycle flies of each.
 */
const LEANING = (['north', 'south'] as const).flatMap(way => NETWORK.flights
  .filter(flight => flight.way === way).slice(0, 3).map(flight => ({ flight, number: flight.number, way })))

/**
 * The angle the line from `from` to `to` leans, in degrees, as the turn
 * clockwise on the screen carrying the downward line onto it, whichever way
 * the line runs.
 */
function leaning([x1, y1]: Point, [x2, y2]: Point): number {
  const downward = Math.sign(y2 - y1)
  return Math.atan2(downward * (x1 - x2), downward * (y2 - y1)) / DEGREE
}

/**
 * Each part of a backdrop's drawing that turns a pass's light, beside every
 * part the drawing holds.
 */
function turnsIn(backdrop: Backdrop): { held: markup.Held[], turns: markup.Held[] } {
  const held = markup.elementsIn(backdrop.drawn('a-under'))
  return { held, turns: held.filter(({ node }) => markup.attributeOf(node, 'transform') !== undefined) }
}

/**
 * The angle each pass's light leans beneath the card `time` days into the
 * cycle, read off the turn the drawing gives it.
 */
const turned = (time: number): number[] =>
  turnsIn(Backdrop.laid(cycle.lightingAt(time))).turns
    .map(({ node }) => markup.numbersOf(markup.attributeOf(node, 'transform'))[0]!)

/**
 * Each pass the plate lights `time` days into the cycle beside the angle its
 * swath leans there, read off the outline the plate draws as the line from
 * the middle of its near end to the middle of its far end.
 */
const outlined = (time: number): [Flight, number][] => NETWORK.flights.flatMap(flight =>
  cycle.passOf(cycle.swathsAt(time), flight).filter(({ node }) => node.tag === 'path').map(({ node }): [Flight, number] => {
    const corners = markup.numbersOf(markup.attributeOf(node, 'd'))
    const points  = Array.from({ length: corners.length / 2 }, (_, at): Point => [corners[2 * at]!, corners[2 * at + 1]!])
    const half    = points.length / 2
    const angle   = leaning(between(points[0]!, points.at(-1)!, 0.5), between(points[half - 1]!, points[half]!, 0.5))
    return [flight, angle]
  }))

/**
 * How many days into the cycle `flight`'s front has unrolled its swath across
 * the whole of the plate shown.
 */
function whole(flight: Flight): number {
  const ground = Ground.of(flight, NETWORK.plate)
  return flight.day + ground.paced(SETTLING.front).flown(ground.shown(cycle.LAYOUT.shown)[1]) + 0.01
}

describe('the sea beneath the card', () => {
  it('lays each pass as two half swaths, at its share of the light and turned as its track leans', () => {
    const passes          = [{ bearing: 12.5, share: 1 }, { bearing: -20, share: 0.5 }]
    const { held, turns } = turnsIn(new Backdrop(passes))
    expect(turns.map(({ node }) =>
      [markup.numbersOf(markup.attributeOf(node, 'transform'))[0], markup.attributeOf(node, 'opacity')]))
      .toStrictEqual(passes.map(({ bearing, share }) => [bearing, opacityOf(light.most * share)]))
    expect(held.filter(({ above }) => above.includes(turns[0]!.node))).toHaveLength(2)
  })

  it('lays the sea and its two depths with no light where no pass is lit', () => {
    const { held, turns } = turnsIn(new Backdrop())
    expect([markup.partsOf(held, 'tr-terrain-sea').length, markup.partsOf(held, 'tr-cycle-depth').length, turns.length])
      .toStrictEqual([1, 2, 0])
  })

  it('holds one pass at a share, leaning as its track leans across the plate', () => {
    expect(Backdrop.held(NETWORK.widest, NETWORK, light.rest).passes)
      .toStrictEqual([{ bearing: Ground.of(NETWORK.widest, NETWORK.plate).lean(), share: light.rest }])
  })
})

describe('the light beneath the card beside the plate’s', () => {
  it.each(LEANING)('leans pass $number’s light, flying $way, as the plate leans its whole swath', ({ flight }) => {
    const time  = whole(flight)
    const plate = outlined(time)
    const card  = turned(time)
    const at    = plate.findIndex(([lit]) => lit === flight)
    expect([card.length, at >= 0]).toStrictEqual([plate.length, true])
    expect(card[at]).toBeCloseTo(plate[at]![1], 1)
  })
})

import { maxIndex, mean, pairs } from 'd3-array'

import type { Aloft }           from '../../../lib/shared/front/aloft/aloft.ts'
import { Cycle }                from '../../../lib/shared/front/cycle/cycle.ts'
import type { Flight }          from '../../../lib/shared/front/cycle/flight.ts'
import { Frame, type Lighting } from '../../../lib/shared/front/cycle/frame.ts'
import { Layout }               from '../../../lib/shared/front/cycle/layout.ts'
import { Network }              from '../../../lib/shared/front/cycle/network.ts'
import type { Named }           from '../../../lib/shared/front/cycle/plate.ts'
import * as schemas             from '../../../lib/shared/front/cycle/schemas.ts'
import * as markup              from '../harness/markup.ts'

/**
 * The network every suite of the cycle's craft reads, built once for every
 * suite a worker runs.
 */
export const NETWORK = new Network()
/**
 * The plate drawn at its own size, as the page renders it before it is laid
 * out.
 */
export const LAYOUT = new Layout(NETWORK.plate)
/**
 * The ids a test's drawing of the plate gives its parts.
 */
export const NAMES: Named = { clip: 'a-clip', edge: 'a-edge', fade: 'a-fade', shore: 'a-shore' }
/**
 * The pass covering the most places each way, beside its way, for a case table
 * run once for each.
 */
export const WAYS = (['north', 'south'] as const).map(way => [way, NETWORK.flights
  .filter(flight => flight.way === way)
  .toSorted((one, other) => other.covers.length - one.covers.length)[0]!] as const)
/**
 * A moment in the middle of the longest stretch between two passes, where the
 * clock hurries and no pass's front sets off.
 */
export const QUIET = mean(NETWORK.flights.slice(...[0, 2].map(end => end + maxIndex(pairs(NETWORK.flights,
  (one, other) => other.day - one.day)))), flight => flight.day)!

/**
 * A frame drawn `time` days into lap `lap` of the cycle, where the ruler marks
 * the day by `playhead`, or by its bar where none is given.
 */
export const flownAt = (time: number, playhead?: schemas.Ruling['playhead'], lap = 1): Frame =>
  new Frame(NETWORK, LAYOUT, { cycle: new Cycle(NETWORK, time, lap) }, schemas.headed(playhead))

/**
 * What a playhead reads `time` days into lap `lap` of the cycle, with the ruler
 * marking the day by `playhead`, which also settles the rings.
 */
export function lightingAt(time: number, playhead: schemas.Ruling['playhead'], lap = 1): Lighting {
  const spec = schemas.headed(playhead)
  return { cycle: new Cycle(NETWORK, time, lap, spec), layout: LAYOUT, network: NETWORK, spec }
}

/**
 * What `take` lays on the plate `time` days into lap `lap` of the cycle.
 */
export const swathsAt = (take: Aloft, time: number, lap = 1): string =>
  take.swaths(lightingAt(time, take, lap), NAMES)

/**
 * Every element a take of the craft lays on the plate for `flight`, inside the
 * group its number names, or none where the take lays nothing for it.
 */
export function passOf(drawn: string, flight: Flight): markup.Held[] {
  const held  = markup.elementsIn(drawn)
  const group = held.find(({ node }) => markup.attributeOf(node, 'data-pass') === String(flight.number))
  return group ? held.filter(({ above }) => above.includes(group.node)) : []
}

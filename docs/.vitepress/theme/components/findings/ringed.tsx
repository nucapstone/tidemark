import { distance } from '@tidemark/kit/drawing'
import { least }    from 'd3-array'
import type { VNode } from 'vue'

import { centimeters }                 from '../../../lib/shared/common/lengths.ts'
import { MOVED, type Moved, outgrows } from '../../../lib/shared/findings/gauges.ts'
import type { Spot }                   from './beside.ts'
import { tableOf }                     from './figure.tsx'
import { PAD, platedOf }               from './spots.ts'

/**
 * How near a pointer comes to a gauge's middle, in pixels, before the gauge
 * lights where its ring is smaller than that.
 */
const REACH = 16

/**
 * One gauge as the rings' map draws it, its record beside its place, the
 * radii of its ring, its move, and its datum, each disc's area in proportion
 * to its centimeters, whether its move rounds to nothing, and whether its
 * datum reaches past its ring.
 */
export interface Ringed {
  readonly datum : number
  readonly dot   : number
  readonly moved : Moved
  readonly past  : boolean
  readonly ring  : number
  readonly spot  : Spot
  readonly still : boolean
}

/**
 * The radius of a speck, in pixels, which a move that rounds to nothing takes
 * and a ring of no spread keeps, so a speck always sits inside its ring.
 */
const SPECK = 1.5

/**
 * Whether a move falls under the half millimeter the readout rounds to.
 */
const stillOf = (move: number): boolean => Math.abs(move) < 0.05

/**
 * Lays every gauge holding a pass out on a map `width` by `height`, each
 * disc's radius the square root of its centimeters at `scale` pixels, a move
 * that rounds to nothing a speck, beside the shore and the transform setting
 * it inside the plate's padding.
 */
export function ringsOf(width: number, height: number, scale: number): { inset: string, rings: readonly Ringed[], shore: string } {
  const { shore, spots } = platedOf(width, height)
  const radius = (value: number): number => scale * Math.sqrt(Math.abs(value))
  const rings  = MOVED.flatMap(moved => {
    const spot  = spots.find(one => one.station === moved.station)
    const still = stillOf(moved.move)
    return spot
      ? [{ datum: radius(moved.datum ?? 0), dot: still ? SPECK : radius(moved.move), moved, past: outgrows(moved), ring: Math.max(SPECK, radius(moved.spread)), spot, still }]
      : []
  })
  return { inset: `translate(${PAD},${PAD})`, rings, shore }
}

/**
 * Finds the gauge whose middle lies nearest the pointer, within its ring or
 * within `REACH` where its ring is smaller, or `null` where none lies that
 * near, on a map `width` pixels wide drawn into the box `box`.
 */
export function nearestOf(rings: readonly Ringed[], event: MouseEvent, box: DOMRect, width: number): Ringed | null {
  const scale = width / box.width
  const point = [(event.clientX - box.left) * scale, (event.clientY - box.top) * scale] as const
  const best  = least(rings, one => distance([one.spot.x, one.spot.y], point))
  return best && distance([best.spot.x, best.spot.y], point) < Math.max(REACH, best.ring) ? best : null
}

/**
 * Writes how a gauge's move and its datum compare with its spread.
 */
export function verdictOf({ moved, past, still }: Ringed): string {
  const share = Math.round(Math.abs(moved.move) / moved.spread * 100)
  const moves = still
    ? 'The screen leaves the median where it stands, inside the ring.'
    : `The screen moves the median ${centimeters(Math.abs(moved.move))}, ${share}% of the spread, inside the ring.`
  if (moved.datum === null) return moves
  return past
    ? `${moves} The datum’s uncertainty, ±${centimeters(moved.datum)}, runs ${Math.round(moved.datum / moved.spread)} times past it.`
    : `${moves} The datum’s uncertainty, ±${centimeters(moved.datum)}, sits inside it too.`
}

/**
 * The count and the words over the map: how many of the screen's moves sit
 * inside their ring, and which gauges' datums reach past theirs.
 */
export const HEADLINE: readonly [count: string, words: string] = (() => {
  const inside = MOVED.filter(one => Math.abs(one.move) <= one.spread).length
  const past   = MOVED.filter(outgrows).map(one => one.name)
  const datums = past.length === 0
    ? 'and no datum’s uncertainty reaches past its ring.'
    : `and only the datum at ${past.join(' and ')} reaches past its ring.`
  return [`${inside} of ${MOVED.length}`, `screen moves sit inside the spread of their gauge’s passes, ${datums}`]
})()

/**
 * The readout's slots, each a small capital name beside how it writes a
 * gauge's value, in the order they settle after the name.
 */
export const SLOTS: readonly (readonly [name: string, valued: (one: Moved) => string])[] = [
  ['Spread', one => centimeters(one.spread)],
  ['Screen move', one => centimeters(one.move, { signed: true })],
  ['Datum', one => one.datum === null ? 'None' : `±${centimeters(one.datum)}`]
]

/**
 * The words a gauge's mark reads out as.
 */
export const labelOf = ({ moved }: Ringed): string =>
  `${moved.name}, spread ${centimeters(moved.spread)}, screen moves the median ${centimeters(moved.move, { signed: true })}`

/**
 * Sets every gauge's numbers as a table, west to east.
 */
export const tabled = (): VNode[] => tableOf(
  ['Gauge', 'Passes', 'Set aside', 'Spread (MAD)', 'Screen move', 'Datum ±'],
  MOVED.map(one => [
    one.name, one.passes, one.set, centimeters(one.spread), centimeters(one.move, { signed: true }),
    one.datum === null ? '' : centimeters(one.datum)
  ])
)

import * as svg    from '@tidemark/kit/drawing'
import { extent } from 'd3-array'

import { COASTLINE, SHORE, mapping } from '../gauges/map/coast.ts'
import { STATIONS }                  from '../gauges/map/stations.ts'

/**
 * The plate the small map's coast is traced on once, with every gauge of the
 * catalog inside it, which the drawn map scales and moves across.
 */
export const PLATE = { height: 400, margin: 50, width: 600 } as const

const COAST = mapping(STATIONS, PLATE)

/**
 * The coast on the plate as one path.
 */
export const LAND = COAST.trace(SHORE)

/**
 * Where each gauge of the catalog stands on the plate.
 */
export const STANDS: ReadonlyMap<string, svg.Point> =
  new Map(STATIONS.map(station => [station.station, COAST.place(station)]))

/**
 * How far up and down the plate the traced land runs, a little inside its own
 * cut edges, which no view of the map shows.
 */
export const REACH: readonly [top: number, bottom: number] = (() => {
  const [top, bottom] = extent(COASTLINE.flatMap(ring => ring.map(([longitude, latitude]) => COAST.place({ latitude, longitude })[1])))
  return [top! + 5, bottom! - 5]
})()

/**
 * `at` held far enough inside `from` and `to` that a view reaching `half`
 * either side of it shows nothing past them, or their middle where the view
 * is the wider.
 */
export const inside = (at: number, half: number, from: number, to: number): number =>
  to - from <= 2 * half ? (from + to) / 2 : svg.clamp(at, from + half, to - half)

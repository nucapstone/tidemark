import type { GeoGeometryObjects, GeoPermissibleObjects } from 'd3-geo'

import * as svg         from '@tidemark/kit/drawing'
import * as coast       from '../../gauges/map/coast.ts'
import { PALETTE }      from '../../identity/palette.ts'
import { PREVIEW }      from '../../preview/schemas.ts'
import type { Context } from './kit.ts'

/**
 * What one part of the Earth draws: its definitions, and the marks it lays.
 */
export interface Part {
  defs  : readonly string[]
  marks : readonly string[]
}

/**
 * Where the Earth stands on a card: the dawn, its middle and radius, the place
 * any longitude and latitude falls on its surface, and the way north runs
 * across it, beside the scope its ids take, the masks it reads, and the path
 * any shape takes on it.
 */
export interface Surface {
  context : Context
  dawn    : svg.Point
  earth   : svg.Point
  north   : svg.Point
  place   : (point: readonly [number, number]) => svg.Point | null
  radius  : number
  sheet   : (name: string, children: readonly string[]) => string
  traced  : (shape: GeoPermissibleObjects) => string
}

export const { height: H, width: W } = PREVIEW
export const APRICOT  = PALETTE.apricot
export const CASHMERE = PALETTE.cashmere
export const DEEP     = PALETTE['toronto-deep']
export const MID      = PALETTE['toronto-mid']
export const PALE     = PALETTE.ground
export const SKY      = PALETTE['toronto-pale']
/**
 * A stroke drawn as a line, rounded at its ends and its joins.
 */
export const LINE     = { 'fill': 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const
/**
 * The box the site's coastline is cut to, in degrees west, east, south, and
 * north.
 */
export const SPAN     = coast.COASTLINE.flat().reduce<[number, number, number, number]>(([w, e, s, n], [lon, lat]) =>
  [Math.min(w, lon), Math.max(e, lon), Math.min(s, lat), Math.max(n, lat)], [180, -180, 90, -90])
/**
 * The gulf's middle, between the edges of that box.
 */
export const GULF     = [(SPAN[0] + SPAN[1]) / 2, (SPAN[2] + SPAN[3]) / 2] as const
/**
 * The shore without the box's edges, which the land's rings run along inland
 * and which are no part of the shore.
 */
export const SHORE: GeoGeometryObjects = {
  coordinates: coast.COASTLINE.flatMap(ring => {
    const runs: [number, number][][] = [[]]
    ring.forEach((point, at) => {
      const next  = ring[(at + 1) % ring.length]!
      const boxed = point[0] === next[0] && (point[0] === SPAN[0] || point[0] === SPAN[1])
        || point[1] === next[1] && (point[1] === SPAN[2] || point[1] === SPAN[3])
      runs.at(-1)!.push([point[0], point[1]])
      if (boxed) runs.push([])
    })
    return runs.filter(run => run.length > 1)
  }),
  type: 'MultiLineString'
}

/**
 * The box `[w, e, s, n]` in degrees as `place` lays it, each edge drawn through
 * `steps` points, as one closed path.
 */
export function boxOf(place: Surface['place'], [w, e, s, n]: readonly [number, number, number, number], steps: number): string {
  const edge = (from: readonly [number, number], to: readonly [number, number]): svg.Point[] => svg.range(0, steps - 1, 1)
    .map(k => place([from[0] + (to[0] - from[0]) * k / steps, from[1] + (to[1] - from[1]) * k / steps])!)
  return svg.polygon([...edge([w, s], [e, s]), ...edge([e, s], [e, n]), ...edge([e, n], [w, n]), ...edge([w, n], [w, s])])
}

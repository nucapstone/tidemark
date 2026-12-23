/**
 * The fall of slide 6's globe onto Maine: how large the globe stands on the way,
 * how far each of its parts has faded and the map has come in, and Maine's
 * coast carried from the globe onto the map.
 */
import { type Point, clamp, cubicInOut, lerp, sineInOut } from '@tidemark/kit/drawing'

import { quadInOut } from './eased.ts'
import { fx } from './motion.ts'

/**
 * The seconds the fall takes, the share the globe draws in toward Maine while
 * its mesh winds, and the seconds the swell of the Kennebec's gauges takes as
 * the passes are said not to cover them, with how much larger they grow.
 */
export const FALL = 1.3
const DRAWN_IN = 0.12
const SWELL = { grown: 0.6, length: 0.7 } as const

/**
 * A point of Maine's coast, where it stands on the globe and on the flat map.
 */
export interface Carried {
  globe: Point
  map: Point
}

/**
 * Where the globe stands `p` of the way through its fall, its mesh wound to
 * `day` of the cycle's 21, ending `end` times its resting size: how far it has
 * come, its scale at rest and now, the opacity of the whole globe, of its mesh
 * and graticule, and of its land, the map's opacity until the globe covers its
 * panel, and how far the coast has been carried onto the map.
 */
export function falling(day: number, end: number, p: number) {
  const resting = 1 + DRAWN_IN * cubicInOut(day / 21)
  const way = sineInOut(p)
  const late = clamp((p - 0.55) / 0.45)
  return {
    carried: cubicInOut((way - 0.3) / 0.7),
    globe: 1 - late * late,
    land: 1 - cubicInOut(way / 0.4),
    map: late,
    resting,
    scale: resting * (end / resting) ** way,
    tracks: 1 - cubicInOut((way - 0.15) / 0.4),
    way
  }
}

/**
 * The path of each of the coast's `lines`, each point at `place`.
 */
export const traced = (lines: readonly (readonly Carried[])[], place: (point: Carried) => Point): string =>
  lines.map(line => `M${line.map(point => place(point).map(fx).join()).join('L')}`).join('')

/**
 * The path of the coast `share` of the way from the globe, as `onGlobe` moves
 * its points there, to the map, as `onMap` lays them.
 */
export function carriedPath(
  lines   : readonly (readonly Carried[])[],
  onGlobe : (point: Point) => Point,
  onMap   : (point: Point) => Point,
  share   : number
): string {
  return traced(lines, ({ globe, map }) => {
    const [from, to] = [onGlobe(globe), onMap(map)]
    return [lerp(from[0], to[0], share), lerp(from[1], to[1], share)]
  })
}

/**
 * How much larger than itself a gauge of the Kennebec stands `seconds` into its
 * swell.
 */
export function swell(seconds: number): number {
  const half = (2 * seconds) / SWELL.length
  if (half <= 0 || half >= 2) return 1
  return 1 + SWELL.grown * (half < 1 ? quadInOut(half) : 1 - quadInOut(half - 1))
}

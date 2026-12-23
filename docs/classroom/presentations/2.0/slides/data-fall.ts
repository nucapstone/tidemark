/**
 * The fall of slide 6's globe onto Maine: how large the globe stands on the way,
 * how far each of its parts has faded and the map has come in, and Maine's
 * coast carried from the globe onto the map.
 */
import { type Point, clamp, cubicInOut, lerp, sineInOut } from '@tidemark/kit/drawing'

import { Plate } from '../../../../.vitepress/lib/shared/front/cycle/plate.ts'
import { SETTLING } from '../../../../.vitepress/lib/shared/front/cycle/schemas.ts'
import { GAUGES } from '../../stage/gauges.ts'
import { quadInOut } from './eased.ts'
import { fx } from './motion.ts'

/**
 * How far past the map plate's sides the coast the fall carries runs, in stage
 * units.
 */
const REACH = 260
/**
 * The stage frame Maine's coast is inked in, west, south, and north of which the
 * shore is a cut through the land rather than a coast.
 */
const INKED = { bottom: 810.6, left: 472, top: 93 } as const

/**
 * The shore of the map's plate, `height` by `width`, cut `REACH` past its
 * sides, farther than the map's own, since the falling globe draws the coast
 * east of the map in toward Maine.
 */
export const widened = ({ height, width }: Plate): string =>
  new Plate(GAUGES, { ...SETTLING.plate, height, pad: 0, reach: REACH, width }).shore

/**
 * Sets the stroke of the `ring` round Maine `p` of the way through the fall, at
 * the globe's `resting` scale and its `scale` now, and turns the rim of its
 * `disc` as bright and heavy once the fall starts.
 */
export function rimmed(
  disc: SVGElement,
  ring: SVGElement,
  p: number,
  { resting, scale }: { resting: number; scale: number },
  width: number
): void {
  const stroke = `${fx(width * Math.sqrt(resting * scale))}px`
  ring.style.strokeWidth = stroke
  disc.classList.toggle('tk-is-falling', p > 0)
  disc.style.strokeWidth = p > 0 ? stroke : ''
}

/**
 * The seconds the fall takes, the share the globe draws in toward Maine while
 * its mesh winds, and the seconds the swell of the Kennebec's gauges takes as
 * the passes are said not to cover them, with how much larger they grow.
 */
export const FALL = 1.3
const DRAWN_IN = 0.12
const SWELL = { grown: 0.6, length: 0.7 } as const
/**
 * The stroke of Maine's coast on the globe, beside its stroke on the map.
 */
const SHORE = { globe: 0.8, map: 1.1 } as const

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
 * The runs of the coast's `lines` that stand on the map inside the inked frame,
 * each of two points or more.
 */
export function inked(lines: readonly (readonly Carried[])[]): Carried[][] {
  return lines.flatMap(line => {
    const runs: Carried[][] = [[]]
    for (const point of line) {
      const [x, y] = point.map
      if (x >= INKED.left && y >= INKED.top && y <= INKED.bottom) runs.at(-1)!.push(point)
      else runs.push([])
    }
    return runs.filter(run => run.length > 1)
  })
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
  lines: readonly (readonly Carried[])[],
  onGlobe: (point: Point) => Point,
  onMap: (point: Point) => Point,
  share: number
): string {
  return traced(lines, ({ globe, map }) => {
    const [from, to] = [onGlobe(globe), onMap(map)]
    return [lerp(from[0], to[0], share), lerp(from[1], to[1], share)]
  })
}

/**
 * The painter of Maine's coast `p` of the way through the fall, at the stage
 * `at` gives: it stands on the globe as `maine` until the fall starts, then
 * shows as `carried`, the path of `lines` on its way from where `moved` puts
 * the globe's points to where `laid` puts the map's.
 */
export function carrier(
  lines: readonly (readonly Carried[])[],
  maine: SVGElement,
  carried: SVGElement
): (p: number, at: ReturnType<typeof falling>, moved: (point: Point) => Point, laid: (point: Point) => Point) => void {
  return (p, at, moved, laid) => {
    const going = p > 0 && p < 1
    maine.setAttribute('visibility', p > 0 ? 'hidden' : 'visible')
    maine.style.strokeWidth = `${(SHORE.globe * at.resting).toFixed(2)}px`
    carried.setAttribute('visibility', going ? 'visible' : 'hidden')
    if (!going) return
    carried.setAttribute('d', carriedPath(lines, moved, laid, at.carried))
    carried.style.setProperty('--dt-carried', `${fx(100 * at.carried)}%`)
    carried.style.strokeWidth = `${lerp(SHORE.globe * at.resting, SHORE.map, at.carried).toFixed(2)}px`
  }
}

/**
 * Whether a disc of radius `r` about (`x`, `y`) covers every corner of `panel`.
 */
export const covers = (
  [left, top, width, height]: readonly [number, number, number, number],
  [x, y]: Point,
  r: number
): boolean => [left, left + width].every(cx => [top, top + height].every(cy => Math.hypot(cx - x, cy - y) < r))

/**
 * How much larger than itself a gauge of the Kennebec stands `seconds` into its
 * swell.
 */
export function swell(seconds: number): number {
  const half = (2 * seconds) / SWELL.length
  if (half <= 0 || half >= 2) return 1
  return 1 + SWELL.grown * (half < 1 ? quadInOut(half) : 1 - quadInOut(half - 1))
}

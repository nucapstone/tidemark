/**
 * The water's timing and its parts as the closing cue draws them: when the
 * water rises, stands, breaks, and drains, the swell along its surface and
 * the sheet's edge as it drains, and the bubbles, beads, and rivulets, each
 * drawing its numbers from the cue's seed in the order written.
 */
import * as svg             from '../../../../.vitepress/lib/shared/svg.ts'
import { smoothstep }       from '../../../../.vitepress/lib/shared/timing.ts'
import { H, W }             from '../../stage/schemas.ts'
import type { Bead, Water } from './water.ts'

/**
 * A bubble rising through the water: where it starts across, its size, when
 * it starts and how fast it rises, its sway, when the surface passed it, the
 * hundredths of it last shown, and its mark.
 */
export interface Bubble {
  at   : number
  dot  : SVGCircleElement
  pace : number
  r    : number
  seen : number
  sway : number
  wet  : number
  x    : number
}

/**
 * A bead the draining water leaves: the bead, its sheet's edge below it, when
 * it started showing, the phase of its pace, and whether it slides on.
 */
export interface Drop extends Bead {
  edge    : number
  from    : number
  phase   : number
  sliding : boolean
}

/**
 * A rivulet left as the sheet drains: where it runs, the sheet's edge below
 * it, where its top starts, its lean, when it starts and how fast its top
 * drains, and its line's points.
 */
export interface Streak {
  at     : number
  from   : number
  lean   : number
  lip    : number
  pace   : number
  points : DOMPoint[]
  line   : SVGPolylineElement
  x      : number
}

/**
 * How long the cue runs, in seconds, and the seed its draws start from.
 */
export const CUE = { length: 4.2, seed: 59 } as const
/**
 * How many points a rivulet's curve is drawn through.
 */
export const RUN = 9
/**
 * When the water starts to rise, stands at the top, breaks over it, and
 * starts to drain, in seconds.
 */
export const TIDE = { crest: 1.42, drain: 1.62, full: 1.4, rise: 0.12 } as const
/**
 * How far below the wet image's edge the surface stands, and how tall the
 * image is.
 */
export const WET = { lift: 420, tall: H + 600 } as const

/**
 * The beads the draining water leaves, scattered over the glass, each drawing
 * its numbers from `random` in the order written, the sheet's edge below each
 * from `edge`.
 */
export const beadsOf = (
  water  : Water,
  random : () => number,
  edge   : (x: number) => number
): Drop[] => Array.from({ length: 150 }, () => {
  const x       = random() * W
  const r       = random() < 0.85 ? 2.5 + random() * 4.5 : 7 + random() * 6
  const bead    = water.bead(x, random() * H, r)
  const sliding = r > 7 && random() < 0.7
  return Object.assign(bead, { edge: edge(x) * 0.35, from: -1, phase: random() * svg.TAU, sliding })
})

/**
 * The cue's bubbles, rising inside the water, each drawing its numbers from
 * `random` in the order written.
 */
export const bubblesOf = (water: Water, random: () => number): Bubble[] => Array.from({ length: 50 }, () => {
  const x    = random() * W
  const r    = 3 + random() * 8
  const at   = TIDE.rise + random() * 1.5
  const pace = 120 + random() * 200
  const sway = random() * svg.TAU
  const dot  = svg.node('circle', {
    'class'          : 'tk-water-light tk-water-line',
    'fill-opacity'   : 0.05,
    'opacity'        : 0,
    'r'              : +r.toFixed(1),
    'stroke-opacity' : 0.32,
    'stroke-width'   : 1.5
  }, water.under)
  return { at, dot, pace, r, seen: 0, sway, wet: -1, x }
})

/**
 * The water's surface at `t`: below the frame until it rises, over the top
 * while it stands full, and falling away faster and faster as it drains.
 */
export const levelAt = (t: number): number => {
  if (t < TIDE.rise) return H + 70
  if (t < TIDE.full) return svg.lerp(H + 70, -90, smoothstep((t - TIDE.rise) / (TIDE.full - TIDE.rise)))
  return t < TIDE.drain ? -90 : -90 + (H + 260) * svg.clamp((t - TIDE.drain) / 2.3) ** 1.5
}

/**
 * The clock the beads and rivulets keep: the cue's own to 3.2 seconds, then
 * slowing smoothly to a stop as the cue ends.
 */
export const restAt = (t: number): number => {
  const x = svg.clamp(t - 3.2)
  return Math.min(t, 3.2) + x - x ** 3 + x ** 4 / 2
}

/**
 * The edge of a sheet of water on glass below its height at `x`: a slow swell
 * along it, and tongues of water clinging higher here and there.
 */
export function sheetEdge(random: () => number): (x: number) => number {
  const swells = [0, 1, 2].map(() =>
    [random() * svg.TAU, 0.003 + random() * 0.007, 8 + random() * 14] as const)
  const tongues = Array.from({ length: 9 }, () =>
    [random() * W, 45 + random() * 60, 10 + random() * 30] as const)
  return x => swells.reduce((sum, [phase, f, a]) => sum + a * Math.sin(x * f + phase), 0)
    - tongues.reduce((sum, [at, wide, tall]) => sum + tall * Math.exp(-(((x - at) / wide) ** 2)), 0)
}

/**
 * The rivulets the draining sheet leaves, each drawing its numbers from
 * `random` in the order written, the sheet's edge below each from `edge`.
 */
export const streaksOf = (
  water  : Water,
  random : () => number,
  edge   : (x: number) => number
): Streak[] => Array.from({ length: 14 }, () => {
  const x    = 30 + random() * (W - 60)
  const lean = (random() - 0.5) * 10
  const at   = TIDE.drain + random() * 0.4
  const pace = 90 + random() * 150
  const line = svg.node('polyline', {
    'stroke-opacity' : 0.16,
    'stroke-width'   : +(2.5 + random() * 4.5).toFixed(1),
    'style'          : 'visibility: hidden'
  }, water.trails)
  const lip    = edge(x) * 0.35
  const points = Array.from({ length: RUN }, () =>
    line.points.appendItem(line.ownerSVGElement!.createSVGPoint()))
  return { at, from: -90 + lip, lean, line, lip, pace, points, x }
})

/**
 * The surface's own swell at `x`, low and slow.
 */
export const swellAt = (x: number, t: number): number =>
  5 * Math.sin(x * 0.011 + t * 3.1) + 3 * Math.sin(x * 0.029 - t * 4.6 + 1.3)

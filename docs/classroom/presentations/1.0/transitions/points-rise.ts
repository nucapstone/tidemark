/**
 * The transition after slide 8, Points Rise to the Horizon: slide 8's
 * estimates drop onto its line for z, the line parts where slide 9's title
 * will stand, and its two halves rise to become the arms of slide 9's horizon,
 * so nothing drawn ever crosses the title.
 */
import * as svg                                        from '../../../../.vitepress/lib/shared/svg.ts'
import { cubicInOut }                                  from '../../../../.vitepress/lib/shared/timing.ts'
import { H, W }                                        from '../../stage/schemas.ts'
import { opacityOf, uid }                              from '../../stage/svg.ts'
import * as geometry                                   from '../../transition/geometry.ts'
import { colorOf }                                     from '../../transition/look.ts'
import { type Mask, type Reading, away, maskOf, take } from '../../transition/take.ts'
import type { Moment }                                 from '../../transition/transition.ts'

/**
 * One arm of a horizon, a lens drawn as two mirrored curves: where it runs, the
 * height of its middle, and how thick it is at any point along it.
 */
interface Arm {
  thick : (x: number) => number
  x0    : number
  x1    : number
  y     : number
}

/**
 * One of slide 8's estimates drawn in the veil: where it stands and where it
 * stands now, where it lands along its arm, and when it drops onto the line
 * and when it rises to the horizon.
 */
interface Dot {
  ax   : number
  cx   : number
  cy   : number
  dot  : SVGCircleElement
  drop : number
  rise : number
  x    : number
  y    : number
}

/**
 * What the transition reads of both slides and draws in the veil.
 */
interface Parts {
  all     : SVGRectElement
  below   : SVGRectElement
  edge    : SVGLinearGradientElement
  horizon : SVGPathElement
  mask    : Mask
  ribbons : Ribbon[]
  sides   : Dot[][]
  Z       : number
}

/**
 * One arm drawn as a ribbon along its points: the arm, its outline's points,
 * the dots it runs through, its taper at each step, and each step across.
 */
interface Ribbon {
  arm     : Arm
  corners : DOMPoint[]
  ribbon  : SVGPolygonElement
  side    : Dot[]
  taper   : number[]
  xs      : number[]
}

/**
 * How many steps each arm's ribbon is drawn in.
 */
const STEPS = 64

/**
 * A horizon's arms, one for each run of its path, left to right.
 */
const armsOf = (horizon: SVGPathElement): Arm[] => horizon.getAttribute('d')!.split(/(?=M)/u)
  .map(run => {
    const v  = geometry.numbers(run)
    const at = (s: number, axis: number): number =>
      geometry.bezier(s, v[axis]!, v[axis + 2]!, v[axis + 4]!, v[axis + 6]!)
    return {
      // The thickness at `x` is twice the curve's height off the middle there, found by halving along the
      // curve.
      thick(x: number): number {
        let [lo, hi] = [0, 1]
        for (let n = 0; n < 24; n++) {
          const mid = (lo + hi) / 2
          if (at(mid, 0) < x) lo = mid
          else hi = mid
        }
        return 2 * Math.abs(v[1]! - at(lo, 1))
      },
      x0 : Math.min(v[0]!, v[6]!),
      x1 : Math.max(v[0]!, v[6]!),
      y  : v[1]!
    }
  })
  .toSorted((one, other) => one.x0 - other.x0)

/**
 * Draws `ribbon` `land` of the way from 2.5 thick to its lens's own taper, its
 * middle running through its points and held level out to the arm's two ends.
 */
function laid({ arm, corners, side, taper, xs }: Ribbon, land: number): void {
  let k = -1
  for (let j = 0; j <= STEPS; j++) {
    const x = xs[j]!
    while (k < side.length - 1 && side[k + 1]!.cx < x) k++
    const before  = side[Math.max(k, 0)]!
    const after   = side[Math.min(k + 1, side.length - 1)]!
    const ax      = k < 0 ? arm.x0 : before.cx
    const bx      = k + 1 >= side.length ? arm.x1 : after.cx
    const middle  = svg.lerp(before.cy, after.cy, bx > ax ? svg.clamp((x - ax) / (bx - ax)) : 0)
    const thick   = svg.lerp(2.5, taper[j]!, land)
    corners[j]!.x = corners[2 * STEPS + 1 - j]!.x = x
    corners[j]!.y = middle - thick / 2
    corners[2 * STEPS + 1 - j]!.y = middle + thick / 2
  }
}

/**
 * Reads both slides and draws the veil's parts: each arm as a ribbon, 2.5
 * thick at first and the lens's own taper at the end, and the soft edge slide
 * 9 comes up from the foot behind.
 */
function parted({ defs, from, layer, to }: Reading): Parts {
  const horizon = to.querySelector<SVGPathElement>('.tk-horizon')!
  const arms    = armsOf(horizon)
  const sides   = scattered(from, arms, layer)
  const ribbons = arms.map((arm, s): Ribbon => {
    const xs     = Array.from({ length: STEPS + 1 }, (_, j) => svg.lerp(arm.x0, arm.x1, j / STEPS))
    const ribbon = svg.node('polygon', { fill: colorOf(horizon, 'fill') }, layer)
    return {
      arm     : arm,
      corners : [...xs, ...xs].map(() => ribbon.points.appendItem(from.createSVGPoint())),
      ribbon  : ribbon,
      side    : sides[s]!,
      taper   : xs.map(x => arm.thick(x)),
      xs      : xs
    }
  })
  const mask = maskOf(defs)
  const edge = svg.node('linearGradient', {
    gradientUnits : 'userSpaceOnUse',
    id            : uid('rise'),
    x1            : 0,
    x2            : 0
  }, defs)
  for (const [offset, strength] of [[0, 0], [1, 1]]) svg.node('stop', {
    'offset'       : offset,
    'stop-color'   : '#fff',
    'stop-opacity' : strength
  }, edge)
  const below = svg.node('rect', { fill: `url(#${edge.id})`, width: W + 20, x: -10 }, mask.g)
  return {
    all     : mask.whole(),
    below   : below,
    edge    : edge,
    horizon : horizon,
    mask    : mask,
    ribbons : ribbons,
    sides   : sides,
    Z       : from.querySelector<SVGLineElement>('.tk-offset')!.y1.baseVal.value
  }
}

/**
 * The drawing of each moment: the estimates dropping onto the line for z,
 * parting and rising to the horizon's height, melting into the arms as they
 * arrive, and slide 9 coming up beneath them.
 */
function rising({ all, below, edge, horizon, mask, ribbons, sides, Z }: Parts): Moment {
  const look    = getComputedStyle(horizon)
  const settled = Number(look.fillOpacity) * Number(look.opacity)
  const Hy      = ribbons[0]!.arm.y
  return (t, incoming, out) => {
    away(horizon)
    out.style.opacity = opacityOf(1 - cubicInOut((t - 0.04) / 0.42))
    const part        = cubicInOut((t - 0.2) / 0.3)
    for (const side of sides) {
      for (const dot of side) {
        dot.cx                   = svg.lerp(dot.x, dot.ax, part)
        const dropped            = svg.lerp(dot.y, Z, cubicInOut((t - dot.drop) / 0.2))
        dot.cy                   = svg.lerp(dropped, Hy, cubicInOut((t - dot.rise) / 0.3))
        dot.dot.cx.baseVal.value = dot.cx
        dot.dot.cy.baseVal.value = dot.cy
        // A point melts into the arm once it has nearly arrived.
        dot.dot.r.baseVal.value = 4.5 * (1 - cubicInOut((t - dot.rise - 0.16) / 0.2))
      }
    }
    const land = cubicInOut((t - 0.62) / 0.32)
    for (const ribbon of ribbons) {
      laid(ribbon, land)
      ribbon.ribbon.style.opacity = opacityOf(svg.clamp((t - 0.22) / 0.12) * svg.lerp(1, settled, land))
    }
    // Slide 9 comes up from the foot behind a soft edge that stops short of the title until the arms are
    // home.
    const top                  = svg.lerp(H + 80, 300, cubicInOut((t - 0.4) / 0.34))
    below.y.baseVal.value      = top - 70
    below.height.baseVal.value = H + 90 - top
    edge.y1.baseVal.value      = top - 70
    edge.y2.baseVal.value      = top
    all.style.opacity          = opacityOf(cubicInOut((t - 0.68) / 0.26))
    mask.on(incoming)
  }
}

/**
 * Slide 8's estimates as dots in the veil, left to right, the first half for
 * the left arm and the rest for the right, each dropping in its turn and the
 * arms rising from their outer ends in, as if the horizon were drawn toward
 * the title.
 */
function scattered(from: SVGSVGElement, arms: readonly Arm[], layer: SVGGElement): Dot[][] {
  const shown = [...from.querySelectorAll<SVGCircleElement>('.tk-estimate')]
    .filter(estimate => estimate.style.opacity !== '0')
  const dots = shown
    .map(estimate => geometry.lengthsOf(estimate.cx, estimate.cy))
    .toSorted((one, other) => one[0] - other[0])
  const [x0, x1] = [dots[0]![0], dots.at(-1)![0]]
  const half     = Math.ceil(dots.length / 2)
  return [dots.slice(0, half), dots.slice(half)].map((side, s) => side.map(([x, y], k): Dot => {
    const share = k / Math.max(1, side.length - 1)
    return {
      ax   : svg.lerp(arms[s]!.x0 + 14, arms[s]!.x1 - 14, share),
      cx   : x,
      cy   : y,
      dot  : svg.node('circle', { cx: x, cy: y, fill: colorOf(shown[0]!, 'fill'), r: 4.5 }, layer),
      drop : 0.02 + 0.12 * (x - x0) / Math.max(1, x1 - x0),
      rise : 0.4 + 0.1 * (s ? share : 1 - share),
      x,
      y
    }
  }))
}

export const POINTS_RISE = take({
  build    : reading => rising(parted(reading)),
  cue      : 'breathDroneD',
  cueAt    : 0,
  duration : 2200,
  name     : 'Points Rise to the Horizon'
})

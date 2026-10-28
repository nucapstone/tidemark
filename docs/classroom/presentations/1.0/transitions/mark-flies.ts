/**
 * The transition after slide 4, The Mark Takes Flight: slide 4's rings gather
 * into its goal disk, the disk becomes SWOT, and SWOT flies to where slide 5's
 * first pass waits for it.
 */
import * as svg                     from '../../../../.vitepress/lib/shared/drawing/svg.ts'
import { cubicInOut, smoothstep }   from '../../../../.vitepress/lib/shared/drawing/timing.ts'
import { bearing, opacityOf }       from '../../stage/svg.ts'
import * as geometry                from '../../transition/geometry.ts'
import { copyOf }                   from '../../transition/look.ts'
import { type Reading, away, take } from '../../transition/take.ts'
import type { Moment }              from '../../transition/transition.ts'

/**
 * A cubic Bézier's four controls along one axis.
 */
type Controls = readonly [number, number, number, number]

/**
 * What the transition reads of both slides and draws in the veil: slide 4's
 * disk, its rings, and the gauge's mark, a copy of each in the veil, the
 * disk's radius, and SWOT as slide 5 parks it, a copy of it in the veil, and
 * the curve it flies along each axis.
 */
interface Parts {
  R      : number
  anchor : SVGGElement | null
  disk   : SVGCircleElement
  dot    : SVGGraphicsElement | null
  flier  : SVGGElement
  goal   : SVGCircleElement
  loops  : { copy: SVGCircleElement, r: number }[]
  parked : SVGGElement
  rings  : SVGCircleElement[]
  xs     : Controls
  ys     : Controls
}

/**
 * How much larger SWOT stands as it opens out of the disk than where it lands.
 */
const BIG = 1.8

/**
 * The curve SWOT flies from `start` to where `parks` sets it down, as the four
 * controls of a cubic Bézier along each axis, ending heading up the pass's
 * track.
 */
function flight([cx, cy]: svg.Point, parks: DOMMatrix): [Controls, Controls] {
  const heading  = Math.atan2(parks.b, parks.a) - 90 * svg.DEGREE
  const [ux, uy] = [Math.cos(heading), Math.sin(heading)]
  return [[cx, cx + 130, parks.e - ux * 190, parks.e], [cy, cy + 230, parks.f - uy * 190, parks.f]]
}

/**
 * The drawing of each moment: the rings closing on the disk's edge, the disk
 * drawing in to SWOT's middle as SWOT opens out of it, and SWOT carried from
 * the disk's middle along one curve that ends heading up the pass's track.
 */
function flying({ anchor, disk, dot, flier, goal, loops, parked, R, rings, xs, ys }: Parts): Moment {
  const pose   = flier.transform.baseVal.initialize(flier.ownerSVGElement!.createSVGTransform())
  const placed = flier.ownerSVGElement!.createSVGMatrix()
  return (t, incoming, out) => {
    away(disk)
    away(dot)
    away(parked)
    for (const ring of rings) away(ring)
    out.style.opacity      = opacityOf(1 - cubicInOut((t - 0.04) / 0.34))
    incoming.style.opacity = opacityOf(cubicInOut((t - 0.46) / 0.4))
    for (let k = 0; k < loops.length; k++) {
      const close                    = cubicInOut((t - 0.02 - (loops.length - 1 - k) * 0.04) / 0.3)
      loops[k]!.copy.r.baseVal.value = svg.lerp(loops[k]!.r, R, close)
      loops[k]!.copy.style.opacity   = opacityOf(1 - smoothstep((close - 0.6) / 0.4))
    }
    const become         = cubicInOut((t - 0.22) / 0.22)
    goal.r.baseVal.value = svg.lerp(R, 12, become)
    goal.style.opacity   = opacityOf(1 - become)
    if (anchor) anchor.style.opacity = opacityOf(1 - become)
    const fly   = cubicInOut((t - 0.4) / 0.48)
    const ahead = Math.max(fly, 0.001)
    const turn  = bearing(slope(ahead, ...xs), slope(ahead, ...ys)) * svg.DEGREE
    const k     = svg.lerp(BIG, 1, fly) * svg.lerp(0.5, 1, become)
    placed.a    = placed.d = k * Math.cos(turn)
    placed.b    = k * Math.sin(turn)
    placed.c    = -placed.b
    placed.e    = geometry.bezier(fly, ...xs)
    placed.f    = geometry.bezier(fly, ...ys)
    pose.setMatrix(placed)
    flier.style.opacity = opacityOf(smoothstep(svg.clamp((t - 0.26) / 0.14)))
  }
}

/**
 * Reads both slides and draws the veil's parts: each ring a copy where it
 * stands, the disk and the gauge's mark, and SWOT as slide 5 parks it, the one
 * craft slide 5 shows while its first pass waits.
 */
function parted({ from, layer, to }: Reading): Parts {
  const disk  = from.querySelector<SVGCircleElement>('.tk-goal-disk')!
  const rings = [...from.querySelectorAll<SVGCircleElement>('.tk-ring-study')]
    .toSorted((one, other) => one.r.baseVal.value - other.r.baseVal.value)
  const dot      = from.querySelector<SVGGraphicsElement>('.tr-gauge-anchor')
  const parked   = [...to.querySelectorAll<SVGGElement>('.craft')].find(craft => craft.style.opacity !== '0')!
  const [xs, ys] = flight(geometry.centerOf(disk, from), geometry.matrixOf(parked, to))
  // The copies go into the veil in the order they stack: the rings, the disk, the mark, and SWOT over them.
  const loops = rings.map(ring => ({
    copy : copyOf(ring, from, layer).firstElementChild as SVGCircleElement,
    r    : ring.r.baseVal.value
  }))
  const goal   = copyOf(disk, from, layer).firstElementChild as SVGCircleElement
  const anchor = dot ? copyOf(dot, from, layer) : null
  const flier  = copyOf(parked, to, layer).firstElementChild as SVGGElement
  return { anchor, disk, dot, flier, goal, loops, parked, R: disk.r.baseVal.value, rings, xs, ys }
}

/**
 * The slope of a cubic Bézier at `s` through its four controls.
 */
const slope = (s: number, a: number, b: number, c: number, e: number): number =>
  3 * ((1 - s) ** 2 * (b - a) + 2 * (1 - s) * s * (c - b) + s * s * (e - c))

export const MARK_FLIES = take({
  build    : reading => flying(parted(reading)),
  cue      : 'markFlightA',
  cueAt    : 0,
  duration : 2400,
  name     : 'The Mark Takes Flight'
})

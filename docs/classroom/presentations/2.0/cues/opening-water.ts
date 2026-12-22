/**
 * The water of slide 1's cue: it climbs the frame, its swells running from the
 * staff, then calms and gathers into the banner's bounds.
 */
import { clamp, cubicInOut, cubicOut, lerp, node } from '@tidemark/kit/drawing'

import { H, W } from '../../stage/schemas.ts'
import { opacityOf, uid } from '../../stage/svg.ts'
import { share } from './clock.ts'
import { MARKS } from './staff.ts'

/**
 * Where the banner the water gathers into stands.
 */
interface Band {
  foot : number
  left : number
  top  : number
  wide : number
}

/**
 * When the water first shows, and when it starts to lift into the banner.
 */
export const FLOOD = 621
const LIFT = 2422
/**
 * The light on the water's surface, and under it: each stroke's width, its
 * opacity, how far under the surface it runs, and how far its swells run ahead.
 */
const LIGHT = 'light-dark(var(--tm-ground-lift),var(--tm-toronto-pale))'
const SPAN = (2784 - LIFT) / 0.744
const UNDER = [
  { drop: 40, lag: 300, opacity: 0.16, wide: 18 },
  { drop: 110, lag: 650, opacity: 0.08, wide: 30 }
] as const

/**
 * The flood darkens from the pale surface toward the foot of the page.
 */
function depth(water: SVGGElement): string {
  const id = uid('flood')
  const pool = node('linearGradient', { id, x1: 0, x2: 0, y1: 0, y2: 1 }, node('defs', {}, water))
  const stops = [
    [0, 'light-dark(var(--tm-toronto-pale),var(--tm-toronto))', 0.8],
    [0.3, 'light-dark(var(--tm-toronto),var(--tm-toronto-deep))', 0.9],
    [1, 'light-dark(var(--tm-toronto-deep),var(--tm-toronto-night))', 0.97]
  ] as const
  for (const [offset, color, opacity] of stops) {
    node('stop', { offset, 'stop-color': color, 'stop-opacity': opacity }, pool)
  }
  return id
}

/**
 * The height from the highest crest of `points` to their lowest trough.
 */
function height(points: readonly (readonly [number, number])[]): number {
  const ys = points.map(([, y]) => y)
  return Math.max(...ys) - Math.min(...ys)
}

const line = (points: readonly (readonly [number, number])[]): string =>
  points.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')

/**
 * The swells' clock, which slows to a stop through the lift, so the surface
 * settles as it calms.
 */
function slowed(ms: number): number {
  if (ms <= LIFT) return ms
  const u = clamp((ms - LIFT) / SPAN)
  return LIFT + SPAN * (u < 0.5 ? u - u ** 4 : 0.5 - (1 - u) ** 4)
}

/**
 * The low swells travel from the staff. A `quiet` surface takes no ripple from
 * a mark sounded once the lift has begun.
 */
function swell(ms: number, quiet: boolean, x: number): number {
  const s = ms / 1000
  let y = 14 * Math.sin(x / 170 - s * 2.1) + 6 * Math.sin(x / 67 - s * 3.7 + 1.3) + 2.5 * Math.sin(x / 31 + s * 3.1)
  for (const at of MARKS) {
    const age = ms - at
    if (age < 0 || age > 1100 || (quiet && at >= LIFT)) continue
    y -= 10 * cubicInOut(clamp(age / 80)) * (1 - age / 1100) * Math.exp(-(((x - 24 - age * 0.8) / 120) ** 2))
  }
  return y
}

/**
 * The surface from `x0` to `x1`, its swells at `calm` of their height about
 * `level`.
 */
function surface(calm: number, level: number, ms: number, quiet: boolean, x0: number, x1: number): [number, number][] {
  return Array.from({ length: 161 }, (_, k) => {
    const x = lerp(x0, x1, k / 160)
    return [x, level + calm * swell(ms, quiet, x)]
  })
}

/**
 * A quiet surface that, once `crest` is given, keeps `calm` of that height from
 * crest to trough, so the height falls on every frame of the lift.
 */
function settled(calm: number, level: number, ms: number, x0: number, x1: number, crest?: number): [number, number][] {
  if (crest === undefined) return surface(calm, level, ms, true, x0, x1)
  const raw = surface(1, 0, ms, true, x0, x1)
  const k = (calm * crest) / (height(raw) || 1)
  return raw.map(([x, y]) => [x, level + k * y])
}

/**
 * The water's two edges at `ms`, the swells' clock and calm, and the sides the
 * water has drawn in to on its way into `band`.
 */
function shape(band: Band, crests: { bed: number; front: number }, ms: number) {
  // The water's shape holds still while it is unseen
  const wet = Math.max(ms, FLOOD)
  const f = cubicInOut(share(wet, FLOOD, 2160))
  const lift = cubicInOut(share(wet, LIFT, LIFT + SPAN))
  const floor = cubicInOut(share(wet, LIFT, LIFT + 0.93 * SPAN))
  const sides = cubicInOut(share(lift, 0.7, 1))
  const x0 = band.left * sides
  const x1 = lerp(W, band.left + band.wide, sides)
  const level = lerp(lerp(H + 20, 430, f), band.top, lift)
  const calm = 1 - lift
  const clocked = slowed(wet)
  const lifting = wet > LIFT
  const front = settled(calm, level, clocked, x0, x1, lifting ? crests.front : undefined)
  const bed = settled(
    0.9 * calm,
    lerp(H + 30, band.foot, floor),
    clocked + 400,
    x0,
    x1,
    lifting ? crests.bed : undefined
  )
  return { bed, calm, clocked, front, level, x0, x1 }
}

/**
 * Draws the water into `water` and returns its painter. The water gathers into
 * the banner `svg` already draws.
 */
export function flood(svg: SVGSVGElement, water: SVGGElement): (ms: number) => void {
  const id = depth(water)
  const stroke = (wide: number, opacity: number): SVGPathElement =>
    node(
      'path',
      { fill: 'none', stroke: LIGHT, 'stroke-linecap': 'round', 'stroke-opacity': opacity, 'stroke-width': wide },
      water
    )
  const back = node(
    'path',
    { fill: 'light-dark(var(--tm-toronto-pale),var(--tm-toronto-deep))', 'fill-opacity': 0.5 },
    water
  )
  const sea = node('path', { fill: `url(#${id})` }, water)
  const under = UNDER.map(({ drop, lag, opacity, wide }) => ({ drop, lag, path: stroke(wide, opacity) }))
  const tint = node('path', { class: 'tk-band' }, water)
  const sheen = stroke(9, 0.28)
  const foam = stroke(2.5, 0.9)
  const rect = svg.querySelector<SVGRectElement>('rect.tk-band')
  const left = Number(rect?.getAttribute('x') ?? 36)
  const top = Number(rect?.getAttribute('y') ?? 36)
  const band = {
    foot : top + Number(rect?.getAttribute('height') ?? 264),
    left : left,
    top  : top,
    wide : Number(rect?.getAttribute('width') ?? W - 2 * left)
  }
  const crests = {
    bed: height(surface(1, 0, LIFT + 400, true, 0, W)),
    front: height(surface(1, 0, LIFT, true, 0, W))
  }

  return ms => {
    const { bed, calm, clocked, front, level, x0, x1 } = shape(band, crests, ms)
    const returned = line(bed.toReversed()).replace('M', 'L')
    sea.setAttribute('d', `${line(front)}${returned}Z`)
    tint.setAttribute('d', `${line(front)}${returned}Z`)
    tint.style.opacity = opacityOf(cubicOut(share(ms, LIFT, LIFT + SPAN)))
    back.setAttribute('d', `${line(surface(0.8 * calm, level - 11, clocked + 900, false, x0, x1))}${returned}Z`)
    for (const { drop, lag, path } of under) {
      path.setAttribute('d', line(surface(0.7 * calm, level + drop, clocked + lag, false, x0, x1)))
    }
    sheen.setAttribute('d', line(front.map(([x, y]) => [x, y + 8])))
    foam.setAttribute('d', line(front))
    for (const light of [back, foam, sheen, ...under.map(({ path }) => path)]) {
      light.style.opacity = opacityOf(calm)
    }
  }
}

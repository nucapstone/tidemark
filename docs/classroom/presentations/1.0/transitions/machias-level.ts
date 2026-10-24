/**
 * The transition after slide 7, Machias Runs Level: Machias's record of the
 * water lifts off its card, its jump closes, and it settles into slide 8's
 * line for z, the goal's band opening around it.
 */
import { mean } from 'd3-array'

import * as svg                     from '../../../../.vitepress/lib/shared/svg.ts'
import { cubicInOut, smoothstep }   from '../../../../.vitepress/lib/shared/timing.ts'
import { opacityOf }                from '../../stage/svg.ts'
import * as geometry                from '../../transition/geometry.ts'
import * as look                    from '../../transition/look.ts'
import { type Reading, away, take } from '../../transition/take.ts'
import type { Moment }              from '../../transition/transition.ts'

/**
 * What the transition reads of both slides and draws in the veil: Machias's
 * record and its marks, the level before the jump and how far the jump raised
 * it until its sensors stuck, the record resampled through its points, each
 * sample beside where it lands along the band and how far past the jump it
 * stands, and slide 8's band, its line, and the copies drawn of each.
 */
interface Parts {
  band    : SVGRectElement
  base    : number
  corners : DOMPoint[]
  goal    : SVGRectElement
  hidden  : SVGElement[]
  line    : SVGPolylineElement
  marks   : SVGGElement[]
  offset  : SVGLineElement
  rise    : number
  samples : { after: number, to: number, x: number, y: number }[]
  trace   : SVGPathElement
}

/**
 * How much the record's swing grows as it stretches across the frame.
 */
const SWING = 1.6
/**
 * How many points the stretched record is drawn through.
 */
const SAMPLES = 220

/**
 * The mean height of `points`, zero where it holds none.
 */
const height = (points: readonly svg.Point[]): number => mean(points, ([, y]) => y) ?? 0

/**
 * The drawing of each moment: the record reaching across the frame, its jump
 * closing as it goes and its swing calming once it is long, and the band
 * opening up and down from it once it lies flat.
 */
function leveling(parts: Parts): Moment {
  const { band, base, corners, goal, hidden, line, marks, offset, rise, samples, trace } = parts
  const to                    = offset.ownerSVGElement!
  const { y0: top, y1: foot } = geometry.extentOf(goal, to)
  const Z                     = geometry.extentOf(offset, to).y0
  const color                 = look.blend(look.colorOf(trace, 'stroke'), look.colorOf(goal, 'fill'))
  const thin                  = geometry.strokeOf(trace, trace.ownerSVGElement!)
  const width                 = geometry.strokeOf(offset, to)
  const edge                  = Number(getComputedStyle(goal).strokeOpacity)
  return (t, incoming, out) => {
    for (const part of hidden) away(part)
    out.style.opacity      = opacityOf(1 - cubicInOut((t - 0.04) / 0.42))
    incoming.style.opacity = opacityOf(cubicInOut((t - 0.56) / 0.38))
    const reach            = cubicInOut((t - 0.04) / 0.5)
    const close            = cubicInOut((t - 0.26) / 0.34)
    const calm             = cubicInOut((t - 0.44) / 0.4)
    const level            = svg.lerp(base, Z, reach)
    const gain             = svg.lerp(1, SWING, reach) * (1 - calm)
    for (let k = 0; k < SAMPLES; k++) {
      corners[k]!.x = svg.lerp(samples[k]!.x, samples[k]!.to, reach)
      corners[k]!.y = level + (samples[k]!.y - base + rise * samples[k]!.after * close) * gain
    }
    line.style.stroke      = color(calm)
    line.style.strokeWidth = `${svg.lerp(thin, width, calm).toFixed(2)}px`
    const gone             = opacityOf(1 - cubicInOut((t - 0.02) / 0.22))
    for (const mark of marks) mark.style.opacity = gone
    const open                = cubicInOut((t - 0.6) / 0.3)
    band.y.baseVal.value      = svg.lerp(Z, top, open)
    band.height.baseVal.value = (foot - top) * open
    band.style.strokeOpacity  = opacityOf(edge * svg.clamp(open * 3))
  }
}

/**
 * Reads both slides and draws the veil's parts.
 */
function parted({ from, layer, to }: Reading): Parts {
  const card             = from.querySelector('.tk-finding:has(.tk-mini-jump)')!
  const trace            = card.querySelector<SVGPathElement>('.tk-mini-level')!
  const jumped           = card.querySelector<SVGPathElement>('.tk-mini-jump')!
  const stuck            = card.querySelector<SVGLineElement>('.tk-mini-stuck')!
  const goal             = to.querySelector<SVGRectElement>('.tk-goal-band')!
  const offset           = to.querySelector<SVGLineElement>('.tk-offset')!
  const { x0: a, x1: b } = geometry.extentOf(goal, to)
  const points           = geometry.runsOf(trace, from).flat()
  const [at, held]       = [geometry.extentOf(jumped, from).x0, geometry.extentOf(stuck, from).x0]
  const base             = height(points.filter(([x]) => x < at))
  const band             = svg.node('rect', {
    'fill'         : look.colorOf(goal, 'fill'),
    'fill-opacity' : getComputedStyle(goal).fillOpacity,
    'stroke'       : look.colorOf(goal, 'fill'),
    'stroke-width' : geometry.strokeOf(goal, to),
    'width'        : b - a,
    'x'            : a
  }, layer)
  const marks   = [look.copyOf(jumped, from, layer), look.copyOf(stuck, from, layer)]
  const line    = svg.node('polyline', { 'fill': 'none', 'stroke-linejoin': 'round' }, layer)
  const span    = points.at(-1)![0] - points[0]![0]
  const samples = geometry.spline(points, SAMPLES).map(([x, y]) => ({
    after : smoothstep((x - at + 6) / 12),
    to    : svg.lerp(a, b, (x - points[0]![0]) / span),
    x     : x,
    y     : y
  }))
  const corners = samples.map(() => line.points.appendItem(from.createSVGPoint()))
  const hidden  = [trace, jumped, stuck, goal, offset]
  const rise    = base - height(points.filter(([x]) => x > at + 8 && x < held))
  return { band, base, corners, goal, hidden, line, marks, offset, rise, samples, trace }
}

export const MACHIAS_LEVEL = take({
  build    : reading => leveling(parted(reading)),
  cue      : 'levelRunD',
  cueAt    : 0.08,
  duration : 2300,
  name     : 'Machias Runs Level'
})

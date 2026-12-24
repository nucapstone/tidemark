/**
 * Slide 1's gauge rings leave their chart on the recorded mallets. Lab rings
 * arc to the Machias trace in order of distance. Each federal anchor holds
 * where its mallet found it, lands in turn after its own answering note, and
 * lies over the lab rings.
 */
import { cubicOut, lerp, node } from '@tidemark/kit/drawing'

import { H, SPOT, W } from '../../stage/schemas.ts'
import { opacityOf, pixels } from '../../stage/svg.ts'
import { afterwards, away, type Reading } from '../../transition/take.ts'
import type { Moment } from '../../transition/transition.ts'
import * as frame from './frame.ts'

/**
 * A ring's center and radius at `share` of its flight, from its gauge drawn back
 * by `zoom`.
 */
type Path = (share: number, zoom: number) => [x: number, y: number, r: number]

const BLIPS = [1470, 1524, 1564, 1590]
/**
 * Lab rings land evenly from the first of `labs` to the second in launch order,
 * and an anchor flies `anchor` ms. A ring lands where it first comes within
 * `near` of its span of its place.
 */
const FLIGHT = { anchor: 520, labs: [360, 1310], near: 0.03 } as const
const MALLETS = [520, 611, 702, 793]
const PLUCKS = [130, 160, 189, 219, 249, 279, 308, 338, 368, 397, 427, 457, 487, 516, 546, 576, 606, 635, 665, 695, 724]

/**
 * Fades the slide `last` leaves as `next` comes in. The incoming slide lies over
 * the leaving one, which is written stronger to show through at its own strength.
 */
function fade(last: HTMLElement, ms: number, next: HTMLElement): void {
  const coming = cubicOut((ms - 884) / 1040)
  const leaving = 1 - frame.move(ms, 208, 1248)
  last.style.opacity = opacityOf(leaving && leaving / (1 - coming))
  next.style.opacity = opacityOf(coming)
}

/**
 * The scale of the chart as the camera pulls back.
 */
const scale = (ms: number): number => 1 - 0.1 * frame.move(ms, 130, 1430)

/**
 * The color `share` of the way from `from` to `to`.
 */
const blend = (from: string, share: number, to: string): string =>
  `color-mix(in srgb, ${to} ${(share * 100).toFixed(1)}%, ${from})`

/**
 * Reads the gauges of the chart `from`: the lab gauges farthest from `middle`
 * first, and the anchors that take a flight from west to east.
 */
function gauges(from: Reading['from'], middle: ReturnType<typeof frame.bounds>, outgoing: Reading['outgoing']) {
  const all = [...from.querySelectorAll<SVGCircleElement>('g.gauge circle[class*="gauge-"]')]
    .map(el => Object.assign(frame.bounds(el, outgoing), { el }))
    .filter(({ cx, cy }) => cx > 8 && cx < W - 8 && cy > 8 && cy < H - 8)
    .filter(({ cx, cy }) => cx < SPOT.clear.x - 10 || cy < SPOT.clear.y - 10)
    .map(g =>
      Object.assign(g, {
        anchor: g.el.classList.contains('tr-gauge-anchor'),
        d: Math.hypot(g.cx - middle.cx, g.cy - middle.cy)
      })
    )
  return {
    labs: all.filter(g => !g.anchor).toSorted((x, y) => y.d - x.d),
    pins: all
      .filter(g => g.anchor)
      .toSorted((x, y) => x.cx - y.cx)
      .slice(0, BLIPS.length)
  }
}

/**
 * The opacity `el` shows at inside the slide `layer` holds.
 */
function shown(el: Element, layer: Element): number {
  let opacity = 1
  for (let e: Element | null = el; e && e !== layer; e = e.parentElement) {
    opacity *= Number(getComputedStyle(e).opacity || 1)
  }
  return opacity
}

/**
 * The bowed path from `gauge`, drawn back toward `middle`, to `head`.
 */
function path(
  gauge: ReturnType<typeof frame.bounds>,
  head: ReturnType<typeof frame.bounds>,
  middle: ReturnType<typeof frame.bounds>
): Path {
  const bow = Math.min(140, Math.hypot(head.cx - gauge.cx, head.cy - gauge.cy) * 0.22)
  return (share, zoom) => [
    lerp(middle.cx + (gauge.cx - middle.cx) * zoom, head.cx, share),
    lerp(middle.cy + (gauge.cy - middle.cy) * zoom, head.cy, share) + Math.sin(Math.PI * share) * bow,
    lerp(gauge.w, head.w, share) / 2
  ]
}

/**
 * How far apart two placements of a ring are, over its center and radius.
 */
const apart = (a: number[], b: number[]): number => Math.hypot(...a.map((v, i) => v - b[i]!))

/**
 * The share of its flight at which a ring on `place` lands.
 */
function reach(place: Path, zoom: number): number {
  const steps = Array.from({ length: 1001 }, (_, i) => place(frame.move(i, 0, 1000), zoom))
  const span = Math.max(...steps.map(step => apart(step, steps[0]!)))
  return steps.findIndex(step => apart(step, steps.at(-1)!) <= Math.max(1, FLIGHT.near * span)) / 1000
}

/**
 * Takes `mark` from the fill, stroke, and stroke width of `own` to those of
 * `head`.
 */
function tinting(head: Element, mark: SVGElement, own: Element): (share: number) => void {
  const { fill, stroke, strokeWidth } = getComputedStyle(own)
  const { fill: headFill, stroke: headStroke, strokeWidth: headWidth } = getComputedStyle(head)
  const width = pixels(strokeWidth) || 2.4
  const headed = pixels(headWidth) || 2.5
  return share => {
    mark.style.fill = blend(fill, share, headFill)
    mark.style.stroke = blend(stroke, share, headStroke)
    mark.style.strokeWidth = `${lerp(width, headed, share).toFixed(2)}px`
  }
}

export function plucks({ from, incoming, layer, outgoing, to }: Reading): Moment {
  const lab = to.querySelector('.tk-head-lab')!
  const fed = to.querySelector('.tk-head-federal')!
  const a = frame.bounds(lab, incoming)
  const b = frame.bounds(fed, incoming)
  const { labs, pins } = gauges(from, a, outgoing)
  // A node added between two `getComputedStyle` reads makes the page resolve every style again.
  const marks = [...labs, ...pins].map(() => node('circle'))
  // The pins come last, so their marks are drawn over the lab rings'.
  const rings = [...labs, ...pins].map((g, k) => {
    const i = k - labs.length
    const at = g.anchor ? MALLETS[i]! : PLUCKS[Math.min(PLUCKS.length - 1, k)]!
    const place = path(g, g.anchor ? b : a, a)
    const share = reach(place, scale(at))
    const [first, last] = FLIGHT.labs
    const land = g.anchor ? BLIPS[i]! : lerp(first, last, k / Math.max(1, labs.length - 1))
    const start = g.anchor ? land - FLIGHT.anchor * share : at
    const end = start + (g.anchor ? FLIGHT.anchor : (land - at) / share)
    const mark = marks[k]!
    const own = shown(g.el, outgoing)
    const tint = tinting(g.anchor ? fed : lab, mark, g.el)
    return (ms: number): void => {
      const f = frame.move(ms, start, end)
      frame.dot(mark, ...place(f, scale(g.anchor ? at : Math.max(ms, start))))
      tint(f)
      const settle = g.anchor ? 1 - frame.move(ms, 2236, 2496) : 1
      mark.style.opacity = opacityOf(ms < at ? 0 : lerp(own, 1, f) * settle)
      away(g.el, ms >= at)
    }
  })
  layer.append(...marks)
  const stand = (): void => {
    incoming.style.willChange = ''
    outgoing.style.willChange = ''
  }
  return (ms, next, last) => {
    afterwards(stand)
    // Each slide keeps one raster, which the compositor scales and fades.
    last.style.willChange = 'transform, opacity'
    next.style.willChange = 'opacity'
    last.style.transformOrigin = frame.origin(a.cx, a.cy)
    last.style.transform = `scale(${scale(ms)})`
    fade(last, ms, next)
    for (const ring of rings) ring(ms)
    away(lab)
    away(fed)
  }
}

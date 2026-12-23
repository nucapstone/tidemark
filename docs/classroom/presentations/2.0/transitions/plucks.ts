/**
 * Slide 1's gauge rings leave their chart on the recorded mallets. Lab rings
 * arc to the Machias trace in order of distance. Each federal anchor holds
 * where its mallet found it, lands in turn after its own answering note, and
 * lies over the lab rings.
 */
import { cubicOut, lerp, node } from '@tidemark/kit/drawing'

import { H, SPOT, W } from '../../stage/schemas.ts'
import { opacityOf } from '../../stage/svg.ts'
import { away, type Reading } from '../../transition/take.ts'
import type { Moment } from '../../transition/transition.ts'
import * as frame from './frame.ts'

/**
 * When each anchor lands, and each lab ring from the farthest to the nearest, on
 * the recorded talk's picture.
 */
const LANDINGS = {
  anchors: [1575, 1629, 1669, 1695],

  labs: [
    408, 471, 510, 573, 614, 681, 716, 769, 821, 933, 929, 976, 1032, 1082, 1127, 1183, 1256, 1273, 1408, 1464, 1524
  ]
} as const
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
      .slice(0, LANDINGS.anchors.length)
  }
}

/**
 * Colors `mark` on its way from the fill and stroke of `own` to those of
 * `head`.
 */
function tinting(head: Element, mark: SVGElement, own: Element): (share: number) => void {
  const { fill, stroke } = getComputedStyle(own)
  const { fill: headFill, stroke: headStroke } = getComputedStyle(head)
  return share => {
    mark.style.fill = blend(fill, share, headFill)
    mark.style.stroke = blend(stroke, share, headStroke)
  }
}

export function plucks({ from, incoming, layer, outgoing, to }: Reading): Moment {
  const lab = to.querySelector('.tk-head-lab')!
  const fed = to.querySelector('.tk-head-federal')!
  const a = frame.bounds(lab, incoming)
  const b = frame.bounds(fed, incoming)
  const { labs, pins } = gauges(from, a, outgoing)
  // A node added between two `getComputedStyle` reads makes the page resolve every style again.
  const marks = [...labs, ...pins].map(() => node('circle', { 'stroke-width': 2.4 }))
  // The pins come last, so their marks are drawn over the lab rings'.
  const rings = [...labs, ...pins].map((g, k) => {
    const i = k - labs.length
    const at = g.anchor ? MALLETS[i]! : PLUCKS[Math.min(PLUCKS.length - 1, k)]!
    const end = g.anchor ? LANDINGS.anchors[i]! : LANDINGS.labs[Math.min(LANDINGS.labs.length - 1, k)]!
    const start = g.anchor ? end - 520 : at
    const target = g.anchor ? b : a
    const mark = marks[k]!
    const tint = tinting(g.anchor ? fed : lab, mark, g.el)
    return (ms: number): void => {
      const f = frame.move(ms, start, end)
      const z = scale(g.anchor ? at : Math.max(ms, start))
      const x = lerp(a.cx + (g.cx - a.cx) * z, target.cx, f)
      const y = lerp(a.cy + (g.cy - a.cy) * z, target.cy, f)
      frame.dot(mark, x, y + Math.sin(Math.PI * f) * Math.min(140, g.d * 0.22), lerp(g.w, target.w, f) / 2)
      tint(f)
      mark.style.opacity = opacityOf(ms < at ? 0 : g.anchor ? 1 - frame.move(ms, 2236, 2496) : 1)
      away(g.el, ms >= at)
    }
  })
  layer.append(...marks)
  return (ms, next, last) => {
    last.style.transformOrigin = frame.origin(a.cx, a.cy)
    last.style.transform = `scale(${scale(ms)})`
    fade(last, ms, next)
    for (const ring of rings) ring(ms)
    away(lab)
    away(fed)
  }
}

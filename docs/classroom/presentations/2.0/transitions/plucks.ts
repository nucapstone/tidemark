/**
 * Slide 1's gauge rings leave their chart on the recorded mallets. Lab rings
 * arc to the Machias trace in order of distance. Each federal anchor holds
 * where its mallet found it and lands in turn after its own answering note.
 */
import { cubicOut, lerp, node } from '@tidemark/kit/drawing'

import { H, SPOT, W } from '../../stage/schemas.ts'
import { opacityOf } from '../../stage/svg.ts'
import { away, type Reading } from '../../transition/take.ts'
import type { Moment } from '../../transition/transition.ts'
import * as frame from './frame.ts'

/**
 * When the first and the last lab ring land, and each anchor, on the recorded
 * talk's picture.
 */
const LANDINGS = { anchors: [1575, 1629, 1669, 1695], labs: [400, 1450] } as const
const MALLETS = [520, 611, 702, 793]
const PLUCKS = [130, 160, 189, 219, 249, 279, 308, 338, 368, 397, 427, 457, 487, 516, 546, 576, 606, 635, 665, 695, 724]

/**
 * The scale of the chart as the camera pulls back.
 */
const scale = (ms: number): number => 1 - 0.1 * frame.move(ms, 130, 1430)

/**
 * Colors `mark` on its way from the fill and stroke of `own` to the fill of
 * `head`.
 */
function tinting(head: Element, mark: SVGElement, own: Element): (share: number) => void {
  const { fill, stroke } = getComputedStyle(own)
  const ink = getComputedStyle(head).fill
  const blend = (color: string, share: number): string =>
    `color-mix(in srgb, ${ink} ${(share * 100).toFixed(1)}%, ${color})`
  return share => {
    mark.style.fill = blend(fill, share)
    mark.style.stroke = blend(stroke, share)
  }
}

export function plucks({ from, incoming, layer, outgoing, to }: Reading): Moment {
  const lab = to.querySelector('.tk-head-lab')!
  const fed = to.querySelector('.tk-head-federal')!
  const a = frame.bounds(lab, incoming)
  const b = frame.bounds(fed, incoming)
  const all = [...from.querySelectorAll<SVGCircleElement>('g.gauge circle[class*="gauge-"]')]
    .map(el => Object.assign(frame.bounds(el, outgoing), { el }))
    .filter(({ cx, cy }) => cx > 8 && cx < W - 8 && cy > 8 && cy < H - 8)
    .filter(({ cx, cy }) => cx < SPOT.clear.x - 10 || cy < SPOT.clear.y - 10)
    .map(g =>
      Object.assign(g, {
        anchor: g.el.classList.contains('tr-gauge-anchor'),
        d: Math.hypot(g.cx - a.cx, g.cy - a.cy)
      })
    )
  const labs = all.filter(g => !g.anchor).toSorted((x, y) => y.d - x.d)
  const pins = all
    .filter(g => g.anchor)
    .toSorted((x, y) => x.cx - y.cx)
    .slice(0, LANDINGS.anchors.length)
  const rings = [...pins, ...labs].map((g, i) => {
    const k = i - pins.length
    const at = g.anchor ? MALLETS[i]! : PLUCKS[Math.min(PLUCKS.length - 1, k)]!
    const end = g.anchor ? LANDINGS.anchors[i]! : lerp(...LANDINGS.labs, k / Math.max(labs.length - 1, 1))
    const start = g.anchor ? end - 520 : at
    const target = g.anchor ? b : a
    const mark = node('circle', { 'stroke-width': 2.4 }, layer)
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
  return (ms, next, last) => {
    last.style.transformOrigin = frame.origin(a.cx, a.cy)
    last.style.transform = `scale(${scale(ms)})`
    last.style.opacity = opacityOf(1 - frame.move(ms, 208, 1248))
    next.style.opacity = opacityOf(cubicOut((ms - 900) / 900))
    for (const ring of rings) ring(ms)
    away(lab)
    away(fed)
  }
}

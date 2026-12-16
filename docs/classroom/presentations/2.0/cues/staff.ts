/**
 * The opening's tide staff follows the ten marks spelling SWOT. Six marks
 * raise the left edge, three carry the top and foot across, and the last
 * closes the right edge from both ends.
 */
import { clamp, node } from '@tidemark/kit/drawing'

import { H, W }           from '../../stage/schemas.ts'
import { opacityOf, uid } from '../../stage/svg.ts'
import { share }          from './clock.ts'

/**
 * The attack of each Morse mark in milliseconds and the end of the last.
 */
export const MARKS = [630, 810, 990, 1350, 1530, 1890, 2430, 2790, 3150, 3690, 3960] as const
/**
 * The peaks of the ticks follow the measured attacks in the recording.
 */
const PEAKS = [625, 804, 984, 1344, 1525, 1884, 2425, 2784, 3144, 3684]
const STEPS = MARKS.map((_, k) => k < 6 ? k / 12 : k < 9 ? 0.5 + (k - 6) * 0.35 / 3 : k === 9 ? 0.85 : 1)
const SPANS = MARKS.slice(1).map((at, k) => at - MARKS[k]!)
const RATES = SPANS.map((span, k) => (STEPS[k + 1]! - STEPS[k]!) / span)
const SPEED = MARKS.map((_, k) => {
  if (!k || k === SPANS.length) return 0
  const a = SPANS[k - 1]!
  const b = SPANS[k]!
  return 3 * (a + b) / ((2 * b + a) / RATES[k - 1]! + (b + 2 * a) / RATES[k]!)
})

/**
 * The monotone cubic through the ten marks eases only at its two ends.
 */
export function built(ms: number): number {
  if (ms <= MARKS[0]) return 0
  const k = MARKS.findIndex(at => at > ms)
  if (k < 0) return 1
  const h = SPANS[k - 1]!
  const t = (ms - MARKS[k - 1]!) / h
  const v = 1 - t
  return (1 + 2 * t) * v * v * STEPS[k - 1]! + t * v * v * h * SPEED[k - 1]!
       + (1 + 2 * v) * t * t * STEPS[k]! - v * t * t * h * SPEED[k]!
}

/**
 * Each mark strikes a short graduation across the border where it stands.
 */
function tickAt(p: number): string {
  const y = clamp(H + 10 - (H + 20) * share(p, 0, 0.5), 24, H - 24)
  const x = clamp((W + 20) * share(p, 0.5, 0.85) - 10, 24, W - 24)
  if (p < 0.5) return `M24 ${y}h28`
  if (p < 0.85) return `M${x} 24v28M${x} ${H - 24}v-28`
  return `M${W - 24} 24h-28M${W - 24} ${H - 24}h-28`
}

/**
 * The mask opens over the chart's own rules, ladder and corner squares.
 */
export function staff(svg: SVGSVGElement, layer: SVGGElement): (ms: number) => void {
  const id     = uid('staff')
  const clip   = node('clipPath', { id }, node('defs', {}, layer))
  const left   = node('rect', { width: 74, x: -10 }, clip)
  const rails  = [-10, H - 64].map(y => node('rect', { height: 74, x: -10, y }, clip))
  const right  = [-10, H + 10].map(y => node('rect', { width: 74, x: W - 64, y }, clip))
  const border = node('g', { 'clip-path': `url(#${id})` }, layer)
  for (const part of svg.querySelectorAll<SVGElement>('.tk-neat, .tk-ladder, .tk-ladder-corner')) {
    const copy = part.cloneNode(true) as SVGElement
    copy.classList.remove('tk-bt', 'tk-bt-draw', 'on')
    delete copy.dataset.at
    copy.removeAttribute('style')
    border.append(copy)
  }
  const ticks = PEAKS.map((at, k) => ({
    at,
    fade : Math.min(220, (PEAKS[k + 1] ?? Infinity) - at - 20, at < 3200 ? 3192 - at : Infinity),
    mark : node('path', {
      'd'              : tickAt(STEPS[k]!),
      'fill'           : 'none',
      'stroke'         : 'var(--tm-ink)',
      'stroke-linecap' : 'round',
      'stroke-width'   : 5
    }, layer)
  }))
  return ms => {
    const p    = built(ms)
    const h    = (H + 20) * share(p, 0, 0.5)
    const w    = (W + 20) * share(p, 0.5, 0.85)
    const half = (H / 2 + 10) * share(p, 0.85, 1)
    left.setAttribute('y', String(H + 10 - h))
    left.setAttribute('height', String(h))
    for (const rail of rails) rail.setAttribute('width', String(w))
    for (const side of right) side.setAttribute('height', String(half))
    right[1]!.setAttribute('y', String(H + 10 - half))
    for (const { at, fade, mark } of ticks) {
      mark.style.opacity = opacityOf(share(ms, at - 6, at) * (1 - share(ms, at, at + fade)))
    }
  }
}

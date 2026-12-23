/**
 * The sea that the two handoffs through the casebook share: its inks, the
 * soft ends it takes there, and the curves it moves on.
 */
import { lerp, node } from '@tidemark/kit/drawing'

import * as schemas from '../../stage/schemas.ts'
import { ramp, uid } from '../../stage/svg.ts'
import { numbers } from '../../transition/geometry.ts'
import { copyOf } from '../../transition/look.ts'
import { fx } from '../slides/motion.ts'

/** The stops that fade the casebook sea's west and east edges, as offsets and opacities. */
const SHORE = [
  [0, 0],
  [0.09, 1],
  [0.9, 1],
  [1, 0]
] as const

/**
 * How long past its sound an ease over `span` ms runs, so that a move of
 * `travel` units is seen to end on the sound, within `slack` units.
 */
export function late(span: number, travel: number, slack = 0.5): number {
  return span * Math.cbrt(slack / 4 / Math.max(travel, slack))
}

/**
 * The staff's numbers on `slide`, and a copy of them in the veil under `layer`,
 * which covers whatever `layer` already holds.
 */
export function lifted(layer: Element, slide: SVGSVGElement): { copy: SVGGElement; own: SVGGElement } {
  const own = slide.querySelector('[data-tide] > g[clip-path] > g > text')!.closest<SVGGElement>('g[clip-path]')!
  const copy = node('g', {}, layer)
  copyOf(own, slide, copy)
  return { copy, own }
}

/**
 * The monotone cubic through `knots` of time and height, flat at both ends
 * (Fritsch and Carlson), so its speed never jumps.
 */
export function monotone(knots: readonly (readonly [number, number])[]): (ms: number) => number {
  const slopes = knots.map(([at, y], i) => {
    const before = knots[i - 1]
    const after = knots[i + 1]
    if (!before || !after) return 0
    const [h0, h1] = [at - before[0], after[0] - at]
    const [a, b] = [(y - before[1]) / h0, (after[1] - y) / h1]
    return a * b <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b)
  })
  return ms => {
    const next = knots.findIndex(([at]) => at > ms)
    if (next === 0) return knots[0]![1]
    if (next < 0) return knots.at(-1)![1]
    const [[t0, y0], [t1, y1]] = [knots[next - 1]!, knots[next]!]
    const h = t1 - t0
    const s = (ms - t0) / h
    return (
      (2 * s ** 3 - 3 * s ** 2 + 1) * y0 +
      (s ** 3 - 2 * s ** 2 + s) * h * slopes[next - 1]! +
      (3 * s ** 2 - 2 * s ** 3) * y1 +
      (s ** 3 - s ** 2) * h * slopes[next]!
    )
  }
}

/**
 * A mask that fades a sea's west and east ends as the casebook's, and a
 * setter of the sea's span and of how far its ends have softened.
 */
export function shored(layer: Element): { seen: string; span: (west: number, east: number, soft: number) => void } {
  const whole = { height: schemas.H + 400, width: schemas.W + 400, x: -200, y: -200 }
  const id = uid('soft')
  const fade = ramp(
    'linearGradient',
    { id: `${id}-fade`, y1: 0, y2: 0 },
    SHORE.map(([offset, opacity]) => [offset, opacity, 'tk-white-stop'] as const),
    layer
  )
  const mask = node('mask', { ...whole, id, maskUnits: 'userSpaceOnUse' }, layer)
  node('rect', { ...whole, fill: `url(#${fade.id})` }, mask)
  return {
    seen: `url(#${id})`,
    span(west, east, soft) {
      fade.setAttribute('x1', fx(west))
      fade.setAttribute('x2', fx(east))
      for (const [i, stop] of [...fade.children].entries()) {
        const [offset, opacity] = SHORE[i]!
        stop.setAttribute('offset', lerp(i < 2 ? 0 : 1, offset, soft).toFixed(4))
        stop.setAttribute('stop-opacity', lerp(1, opacity, soft).toFixed(4))
      }
    }
  }
}

/**
 * The casebook's sea on `slide`: the inks of its body and of the line on top,
 * how far sideways its swell has run, and a way to stand that swell at `drift`,
 * holding the slide’s own swell clock until a frame draws without it.
 */
export function waterOf(slide: SVGSVGElement) {
  const pen = slide.querySelector('.tk-cb-pen')!
  const swell = pen.parentElement!
  const body = swell.querySelector('path[style*="color-mix"]')!
  return {
    body: getComputedStyle(body).fill,
    drift: numbers(swell.getAttribute('transform') ?? '')[0] ?? 0,
    ink: getComputedStyle(pen).stroke,

    hold(drift: number): void {
      swell.setAttribute('transform', `translate(${drift.toFixed(1)} 0)`)
      swell.dataset.held = ''
    }
  }
}

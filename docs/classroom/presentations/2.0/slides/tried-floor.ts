/**
 * Slide 11's floor: the error of an average over n anchors against n, the five
 * anchors we have on its first points, 0.8 cm read off the fifth, and the
 * shared error it never gets under, with the close written over it and the
 * fold that sets the verdicts out as three columns above it.
 */
import { clamp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { HUE, pivot, stroke } from './casebook-icons.ts'
import * as eased from './eased.ts'
import { FLOOR, FOLD, LAY, ROWS } from './tried-data.ts'
import { RECORDING, SAID, heard } from './tried-said.ts'
import { alpha, drawn, keyed, place, popped, rise } from './motion.ts'
import { EASE, run } from './timeline.ts'

const { cm, own, shared, zero } = FLOOR
const FLOOR_Y = zero - shared * cm
const READ_Y = Math.round(zero - 0.8 * cm)
const GREY = 'stroke:color-mix(in srgb, var(--tm-ink) 45%, transparent)'
const at = (n: number): number => 384 + (n - 1) * 56
const err = (n: number): number => zero - Math.sqrt(shared * shared + (own * own) / n) * cm

/**
 * The curve from `n0` anchors to `n1`, a point each tenth.
 */
function curve(n0: number, n1: number): string {
  let d = ''
  for (let n = n0; n <= n1 + 1e-9; n += 0.1) d += `${d ? 'L' : 'M'}${at(n).toFixed(1)} ${err(n).toFixed(1)}`
  return d
}

function plot(sc: Scene) {
  const rule = stroke(
    sc,
    sc.svg,
    `M${at(1)} ${zero}H${at(14)}`,
    'stroke:color-mix(in srgb, var(--tm-ink) 40%, transparent)',
    1.5,
    { pathLength: 1 }
  )
  const shown = stroke(sc, sc.svg, `M${at(1)} ${FLOOR_Y}H${at(14)}`, 'stroke:var(--tk-apricot)', 2.5, {
    'stroke-dasharray': '7 6'
  })
  const line = stroke(sc, sc.svg, curve(1, 5), 'stroke:var(--tm-ink)', 3.5, { pathLength: 1 })
  const more = stroke(sc, sc.svg, curve(5, 14), GREY, 3.5, { pathLength: 1 })
  const arrow = stroke(
    sc,
    sc.svg,
    `M${at(5)} ${err(5).toFixed(1)}H276M${at(5)} ${err(5).toFixed(1)}V${zero}`,
    'stroke:var(--tk-toronto)',
    2,
    { 'stroke-dasharray': '3 6' }
  )
  const dots = [1, 2, 3, 4, 5].map(n =>
    sc.el('circle', { cx: at(n), cy: err(n).toFixed(1), r: 8, style: 'fill:var(--tk-celadon)' })
  )
  return { arrow, dots, line, more, rule, shown }
}

/**
 * The plot's lines and anchors, the reading at the left, the shared error's
 * tag, and the correction that rides the curve down, with a painter at `now`.
 */
export function floor(sc: Scene) {
  const { arrow, dots, line, more, rule, shown } = plot(sc)
  const reads = sc.g({})
  const figure = sc.text(80, READ_Y + 20, '0.8 cm', 'tk-fig-m', { style: HUE.toronto }, sc.g({}, reads))
  const tag = sc.text(at(1) - 18, FLOOR_Y + 8, 'SHARED ERROR STAYS', 'tk-label', {
    style: `font-size:22px;${HUE.apricot}`,
    'text-anchor': 'end'
  })
  const rider = sc.el('circle', { r: 6, style: 'fill:var(--tk-toronto)' })
  const close = sc.text(LAY.left, 232, 'Every test’s bar, written down first.', 'tk-lede', {
    style: 'fill:var(--tm-ink)!important'
  })
  pivot(reads)
  reads.style.transformOrigin = 'left center'
  shown.style.transformOrigin = 'left center'
  shown.style.transformBox = 'fill-box'
  return {
    paint(now: number): void {
      drawn(rule, run(now, SAID.five - 0.49, 0.76, eased.glide))
      dots.forEach((dot, i) => popped(dot, run(now, SAID.five + i * 0.09, 0.4), 0.3, at(i + 1), err(i + 1)))
      drawn(line, run(now, SAID.anchors, 0.9, eased.quadInOut))
      alpha(arrow, run(now, SAID.p08 - 0.2, 0.5))
      rise(figure, run(now, SAID.p08, 0.7), 14)
      place(reads, 0, 0, keyed([1, 1.12, 1], run(now, SAID.bar, 0.7, EASE.inOut)))
      drawn(more, run(now, SAID.shares, 1.6, eased.quadOut))
      alpha(shown, run(now, SAID.average, 0.9))
      place(shown, 0, 0, run(now, SAID.average, 0.9), 1)
      rise(tag, run(now, SAID.away, 0.7), 10)
      rise(close, run(now, SAID.every + 0.2, 0.7), 14)
      const ridden = heard(now) - heard(SAID.away + 0.4)
      const p = (Math.max(0, ridden) / 5.2) % 1
      const n = 1 + 13 * (1 - (1 - p) * (1 - p))
      rider.setAttribute('cx', at(n).toFixed(1))
      rider.setAttribute('cy', err(n).toFixed(1))
      alpha(rider, ridden < 0 ? 0 : Math.min(1, ridden / 0.4, (1 - p) * 6, p * 12))
    }
  }
}

/**
 * The fold at `now`: what stays but each verdict and its picture fades, each
 * verdict glides up into its column, and each picture comes back under it,
 * still moving, once the verdict has landed.
 */
export function fold(
  now: number,
  gone: SVGElement,
  verdicts: readonly SVGElement[],
  sides: readonly SVGElement[]
): void {
  const start = RECORDING.starts[3]! - 0.2
  const out = 1 - run(now, RECORDING.starts[3]! - 0.59, 0.42, eased.quadInOut)
  alpha(gone, out)
  ROWS.forEach((r, i) => {
    const col = FOLD.cols[i]!
    const glide = run(now, start + FOLD.delay[i]!, 1, EASE.inOut)
    const lift = FOLD.rise * (1 - run(now, start + FOLD.delay[i]! + 1, FOLD.back, EASE.inOut))
    const back = run(now, start + FOLD.delay[i]! + 1, FOLD.back, eased.quadInOut)
    const pulse = keyed([1, 0.45, 1], run(now, SAID.bar - 0.2 + i * 0.14, 0.7, EASE.inOut))
    verdicts[i]!.setAttribute(
      'transform',
      `translate(${((col - LAY.text) * glide).toFixed(1)} ${((FOLD.verdict - r.mid - 20) * glide).toFixed(1)})`
    )
    sides[i]!.setAttribute(
      'transform',
      now - start > 0.15
        ? `translate(${col} ${(FOLD.picture + lift).toFixed(1)}) scale(${FOLD.grow}) translate(-750 ${4 - r.mid})`
        : ''
    )
    alpha(sides[i]!, clamp(now < start + FOLD.delay[i]! + 1 ? out : back) * pulse)
  })
}

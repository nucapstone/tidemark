/**
 * Slide 11's two waves: the held row's tide sliding into line with the gauge's
 * water, and the failed row's season with the GNSS correction running against
 * it and the error it left swelling.
 */
import type { Scene } from '../../beats/scene.ts'
import { stroke } from './casebook-icons.ts'
import { COL, ROWS, mix } from './tried-data.ts'
import { SAID, heard } from './tried-said.ts'
import { glide } from './eased.ts'
import { alpha, drawn, popped } from './motion.ts'
import { EASE, run } from './timeline.ts'

const { x0, x1 } = COL
const TAU = 2 * Math.PI
const SPAN = 80
const INK = 'stroke:var(--tm-ink)'
const HELD = ROWS[0]!.mid - 4
const FAIL = ROWS[1]!.mid - 4
const POINT = (t: number): number => x0 + t * (x1 - x0)

/**
 * The points of a wave over the picture's width, `amp` high about `mid`,
 * shifted by `shift` of the width and running `cycles` across it.
 */
const points = (mid: number, amp: number, cycles: number, shift: number): string[] =>
  Array.from(
    { length: SPAN + 1 },
    (_, i) => `${POINT(i / SPAN).toFixed(1)} ${(mid - amp * Math.sin(TAU * cycles * (i / SPAN - shift))).toFixed(1)}`
  )

const wave = (mid: number, amp: number, cycles: number, shift: number): string =>
  `M${points(mid, amp, cycles, shift).join('L')}`

/**
 * The held row's water in ink and the tide in Toronto, dashed, with the
 * misfit between them filled, and a painter of all three.
 */
export function tide(sc: Scene, parent: Element) {
  const group = sc.g({}, parent)
  const misfit = sc.el('path', { style: `fill:${mix(40, 'var(--tk-apricot)')}` }, group)
  const gauge = stroke(sc, group, '', INK, 3.5, { pathLength: 1 })
  const model = stroke(sc, group, '', 'stroke:var(--tk-toronto)', 3.5, { 'stroke-dasharray': '10 7' })
  return {
    paint(now: number): void {
      const slide = 0.14 + (0.025 - 0.14) * run(now, SAID.seavey, 1.4, EASE.spring)
      const drift = Math.max(0, heard(now) - heard(SAID.seavey + 1.5)) * 0.03
      const water = wave(HELD, 30, 1.5, drift)
      const back = points(HELD, 30, 1.5, slide + drift)
        .toReversed()
        .join('L')
      alpha(group, run(now, SAID.fixed, 0.5))
      gauge.setAttribute('d', water)
      drawn(gauge, run(now, SAID.fixed, 1.2, glide))
      model.setAttribute('d', wave(HELD, 30, 1.5, slide + drift))
      alpha(model, run(now, SAID.fixed + 0.7, 0.6))
      misfit.setAttribute('d', `${water}L${back}Z`)
      alpha(misfit, run(now, SAID.fixed + 0.7, 0.6))
    }
  }
}

/**
 * The failed row's zero line, the season's swing in ink, the correction
 * against it, the error left swelling to 1.9 times the swing, and six gauge
 * rings on the zero line, with a painter of all of them.
 */
export function waves(sc: Scene, parent: Element) {
  const group = sc.g({}, parent)
  const zero = stroke(sc, group, `M${x0} ${FAIL}H${x1}`, `stroke:${mix(40, 'var(--tm-ink)')}`, 1.5, { pathLength: 1 })
  const band = sc.el('path', { style: `fill:${mix(28, 'var(--tk-apricot)')}` }, group)
  const swing = stroke(sc, group, '', INK, 3, { pathLength: 1 })
  const fix = stroke(sc, group, '', 'stroke:var(--tk-apricot)', 3, { 'stroke-dasharray': '7 5' })
  const left = stroke(sc, group, '', 'stroke:var(--tk-apricot)', 3.5)
  const rings = Array.from({ length: 6 }, (_, i) =>
    sc.el(
      'circle',
      { cx: x0 + 20 + i * 32, cy: FAIL, r: 5, style: 'fill:var(--tm-page);stroke:var(--tm-ink);stroke-width:2.5' },
      group
    )
  )
  return {
    paint(now: number): void {
      const six = SAID.six
      const drift = Math.max(0, heard(now) - heard(six + 2.7)) * 0.03
      const grow = 1 + 0.9 * run(now, six + 0.7, 1.5, EASE.spring)
      alpha(group, run(now, SAID.blewitt, 0.4))
      drawn(zero, run(now, SAID.blewitt, 0.6, glide))
      swing.setAttribute('d', wave(FAIL, 14, 1.5, drift))
      drawn(swing, run(now, SAID.rise, 0.9, glide))
      fix.setAttribute('d', wave(FAIL, -12.6, 1.5, drift))
      alpha(fix, run(now, six, 0.6))
      const err = wave(FAIL, 14 * grow, 1.5, drift)
      left.setAttribute('d', err)
      band.setAttribute('d', `${err}L${x1} ${FAIL}L${x0} ${FAIL}Z`)
      alpha(left, run(now, six + 0.6, 0.5))
      alpha(band, run(now, six + 0.6, 0.5))
      rings.forEach((ring, i) => popped(ring, run(now, SAID.rise + 0.3 + i * 0.06, 0.4), 0.3, x0 + 20 + i * 32, FAIL))
    }
  }
}

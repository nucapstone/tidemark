/**
 * Slide 5's ruled sheet: a level book's double rule over its columns, the rule
 * down the side of its numbers, and the headings, with the lines' layout.
 */
import type { Scene } from '../../beats/scene.ts'
import { carried, rise } from './motion.ts'
import { EASE, run } from './timeline.ts'

/**
 * The second of the slide's recording the change into it lifts its ruled lines
 * off the page, which the page's own then draw in from where the clock stands.
 */
const LIFT = 0.59

/**
 * The plan lines' left edge, their pitch, the first baseline, and how many.
 */
export const PLAN = { count: 6, left: 168, pitch: 46, top: 262 } as const

const draw = (part: SVGElement, p: number): void => {
  part.style.strokeDasharray = `${p.toFixed(4)} 2`
  part.setAttribute('opacity', p > 0.002 ? '1' : '0')
}

/**
 * A plan line's baseline.
 */
export const baseline = (index: number): number => PLAN.top + index * PLAN.pitch

/**
 * Builds the sheet. Returns its group and the painter that draws it at `now`.
 */
export function ruledPage(sc: Scene) {
  const page = sc.g()
  const top = PLAN.top
  const rules = [top - 34, top - 29].map(y =>
    sc.el('path', { class: 'tk-fb-rule-book tk-fb-rule-head', d: `M80 ${y}H1520`, pathLength: 1 }, page)
  )
  const side = sc.el(
    'path',
    { class: 'tk-fb-rule-book', d: `M148 ${top - 29}V${baseline(PLAN.count - 1) + 26}`, pathLength: 1 },
    page
  )
  const title = sc.text(PLAN.left, top - 44, 'OUR FIRST PLAN', 'tk-fb-label tk-is-quiet', { opacity: 0 }, page)
  const heads = [
    sc.text(132, top - 44, 'NO.', 'tk-fb-label tk-is-quiet tk-end', { opacity: 0 }, page),
    sc.text(1520, top - 44, 'REMARKS', 'tk-fb-label tk-is-quiet tk-end', { opacity: 0 }, page)
  ]
  return {
    page,
    paint(now: number): void {
      const ruled = (part: SVGPathElement, from: number): void => {
        const share = run(now, from, 0.9, EASE.inOut)
        draw(part, now < LIFT ? carried(share, sc) : share)
      }
      rules.forEach((rule, index) => ruled(rule, 0.2 + index * 0.09))
      ruled(side, 0.5)
      rise(title, run(now, 0.4, 0.7, EASE.spring), 8)
      heads.forEach((head, index) => rise(head, run(now, 0.5 + index * 0.15, 0.7, EASE.spring), 8))
    }
  }
}

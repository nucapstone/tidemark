/**
 * Slide 8's passes as dots: each leaves its anchor's mark on the coast, west
 * to east, and falls into the pooled swarm, which parts into a strip per
 * anchor, then stacks into one column for each tenth of a centimeter as the
 * axis zooms, and slides with the reading onto the agency's zero.
 */
import { lerp } from '@tidemark/kit/drawing'

import type { Scene }                                       from '../../beats/scene.ts'
import { fx }                                               from './motion.ts'
import { EASE, run }                                        from './timeline.ts'
import { ANCHORS, CHART, DOTS, RADIUS, type View, across }  from './yardstick-data.ts'
import { LAUNCH }                                           from './yardstick-coast.ts'
import { SAID }                                             from './yardstick-said.ts'

const FLY    = 1.1
const SPREAD = 1.5
const STACKED = 3.2

/**
 * The second each dot leaves its anchor: the anchors a beat apart, and the
 * dots of one in a fixed shuffle across the spread.
 */
const LEAVES = DOTS.map(() => 0)
for (const anchor of ANCHORS) {
  const own = DOTS.flatMap((dot, k) => dot.anchor === anchor ? [k] : [])
  own.toSorted((a, b) => ((Math.sin(a * 12.9898) * 43758.5453) % 1) - ((Math.sin(b * 12.9898) * 43758.5453) % 1))
    .forEach((k, rank) => { LEAVES[k] = LAUNCH + anchor.index * 0.38 + rank / own.length * SPREAD })
}
const SPAN = [Math.min(...LEAVES), Math.max(...LEAVES) + FLY] as const

/**
 * The dots in two groups, those within each anchor's spread of its median and
 * those outside it, which fade before the zoom and further as the slide lands,
 * and a painter placing every dot at `now`, leaving from `origins`.
 */
export function dots(sc: Scene, parent: Element, origins: readonly (readonly [number, number])[]) {
  const group = sc.g({}, parent)
  const inside  = sc.g({}, group)
  const outside = sc.g({}, group)
  const nodes = DOTS.map(dot => sc.el('circle', { class: 'tk-ys-fill', opacity: 0, r: RADIUS, style: dot.anchor.hue }, dot.focus ? inside : outside))
  let held = ''
  return {
    paint(now: number, view: View): void {
      const dim = run(now, SAID.each - 0.2, 0.6, EASE.inOut) * 0.78 + run(now, SAID.spreads - 0.3, 0.7, EASE.inOut) * 0.06 + run(now, SAID.those, 0.7, EASE.inOut) * 0.08
      outside.setAttribute('opacity', fx(1 - dim))
      const key = `${view.part}:${view.z}:${view.sh}:${Math.min(SPAN[1], Math.max(SPAN[0], now))}`
      if (key === held) return
      held = key
      const ez = EASE.inOut(view.z)
      const r  = lerp(RADIUS, STACKED, ez).toFixed(2)
      DOTS.forEach((dot, k) => {
        const f = run(now, LEAVES[k]!, FLY)
        const node = nodes[k]!
        node.setAttribute('opacity', fx(Math.min(1, f * 4) * (f > 0 ? 1 : 0)))
        if (f <= 0) return
        const [hx, hy] = origins[dot.anchor.index]!
        const x  = hx + (across(lerp(dot.value, dot.column, ez) - view.sh, view.z) - hx) * f
        const y1 = hy + (dot.pooled - hy) * f - Math.sin(Math.PI * f) * 40
        node.setAttribute('cx', fx(x))
        node.setAttribute('cy', fx(y1 + (lerp(dot.row, dot.stack, ez) - y1) * view.part))
        node.setAttribute('r', r)
      })
    }
  }
}

/**
 * The clip that cuts the reading at the chart's edges once the zoom starts,
 * so the faded passes past -6 and +10 leave at the sides.
 */
export function clipOf(sc: Scene): string {
  const id = sc.id('chart')
  const clip = sc.el('clipPath', { id }, sc.defs)
  sc.el('rect', { height: CHART.bottom - CHART.top + 70, width: CHART.right - CHART.left + 24, x: CHART.left - 12, y: CHART.top - 6 }, clip)
  return `url(#${id})`
}

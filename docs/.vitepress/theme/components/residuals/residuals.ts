import { Choice }                                from '@tidemark/kit/controls'
import * as svg                                  from '@tidemark/kit/drawing'
import { type VNode, defineComponent, h, ref }   from 'vue'

import * as residuals from '../../../lib/shared/residuals/residuals.ts'

/**
 * How each reach reads on the choice above the figure.
 */
const SAID: Readonly<Record<residuals.Axis, string>> = { 25: '±25 cm', 100: '±1 m', 300: '±3 m', all: 'All' }

/**
 * The words a reader takes from one gauge's row, its name, what kind of gauge
 * it is, its median and spread, and the uncertainty of an uncertain anchor's
 * offset.
 */
function described(gauge: residuals.Gauge): string {
  const kind = [gauge.anchor ? 'Anchor' : 'Target', residuals.besideOf(gauge)].filter(Boolean).join(', ')
  const said = `${gauge.name}. ${kind}. Median ${residuals.spoken(gauge.median)}, `
    + `median absolute deviation ${residuals.spoken(gauge.mad)}, over ${gauge.passes} passes.`
  return gauge.uncertain && gauge.offset !== null ? `${said} NAVD 88 offset ±${residuals.spoken(gauge.offset)}.` : said
}

/**
 * An arrow at the axis's edge on the side a median falls past it.
 */
function past(scale: residuals.Scale, side: -1 | 1, y: number): VNode {
  const { arrow, left, right, width } = residuals.TUNING
  const edge = side > 0 ? width - right : left
  return h('path', {
    class : 'tm-residuals-past',
    d     : `M${edge} ${y - arrow.half} L${edge + arrow.long * side} ${y} L${edge} ${y + arrow.half} Z`
  })
}

/**
 * One gauge's row, its name and the words beside it, its pass count at the
 * right, the dashed bracket of an uncertain anchor's offset, and its median as
 * a point on the line of its median absolute deviation, filled where the lab
 * rates the gauge high and hollow otherwise, or an arrow where the median
 * falls past the axis.
 */
function row(gauge: residuals.Gauge, scale: residuals.Scale, y: number): VNode {
  const { bracket, gap, inset, left, point, right, row: tall, width } = residuals.TUNING
  const middle = y + tall / 2
  const side   = residuals.besideOf(gauge)
  const off    = scale.past(gauge.median)
  return h('g', { 'aria-label': described(gauge), 'class': 'tm-residuals-row', 'role': 'listitem', 'tabindex': 0 }, [
    h('title', {}, described(gauge)),
    h('rect', { class: 'tm-residuals-hit', height: tall, width, x: 0, y }),
    h('text', { class: 'tm-residuals-name', x: inset, y: middle + 4 }, gauge.name.replace(/, (ME|Maine)$/u, '')),
    side ? h('text', { 'class': 'tm-residuals-label', 'text-anchor': 'end', 'x': left - gap, 'y': middle + 4 }, side) : null,
    h('text', { class: 'tm-residuals-label', x: width - right + gap, y: middle + 4 }, String(gauge.passes)),
    gauge.uncertain && gauge.offset !== null
      ? h('rect', {
        class  : 'tm-residuals-offset',
        height : bracket,
        width  : scale.x(gauge.median + gauge.offset) - scale.x(gauge.median - gauge.offset),
        x      : scale.x(gauge.median - gauge.offset),
        y      : middle - bracket / 2
      })
      : null,
    ...off ? [past(scale, off, middle)] : [
      h('path', { class: 'tm-residuals-spread', d: svg.level(middle, scale.x(gauge.median - gauge.mad), scale.x(gauge.median + gauge.mad)) }),
      h('circle', { class: gauge.tier === 'high' ? 'tm-residuals-median' : 'tm-residuals-median tm-residuals-hollow', cx: scale.x(gauge.median), cy: middle, r: point })
    ]
  ])
}

/**
 * The plate's frame, the goal's band either side of zero, the residual axis's
 * gridlines and ticks, and the heads over the residuals and the pass counts.
 */
function frame(scale: residuals.Scale, bottom: number): VNode[] {
  const { gap, left, right, top, width } = residuals.TUNING
  const [from, to] = [scale.x(-residuals.GOAL), scale.x(residuals.GOAL)]
  return [
    h('rect', { class: 'tm-residuals-goal', height: bottom - top + 6, width: to - from, x: from, y: top - 6 }),
    h('path', { class: 'tm-residuals-goal-edge', d: `${svg.plumb(from, top - 6, bottom)} ${svg.plumb(to, top - 6, bottom)}` }),
    h('text', { 'class': 'tm-residuals-goal-label', 'text-anchor': 'middle', 'x': (from + to) / 2, 'y': top - 10 }, `±${residuals.GOAL} cm goal`),
    ...residuals.ticksOf(scale.reach).flatMap(tick => [
      h('path', { class: tick === 0 ? 'tm-residuals-zero' : 'tm-residuals-grid', d: svg.plumb(scale.x(tick), top - 6, bottom) }),
      h('text', { 'class': 'tm-residuals-label', 'text-anchor': 'middle', 'x': scale.x(tick), 'y': bottom + 16 }, tick === 0 ? '0' : residuals.spoken(tick))
    ]),
    h('text', { class: 'tm-residuals-label', x: left, y: 16 }, 'SWOT less the gauge'),
    h('text', { class: 'tm-residuals-label', x: width - right + gap, y: 16 }, 'passes')
  ]
}

/**
 * Every gauge's residuals on one axis, the anchors in a section apart from the
 * targets, each ordered by its median.
 */
function plate(axis: residuals.Axis): VNode {
  const { inset, row: tall, top, width } = residuals.TUNING
  const scale    = residuals.scaleOf(axis)
  const sections = residuals.sectionsOf()
  const rows: VNode[] = []
  let y = top
  for (const section of sections) {
    rows.push(h('text', { class: 'tm-caps tm-residuals-section', x: inset, y: y + 14 }, section.label))
    y += tall
    for (const gauge of section.gauges) {
      rows.push(row(gauge, scale, y))
      y += tall
    }
  }
  return h('svg', {
    'aria-label' : 'Each gauge\'s median residual and median absolute deviation against the ±5 cm goal',
    'class'      : 'tm-residuals-plot',
    'role'       : 'list',
    'viewBox'    : `0 0 ${width} ${y + 24}`
  }, [...frame(scale, y), ...rows])
}

/**
 * The residuals figure, each gauge's median residual as a point on the line of
 * its median absolute deviation, the anchors apart from the targets, the lower
 * quality and pending gauges hollow and named, an uncertain anchor's NAVD 88
 * offset bracketed, under a choice of how far the axis reaches.
 */
export const GaugeResiduals = defineComponent({
  name: 'GaugeResiduals',

  setup() {
    const chosen = ref<residuals.Axis>(residuals.OPENS)
    const choice = new Choice(chosen, residuals.AXES)
    return () => h('div', { class: 'tm-residuals' }, [
      h('div', { 'aria-label': 'Axis', 'class': 'tm-choice', ...choice.group }, residuals.AXES.map(axis =>
        h('label', { class: 'tm-caps tm-choice-option', ...choice.option(axis) }, [choice.radio(axis), SAID[axis]]))),
      h('div', { class: 'tm-plate' }, [plate(chosen.value)])
    ])
  }
})

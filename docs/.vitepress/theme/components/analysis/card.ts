import { type VNode, h, mergeProps } from 'vue'

import * as analysis from '../../../lib/shared/analysis/graph.ts'
import type { Card } from '../../controls/card.ts'
import { inline }    from '../../controls/inline.ts'

type Side = (typeof analysis.TIDES)[number]

/**
 * A step and the edge leaving it, drawn small beside each count, rising out of
 * the steps a step came from and falling into the steps it ends up in.
 */
const EDGES: Readonly<Record<Side, string>> = {
  from : '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="2.4" r="1.8"/>'
    + '<path d="M6 4.2 V7.6"/><rect x="2.5" y="7.6" width="7" height="3.4" rx="1"/></svg>',
  into : '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="1" width="7" height="3.4" rx="1"/>'
    + '<path d="M6 4.4 V7.8"/><circle cx="6" cy="9.6" r="1.8"/></svg>'
}
const LABELS: Readonly<Record<Side, string>> = { from: 'Reads', into: 'Read by' }
const TOWARD: Readonly<Record<Side, string>> = { from: 'above', into: 'below' }

/**
 * How many steps lie the given way from the held one, after the glyph of a step
 * and its edge, the count spelled out for a screen reader.
 */
function counted(side: Side, count: number): VNode {
  const said = `${count} ${count === 1 ? 'step' : 'steps'} ${TOWARD[side]}`
  return h('span', { class: 'tm-step-count', title: said }, [
    h('span', { class: 'tm-step-glyph', innerHTML: EDGES[side] }),
    h('span', { 'aria-hidden': 'true' }, String(count)),
    h('span', { class: 'visually-hidden' }, said)
  ])
}

/**
 * One row of the card's well, ringed in its side's wash, naming each step that
 * way on the rounded tile a code token takes, tinted in the same wash, and
 * closing on how many steps lie that way in all.
 */
const linked = (side: Side, names: readonly string[], count: number): VNode => h('div', {
  class : 'tm-step-link',
  style : { '--ring': analysis.ink(side), '--word': analysis.word(side) }
}, [
  h('i', { class: 'tm-step-ring' }),
  h('span', { class: 'tm-caps tm-step-label' }, LABELS[side]),
  h('span', { class: 'tm-step-names' }, names.map(name => h('span', { class: 'tm-step-chip' }, name))),
  counted(side, count)
])

/**
 * A staff of one tick per layer standing up the band's left edge, the tick of
 * the held step's layer drawn long in its hue.
 */
const staff = (depth: number, layers: number): VNode => h('span', {
  'aria-label' : `Layer ${depth + 1} of ${layers}`,
  class        : 'tm-step-staff',
  role         : 'img'
}, Array.from({ length: layers }, (_, layer) => h('i', { class: { on: layer === depth } })))

/**
 * The hue a card for `step` lays its band in and the color its words for the
 * step take, which the step card and the promise card both set.
 */
export const hued = (step: analysis.Step): Record<string, string> => ({
  '--tm-card-hue'  : analysis.inkOf(step),
  '--tm-step-text' : analysis.word(analysis.markOf(step))
})

/**
 * The card for one step, whose band stands the layer staff beside the step
 * written as its function, the name heavy and the steps it reads light, and
 * closes on a tag naming its kind. The step's own sentence follows with its
 * code set as code, and the well names the steps it reads and the steps that
 * read it, each row closing on how many steps lie that way.
 *
 * Args:
 *   step : The step the reader holds.
 *   plan : The laid-out graph, which the layers and both counts read.
 *   card : The card the step opens in, which seats and names the panel.
 */
export function stepCard(step: analysis.Step, plan: analysis.Laid, card: Card<analysis.Step>): VNode {
  const readBy = analysis.readers(step.name, plan.steps)
  const rows   = [
    step.reads.length > 0 ? linked('from', step.reads, analysis.above(step.name, plan.steps).size - 1) : null,
    readBy.length > 0 ? linked('into', readBy, analysis.below(step.name, plan.steps).size - 1) : null
  ].filter(row => row !== null)

  return h('div', mergeProps(
    { class: 'tr tm-step', style: hued(step) },
    card.seated,
    { onPointerenter: card.hold, onPointerleave: card.release }
  ), [
    h('div', { class: 'tm-card-band tm-step-band' }, [
      staff(plan.at.get(step.name)!.depth, plan.bands.length),
      h('span', { class: 'tm-step-sig' }, [
        h('b', {}, step.name),
        h('span', { class: 'tm-step-args' }, `(${step.reads.join(', ')})`)
      ]),
      h('span', { class: 'tm-caps tm-step-tag' }, step.kind)
    ]),
    h('p', { class: 'tm-step-says' }, inline(step.says)),
    rows.length > 0 ? h('div', { class: 'tm-card-well tm-step-links' }, rows) : null
  ])
}

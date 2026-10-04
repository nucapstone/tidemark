import { type VNode, defineComponent, h, shallowRef } from 'vue'

import * as analysis from '../../../lib/shared/analysis/graph.ts'
import { Choice }    from '../../controls/choice.ts'
import { Stack }     from '../../controls/stack.ts'
import { inline }    from '../../inline.ts'
import { hued }      from './card.ts'

/**
 * Joins names the way English writes a list, two by `and` and three or more by
 * commas with `and` before the last.
 */
const SERIAL = new Intl.ListFormat('en', { type: 'conjunction' })
const TICK   = '<svg class="tm-promise-tick" viewBox="0 0 12 12" aria-hidden="true">'
  + '<path d="M2.6 6.4 L5 8.7 L9.6 3.6"/></svg>'
const TURNS = [
  {
    by    : -1,
    glyph : '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.4 2.8 L4.2 6 L7.4 9.2"/></svg>',
    said  : 'The step before'
  },
  {
    by    : 1,
    glyph : '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.6 2.8 L7.8 6 L4.6 9.2"/></svg>',
    said  : 'The step after'
  }
] as const

const coded = (name: string): string => `\`${name}\``

/**
 * What a checked table's card says, each promise the check keeps a sentence
 * after a tick, over a well naming the step a broken promise stops the run at
 * and the steps reading the table it never reaches.
 */
function kept(step: analysis.Step, promises: analysis.Promises, readers: readonly string[]): VNode[] {
  const reads = readers.length > 1 ? 'read' : 'reads'
  const later = readers.length > 0 ? `, before ${listed(readers.map(coded))} ${reads} it` : ''
  return [
    h('ul', { class: 'tm-promise-list' }, promises.sentences.map(sentence =>
      h('li', {}, [h('span', { innerHTML: TICK }), h('span', {}, inline(sentence))]))),
    h('p', { class: 'tm-card-well tm-promise-foot' }, inline(
      `A table that breaks any of these stops the run at ${coded(step.name)}${later}.`))
  ]
}

const listed = (names: readonly string[]): string => SERIAL.format(names)

/**
 * What an object's card says, that the run checks nothing at its step, and
 * where every step reading it returns a checked table, that each of those is
 * checked instead.
 */
function unkept(step: analysis.Step, readers: readonly string[], plan: analysis.Laid): VNode {
  const checked = readers.length > 0 && readers.every(name => analysis.by(plan.steps, name)?.promises)
  const are     = readers.length > 1 ? 'are each' : 'is'
  const instead = checked ? `, and ${listed(readers.map(coded))} ${are} checked instead` : ''
  return h('p', { class: 'tm-promise-none' }, inline(
    `${coded(step.name)} returns an object rather than a table, so the run checks nothing at this step${instead}.`))
}

/**
 * The card for one step, its band naming the step and the schema its table is
 * checked against, over what the check on that table keeps, or the one
 * sentence an object's card says, stretched to the height of the layer it
 * stands in.
 *
 * Args:
 *   step : The step the card states.
 *   plan : The laid-out graph, which names the steps reading this one.
 */
export function promiseCard(step: analysis.Step, plan: analysis.Laid): VNode {
  const readers = analysis.readers(step.name, plan.steps)
  return h('div', {
    class       : 'tm-card tm-promise',
    'data-step' : step.name,
    key         : step.name,
    style       : hued(step)
  }, [
    h('div', { class: 'tm-card-band tm-promise-band' }, [
      h('span', { class: 'tm-promise-step' }, step.name),
      h('span', { class: 'tm-caps tm-promise-model' }, step.promises?.model ?? 'not checked')
    ]),
    ...step.promises ? kept(step, step.promises, readers) : [unkept(step, readers, plan)]
  ])
}

/**
 * The promises the check on each table keeps, as one card for the step a
 * reader picks. Two turns either side of a rule of ticks walk the steps in the
 * order the plate draws them, the rule raising the tick of the step shown, and
 * every step's card stands in one stack at the height of the tallest, so
 * picking a step moves neither the card nor anything beneath it. The card
 * opens on the first step whose table a schema checks.
 */
export const TablePromises = defineComponent({
  name: 'TablePromises',

  setup() {
    const plan   = analysis.laid()
    const order  = plan.bands.flat()
    const held   = shallowRef(order.find(step => step.promises)!)
    const choice = new Choice(held, order)

    const turned = (one: (typeof TURNS)[number]): VNode => h('button', {
      'aria-label' : one.said,
      class        : 'tm-turn',
      'data-turn'  : one.by,
      innerHTML    : one.glyph,
      onClick      : () => { held.value = order.at((order.indexOf(held.value) + one.by) % order.length)! },
      type         : 'button'
    })
    const ticked = (step: analysis.Step): VNode => h('button', {
      ...choice.option(step),
      'aria-label' : step.name,
      class        : ['tm-tick', { 'tm-tick-open': !step.promises }],
      style        : { '--tm-tick-ink': analysis.inkOf(step) },
      title        : step.name,
      type         : 'button'
    }, [h('i')])

    return () => h('div', { class: 'tr tm-promises' }, [
      h('div', { 'aria-label': 'The step the card shows', class: 'tm-turns', role: 'group' }, [
        turned(TURNS[0]),
        h('span', { ...choice.group, 'aria-label': 'Steps', class: 'tm-ticks' }, order.map(ticked)),
        turned(TURNS[1])
      ]),
      h(Stack, { class: 'tm-promise-dock', shown: held.value.name }, () =>
        order.map(step => promiseCard(step, plan)))
    ])
  }
})

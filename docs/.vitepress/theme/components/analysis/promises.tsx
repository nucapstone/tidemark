import { inline }                                  from '@tidemark/kit/chrome'
import { Choice, Stack }                           from '@tidemark/kit/controls'
import { tv }                                      from 'tailwind-variants/lite'
import { type VNode, defineComponent, shallowRef } from 'vue'

import * as analysis from '../../../lib/shared/analysis/graph.ts'
import { listed }    from '../../../lib/shared/common/listed.ts'
import { hued }      from './card.tsx'

/**
 * The parts of the promises, two turns either side of a rule of one tick per
 * step, over a dock holding every step's card in one cell, so each card
 * stands at the height of the tallest and a pick moves nothing on the page.
 * A turn is a round button on the raised ground ringed in the rule, the ring
 * drawn in the link under the pointer. A tick reaches the whole height of the
 * rule as its button, so the tick itself grows inside a box that never
 * changes size, rising under the pointer and standing tallest while picked.
 * The boxes share whatever width the turns leave, and a tick narrows to three
 * fifths of its box where the rule holds more steps than fit at full width.
 * A card's band names the step heavy in the numerals beside the schema
 * quiet, over its promises, each after a tick in the celadon, and a foot
 * quiet and small naming where a broken promise stops the run.
 */
const PARTS = tv({
  slots: {
    band   : 'tm-card-band flex flex-wrap items-baseline justify-between gap-x-12.8 gap-y-4.8 px-14.4 pt-8.8 pb-8',
    base   : 'tr grid grid-cols-1 gap-11.2',
    card   : 'tm-card flex h-full flex-col text-13.76/1.55 text-ink',
    code   : 'px-4 py-1 text-em-0.84',
    foot   : 'tm-card-well m-0 px-14.4 pt-8.8 pb-10.4 text-12.8 text-quiet',
    list   : 'm-0 grid flex-auto list-none content-start gap-6.4 px-14.4 pt-11.2 pb-12 *:m-0 *:flex *:items-baseline *:gap-8.8',
    model  : 'caps text-quiet',
    none   : 'm-0 flex-auto px-14.4 pt-11.2 pb-12.8 text-quiet',
    rule   : 'flex h-36 items-center gap-11.2',
    step   : 'font-numerals text-14.72 font-800 -tracking-0.01',
    ticks  : 'flex h-34 min-w-0 flex-auto items-stretch',

    mark: [
      'block h-12 w-6 max-w-3/5 rounded-2 duration-move group-hover:h-16 group-on:h-22 motion-safe:transition-all',
      'group-data-focus-visible:outline-2 group-data-focus-visible:outline-offset-2 group-data-focus-visible:outline-link'
    ],

    tick: 'group grid min-w-0 flex-1 cursor-pointer items-end justify-items-center pb-7',

    turn: [
      'grid size-32 flex-none cursor-pointer place-items-center rounded-pill border-0 bg-elevated p-0 text-link',
      'shadow-turn duration-hover hover:shadow-turned motion-safe:transition-shadow',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link',
      '*:size-13 *:fill-none *:stroke-current *:stroke-1.7'
    ]
  }
})()
/**
 * The tick before each promise a card keeps, a check in the celadon.
 */
const TICK = '<svg class="size-12 flex-none translate-y-1 fill-none stroke-celadon-shown stroke-1.8" viewBox="0 0 12 12" '
           + 'aria-hidden="true"><path d="M2.6 6.4 L5 8.7 L9.6 3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
/**
 * The two turns, each stepping one step through the run.
 */
const TURNS = [
  {
    by    : -1,
    glyph : '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.4 2.8 L4.2 6 L7.4 9.2" '
          + 'stroke-linecap="round" stroke-linejoin="round"/></svg>',
    said  : 'The step before'
  },
  {
    by    : 1,
    glyph : '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.6 2.8 L7.8 6 L4.6 9.2" '
          + 'stroke-linecap="round" stroke-linejoin="round"/></svg>',
    said  : 'The step after'
  }
] as const

const coded = (name: string): string => `\`${name}\``

/**
 * How a step's tick is filled, in the step's own hue where it is picked and
 * in that hue washed over the page where not, while the tick of a step whose
 * table no schema checks stands open, ringed in the hue.
 */
function inked(step: analysis.Step, picked: boolean): Record<string, string> {
  const ink  = analysis.inkOf(step)
  const fill = picked ? ink : step.promises ? `color-mix(in srgb, ${ink} var(--tm-share-40), var(--tm-page))` : 'transparent'
  return step.promises ? { backgroundColor: fill } : { backgroundColor: fill, boxShadow: `inset 0 0 0 var(--tm-stroke-1\\.4) ${ink}` }
}

/**
 * What a checked table's card says, each promise the check keeps a sentence
 * after a tick, over a well naming the step a broken promise stops the run at
 * and the steps reading the table it never reaches.
 */
function kept(step: analysis.Step, promises: analysis.Promises, readers: readonly string[]): VNode[] {
  const reads = readers.length > 1 ? 'read' : 'reads'
  const later = readers.length > 0 ? `, before ${listed(readers.map(coded))} ${reads} it` : ''
  return [
    <ul class={PARTS.list()}>
      {promises.sentences.map(sentence => <li><span innerHTML={TICK} /><span>{inline(sentence, PARTS.code())}</span></li>)}
    </ul>,
    <p class={PARTS.foot()}>
      {inline(`A table that breaks any of these stops the run at ${coded(step.name)}${later}.`, PARTS.code())}
    </p>
  ]
}

/**
 * What an object's card says, that the run checks nothing at its step, and
 * where every step reading it returns a checked table, that each of those is
 * checked instead.
 */
function unkept(step: analysis.Step, readers: readonly string[], plan: analysis.Laid): VNode {
  const checked = readers.length > 0 && readers.every(name => analysis.by(plan.steps, name)?.promises)
  const are     = readers.length > 1 ? 'are each' : 'is'
  const instead = checked ? `, and ${listed(readers.map(coded))} ${are} checked instead` : ''
  return (
    <p class={PARTS.none()}>
      {inline(`${coded(step.name)} returns an object rather than a table, so the run checks nothing at this step${instead}.`, PARTS.code())}
    </p>
  )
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
  return (
    <div class={PARTS.card()} data-step={step.name} key={step.name} style={hued(step)}>
      <div class={PARTS.band()}>
        <span class={PARTS.step()} style={{ color: analysis.word(analysis.markOf(step)) }}>{step.name}</span>
        <span class={PARTS.model()}>{step.promises?.model ?? 'not checked'}</span>
      </div>
      {step.promises ? kept(step, step.promises, readers) : [unkept(step, readers, plan)]}
    </div>
  )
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
    const order  = plan.columns.flat()
    const held   = shallowRef(order.find(step => step.promises)!)
    const choice = new Choice(held, order)

    const turned = (one: (typeof TURNS)[number]): VNode => (
      <button
        aria-label={one.said}
        class={PARTS.turn()}
        data-turn={one.by}
        innerHTML={one.glyph}
        onClick={() => { held.value = order.at((order.indexOf(held.value) + one.by) % order.length)! }}
        type='button'
      />
    )
    const ticked = (step: analysis.Step): VNode => (
      <label {...choice.option(step)} class={PARTS.tick()} title={step.name}>
        {choice.radio(step, { 'aria-label': step.name })}
        <i class={PARTS.mark()} style={inked(step, step === held.value)} />
      </label>
    )

    return () => (
      <div class={PARTS.base()}>
        <div aria-label='The step the card shows' class={PARTS.rule()} role='group'>
          {turned(TURNS[0])}
          <span {...choice.group} aria-label='Steps' class={PARTS.ticks()}>{order.map(ticked)}</span>
          {turned(TURNS[1])}
        </div>
        <Stack shown={held.value.name}>{{ default: () => order.map(step => promiseCard(step, plan)) }}</Stack>
      </div>
    )
  }
})

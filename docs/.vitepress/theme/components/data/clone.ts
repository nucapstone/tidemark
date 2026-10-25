import { type UseClipboardReturn, useClipboard } from '@vueuse/core'
import { useData }                               from 'vitepress'
import { type VNode, defineComponent, h, ref }   from 'vue'

import { type Step, stepsOf }     from '../../../lib/shared/data/clone.ts'
import { CLONE_KEY, type Cloned } from '../../../lib/shared/site/content-schemas.ts'
import { inline }                 from '../../controls/inline.ts'
import { Reach }                  from '../../controls/reaching.ts'
import { Stack }                  from '../../controls/stack.ts'
import { everyValue }             from '../../controls/values.ts'
import { Shelf }                  from './shelf.ts'

/**
 * The marks a command's chip shows, two sheets to copy from at rest and a tick
 * once it has copied.
 */
const COPY = '<svg viewBox="0 0 14 14" aria-hidden="true"><rect x="4.5" y="4.5" width="7" height="7" rx="1.6"/>'
           + '<path d="M9.5 4.5V3.6A1.1 1.1 0 0 0 8.4 2.5H3.6A1.1 1.1 0 0 0 2.5 3.6v4.8A1.1 1.1 0 0 0 3.6 9.5h.9"/></svg>'
const DONE = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3.2 7.4 5.8 10l5-6"/></svg>'

/**
 * One command as a chip a reader copies with one press, which ticks once it
 * has copied.
 */
function chip(run: string, clipboard: UseClipboardReturn<false>): VNode {
  const copied = clipboard.copied.value && clipboard.text.value === run
  return h('button', {
    'aria-label' : `Copy ${run}`,
    'class'      : ['tm-clone-copy', { 'tm-clone-copied': copied }],
    'onClick'    : () => { void clipboard.copy(run) },
    'type'       : 'button'
  }, [
    h('span', { 'aria-hidden': 'true', 'class': 'tm-clone-prompt' }, '$'),
    h('code', {}, run),
    h('span', { class: 'tm-clone-mark', innerHTML: copied ? DONE : COPY })
  ])
}

/**
 * The clone's foot: its name and the step shown, the stones on one track with
 * a fill gliding along it to the step shown, and the panel beneath fading to
 * that step's commands and what it fills.
 */
const foot = (steps: readonly Step[], stepping: Reach<number>, clipboard: UseClipboardReturn<false>): VNode => h('div', {
  class : 'tm-clone-foot',
  style : { '--tm-clone-at': stepping.shown.value, '--tm-clone-steps': steps.length }
}, [
  h('p', { class: 'tm-clone-named' }, [
    h('span', { class: 'tm-caps' }, 'Fresh clone'),
    h('span', { class: 'tm-clone-count' }, `Step ${stepping.shown.value + 1} of ${steps.length}`)
  ]),
  h('div', { 'aria-label': 'How far along the clone is shown', 'class': 'tm-clone-track', 'role': 'group' }, [
    h('span', { 'aria-hidden': 'true', 'class': 'tm-clone-fill' }),
    ...steps.map((step, index) => stone(step, index, stepping))
  ]),
  h(Stack, { class: 'tm-clone-panel', shown: stepping.shown.value }, () => steps.map((step, index) => h('div', { class: 'tm-clone-step', key: index }, [
    h('p', { class: 'tm-clone-runs' }, step.runs.map(run => chip(run, clipboard))),
    h('p', { class: 'tm-clone-fills' }, inline(`${step.fills}.`))
  ])))
])

/**
 * The stone for one step, its number, or a tick once the clone shown is past
 * it, beside its title. Pressing it keeps the clone at its step, and pointing
 * at it or focusing it previews that step.
 */
const stone = (step: Step, index: number, stepping: Reach<number>): VNode => h('button', {
  ...stepping.marks(index),
  class: ['tm-clone-stone', {
    'tm-clone-done' : index < stepping.shown.value,
    'tm-clone-kept' : index === stepping.picked.value,
    'tm-clone-now'  : index === stepping.shown.value
  }]
}, [
  h('span', { 'aria-hidden': 'true', 'class': 'tm-clone-number', 'innerHTML': index < stepping.shown.value ? DONE : String(index + 1) }),
  h('span', { class: 'tm-clone-stone-title' }, step.title)
])

/**
 * The Data overview's figure of a fresh clone filled step by step, the
 * steps as stones on one track under the clone: a fill glides along the track
 * to the step a reader points at, the clone above fills as far as that step
 * while they point, and a panel beneath the track fades to the step's
 * commands, each a chip a reader copies with one press, and to what the step
 * fills. Pressing a stone keeps the clone there. The overview's table of the
 * data the project keeps, which the figure stands over, stays folded shut
 * beneath it.
 */
export const FreshClone = defineComponent({
  name: 'FreshClone',

  setup(_props, { slots }) {
    const { frontmatter } = useData()
    const cloned          = frontmatter.value[CLONE_KEY] as Cloned
    const steps           = stepsOf(cloned.clone)
    const stepping        = new Reach(ref(steps.length - 1))
    const clipboard       = useClipboard({ legacy: true })
    return () => h('div', { class: 'tm-clone-figure' }, [
      h(Shelf, { blocks: cloned.blocks, fetched: steps[stepping.shown.value]!.holds }, () => [foot(steps, stepping, clipboard)]),
      everyValue(slots.default)
    ])
  }
})

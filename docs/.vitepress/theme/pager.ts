import { type VNode, h, mergeProps } from 'vue'

import type { Choice } from './choice.ts'

/**
 * What a pager steps through, meaning every item in order, the one `shown`
 * and the `choice` that holds it, the `label` the dots are read out under,
 * `turn`, which moves the pager `by` one item back or on, and the name a
 * reader knows each item by, which is the item itself unless `named` says
 * otherwise.
 */
interface Paging<T> {
  choice : Choice<T>
  items  : readonly T[]
  label  : string
  shown  : T
  turn   : (by: number) => void
  named? : (item: T) => string
}

/**
 * A run of items a widget shows one at a time, as a caption naming the one
 * shown and its place in the run, Back and Next, which wrap at either end,
 * and a dot for every item as one radio group, which the arrow keys walk.
 */
export function pager<T>({ choice, items, label, named = String, shown, turn }: Paging<T>): VNode {
  return h('div', { class: 'tm-pager' }, [
    h('div', { class: 'tm-pager-head' }, [
      h('span', { class: 'tm-caps' }, `${items.indexOf(shown) + 1} of ${items.length} · ${named(shown)}`),
      h('span', { class: 'tm-pager-turns' }, [
        h('button', { class: 'tm-button', onClick: () => { turn(-1) }, type: 'button' }, [
          h('span', { 'aria-hidden': 'true' }, '← '),
          'Back'
        ]),
        h('button', { class: 'tm-button', onClick: () => { turn(1) }, type: 'button' }, [
          'Next',
          h('span', { 'aria-hidden': 'true' }, ' →')
        ])
      ])
    ]),
    h('div', mergeProps(choice.group, { 'aria-label': label, class: 'tm-pager-dots' }), items.map(item =>
      h('button', mergeProps(choice.option(item), {
        'aria-label' : named(item),
        class        : 'tm-pager-dot',
        title        : named(item),
        type         : 'button'
      }))))
  ])
}

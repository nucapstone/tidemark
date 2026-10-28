import * as pagination                                from '@zag-js/pagination'
import { tv }                                         from 'tailwind-variants/lite'
import { type PropType, type VNode, defineComponent } from 'vue'

import { useConnected } from './machine.ts'

/**
 * The pager's parts: a head naming the item shown and its place in the run
 * beside Back and Next, which fade and take no press at either end, over a
 * dot for every item, ringed in the quiet ink and growing under the pointer,
 * the one shown filled in the link's color.
 */
const PARTS = tv({
  slots: {
    base  : 'grid gap-8',
    dots  : 'flex gap-6',
    head  : 'flex flex-wrap items-center justify-between gap-x-10 gap-y-6',
    turn  : 'tm-button disabled:pointer-events-none disabled:opacity-40',
    turns : 'flex gap-6',

    dot: [
      'size-10 cursor-pointer rounded-5 border-1.5 border-quiet p-0',
      'hover:scale-125 hover:border-link data-selected:border-link data-selected:bg-link',
      'focus-visible:focus-ring',
      'motion-safe:transition motion-safe:duration-hover'
    ]
  }
})()

/**
 * A run a widget shows one item at a time on Zag.js's `pagination` machine,
 * as a head naming the item `shown` and its place in the run beside Back and
 * Next, which stop at either end, over a dot for every item that takes a
 * reader straight to it, each named as the widget names its item. It writes
 * the item a reader moves to back as `update:shown`, so a widget binds it with
 * `v-model:shown`.
 *
 * Args:
 *   items : Every item, in order.
 *   label : What the run is read out as.
 *   named : The name a reader knows each item by, the item itself where the
 *     widget gives none.
 *   shown : The item shown.
 */
export const Pager = defineComponent({
  emits : ['update:shown'],
  name  : 'Pager',

  props: {
    items : { required: true, type: Array as PropType<readonly string[]> },
    label : { required: true, type: String },
    named : { default: (item: string) => item, type: Function as PropType<(item: string) => string> },
    shown : { required: true, type: String }
  },

  setup(props, { emit }) {
    const itemAt = (page: number): string => props.items[page - 1]!
    const api    = useConnected(pagination.machine, pagination.connect, () => ({
      count        : props.items.length,
      onPageChange : ({ page }: pagination.PageChangeDetails) => { emit('update:shown', itemAt(page)) },
      page         : props.items.indexOf(props.shown) + 1,
      pageSize     : 1,
      translations : {
        itemLabel        : ({ page }: { page: number }) => props.named(itemAt(page)),
        nextTriggerLabel : 'Next',
        prevTriggerLabel : 'Back',
        rootLabel        : props.label
      }
    }))
    return (): VNode => (
      <div {...api.value.getRootProps()} class={PARTS.base()} role='group'>
        <div class={PARTS.head()}>
          <span class='tm-caps'>
            {`${api.value.page} of ${api.value.totalPages} · ${props.named(props.shown)}`}
          </span>
          <span class={PARTS.turns()}>
            <button {...api.value.getPrevTriggerProps()} class={PARTS.turn()}>
              <span aria-hidden='true'>← </span>Back
            </button>
            <button {...api.value.getNextTriggerProps()} class={PARTS.turn()}>
              Next<span aria-hidden='true'> →</span>
            </button>
          </span>
        </div>
        <div class={PARTS.dots()}>
          {props.items.map((item, at) => (
            <button
              {...api.value.getItemProps({ type: 'page', value: at + 1 })}
              class={PARTS.dot()}
              title={props.named(item)}
            />
          ))}
        </div>
      </div>
    )
  }
})

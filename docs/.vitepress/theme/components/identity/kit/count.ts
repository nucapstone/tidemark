import { Card }                                                                from '@tidemark/kit/chrome'
import { Stack }                                                               from '@tidemark/kit/controls'
import { PAUSES }                                                              from '@tidemark/kit/drawing'
import { useSettled }                                                          from '@tidemark/kit/motion'
import { tv }                                                                  from 'tailwind-variants/lite'
import { type PropType, type VNode, computed, defineComponent, h, mergeProps } from 'vue'

import { familyOf }     from '../../../../lib/shared/identity/faces.ts'
import type { Readers } from '../../../../lib/shared/site/content-schemas.ts'

/**
 * The count's parts, the figure over the words saying what it counts, which
 * a pointer or the focus opens a card beside on the modules it counts.
 */
const PARTS = tv({
  slots: {
    base   : 'grid cursor-default justify-items-start rounded-6 px-8 py-2 hover:bg-tint focus-visible:focus-ring @max-460:justify-items-end',
    figure : 'text-27 leading-1 tabular-nums',
    paths  : 'grid gap-3 px-12 py-10 text-12',
    path   : 'bg-transparent p-0 text-ink'
  }
})()

/**
 * Two words a part trades between in one slot, so the part keeps its width
 * whichever it says.
 */
export const either = (now: boolean, yes: string, no: string): VNode => h(Stack, { shown: now ? 'yes' : 'no' }, () => [
  h('span', { class: 'tm-caps whitespace-nowrap', key: 'yes' }, yes),
  h('span', { class: 'tm-caps whitespace-nowrap', key: 'no' }, no)
])

/**
 * How many of the site's modules read the piece `shown`, the figure counting
 * its way to each new one, which a pointer or the focus opens the kit's card
 * beside on the list of them.
 */
export const Count = defineComponent({
  name: 'Count',

  props: {
    readers : { required: true, type: Object as PropType<Readers> },
    shown   : { required: true, type: String }
  },

  setup(props) {
    const users   = computed(() => props.readers[props.shown] ?? [])
    const counted = useSettled(() => users.value.length)
    const card    = new Card<readonly string[]>(PAUSES.station)
    const open    = (event: Event): void => { card.open(users.value, event.currentTarget as HTMLElement) }
    card.marking()
    return () => h('span', { class: PARTS.base(), onBlur: card.release, onFocus: open, onPointerenter: open, onPointerleave: card.release, tabindex: 0 }, [
      h('span', { class: PARTS.figure(), style: { fontFamily: familyOf('title') } }, String(Math.round(counted.value))),
      either(users.value.length === 1, 'module reads it', 'modules read it'),
      card.shown(paths => h('div', mergeProps(card.seated, card.kept, { class: PARTS.paths() }), [
        h('span', { class: 'tm-caps text-quiet' }, 'Read by'),
        ...paths.map(path => h('code', { class: PARTS.path(), key: path }, path))
      ]))
    ])
  }
})

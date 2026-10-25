import { withBase } from 'vitepress'
import { type VNode, computed, defineComponent, h, mergeProps, ref, withKeys } from 'vue'

import { GLOSSARY, GLOSSARY_TERM } from '../../../lib/glossary/entries.ts'
import { PAUSES }                  from '../../../lib/shared/drawing/timing.ts'
import type { Entry }              from '../../../lib/shared/site/content-schemas.ts'
import { Card }                    from '../../controls/card.ts'

/**
 * The card that names a word, states what it means, and leads to more on it.
 */
function opened(term: string, entry: Entry, card: Card<Entry>): VNode {
  return h('span', mergeProps({ class: 'tm-term-card' }, card.seated), [
    h('span', { class: 'tm-caps tm-term-word tm-card-band' }, term),
    h('span', { class: 'tm-term-says' }, entry.definition),
    entry.href
      ? h('a', { class: 'tm-caps tm-term-more tm-card-well', href: withBase(entry.href) }, 'Read the page')
      : null,
    entry.source
      ? h('a', {
        class  : 'tm-caps tm-term-more tm-term-source tm-card-well',
        href   : entry.source.url,
        rel    : 'noreferrer',
        target : '_blank'
      }, entry.source.said)
      : null
  ])
}

/**
 * A word the glossary explains, which opens its entry beside itself when a
 * reader points at it or tabs onto it.
 */
export const GlossaryTerm = defineComponent({
  name  : GLOSSARY_TERM,
  props : { term: { required: true, type: String } },

  setup(props, { slots }) {
    const card  = new Card<Entry>(PAUSES.glossary)
    const entry = computed(() => GLOSSARY[props.term])
    const word  = ref<HTMLElement>()
    const show  = (): void => { card.open(entry.value!, word.value) }

    return () => entry.value
      ? h('span', {
        'aria-describedby' : card.held.value ? card.id : undefined,
        class              : 'tm-term',
        onBlur             : card.release,
        onFocus            : show,
        onKeydown          : withKeys(card.release, ['esc']),
        onPointerenter     : show,
        onPointerleave     : card.release,
        ref                : word,
        tabindex           : 0
      }, [
        slots.default?.(),
        card.shown(held => h('span', { onPointerenter: show, onPointerleave: card.release },
          [opened(props.term, held, card)]))
      ])
      : slots.default?.()
  }
})

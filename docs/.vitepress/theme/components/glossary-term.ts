import { withBase }                                                       from 'vitepress'
import { type VNode, computed, defineComponent, h, ref, useId, withKeys } from 'vue'

import { type Entry, GLOSSARY } from '../../lib/glossary/entries.ts'
import { Card }                 from '../card.ts'

const SHUT = 260

/**
 * A word the glossary explains, which opens its entry beside itself when a
 * reader points at it or tabs onto it. The panel is measured once it is in the
 * document, since its size follows from its words.
 */
function opened(term: string, entry: Entry, id: string, card: Card<Entry>): VNode {
  return h('span', { class: 'tm-term-card', id: id, role: 'tooltip', ...card.seated }, [
    h('span', { class: 'tm-term-word' }, term),
    h('span', { class: 'tm-term-says' }, entry.definition),
    entry.href ? h('a', { class: 'tm-term-more', href: withBase(entry.href) }, 'Read the page') : null,
    entry.source
      ? h('a', {
        class  : 'tm-term-more tm-term-source',
        href   : entry.source.url,
        rel    : 'noreferrer',
        target : '_blank'
      }, entry.source.said)
      : null
  ])
}

export const GlossaryTerm = defineComponent({
  name  : 'GlossaryTerm',
  props : { term: { required: true, type: String } },

  setup(props, { slots }) {
    const entry   = computed(() => GLOSSARY[props.term])
    const panelId = useId()
    const word    = ref<HTMLElement>()
    const card    = new Card<Entry>(SHUT)
    const hide    = card.release
    const show    = (): void => { card.open(entry.value!, () => word.value) }

    return () => entry.value
      ? h('span', {
        'aria-describedby' : card.held.value ? panelId : undefined,
        class              : 'tm-term',
        onBlur             : hide,
        onFocus            : show,
        onKeydown          : withKeys(hide, ['esc']),
        onPointerenter     : show,
        onPointerleave     : hide,
        ref                : word,
        tabindex           : 0
      }, [
        slots.default?.(),
        card.shown(held => h('span', { onPointerenter: show, onPointerleave: hide },
          [opened(props.term, held, panelId, card)]))
      ])
      : slots.default?.()
  }
})

import { withBase }                                                                 from 'vitepress'
import { type Ref, Teleport, type VNode, computed, defineComponent, h, ref, useId } from 'vue'

import { type Entry, GLOSSARY } from '../../lib/glossary/entries.ts'
import { type Seat }            from '../../lib/shared/seating.ts'
import { Card }                 from '../card.ts'

const SHUT = 260

/**
 * A word the glossary explains, which opens its entry beside itself when a
 * reader points at it or tabs onto it. The panel is teleported to the body so
 * no ancestor of the word can clip it, and it is measured once it is in the
 * document, since its size follows from its words.
 */
function opened(
  term  : string,
  entry : Entry,
  id    : string,
  panel : Ref<HTMLElement | undefined>,
  seat  : Seat
): VNode {
  return h('span', {
    class : 'tm-term-card',
    id    : id,
    ref   : panel,
    role  : 'tooltip',
    style : { left: `${seat.left}px`, top: `${seat.top}px` }
  }, [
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
    const open    = ref(false)
    const card    = new Card(() => { open.value = false }, SHUT)
    const hide    = card.release
    const show    = (): void => {
      card.hold()
      open.value = true
      card.seatBeside(() => word.value)
    }

    return () => {
      if (!entry.value) return slots.default?.()

      const body = open.value
        ? h(Teleport, { to: 'body' }, [
          h('span', { onPointerenter: show, onPointerleave: hide },
            [opened(props.term, entry.value, panelId, card.panel, card.seat.value)])
        ])
        : null

      return h('span', {
        'aria-describedby' : open.value ? panelId : undefined,
        class              : 'tm-term',
        onBlur             : hide,
        onFocus            : show,
        onKeydown          : (event: KeyboardEvent) => { if (event.key === 'Escape') hide() },
        onPointerenter     : show,
        onPointerleave     : hide,
        ref                : word,
        tabindex           : 0
      }, [slots.default?.(), body])
    }
  }
})

import { withBase } from 'vitepress'
import { type Ref, Teleport, type VNode, computed, defineComponent, h, ref } from 'vue'

import { type Entry, GLOSSARY } from '../../lib/glossary/entries.ts'
import { placement, type Seat } from '../../lib/shared/seating.ts'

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

/** One card per word on a page, named so the word can point a screen reader at it. */
let minted = 0

/** How long a card stays open after the pointer leaves, which is the time to reach it. */
const SHUT = 260

/**
 * Opens a card at once and closes it a beat later, so a pointer has time to
 * cross the gap from the word onto the card and reach the link at its foot.
 *
 * Args:
 *   open    : Whether the card is showing, which the card's own render reads.
 *   measure : Where the card fits, run once the browser has drawn it.
 */
function holding(open: Ref<boolean>, measure: () => void): { hide: () => void, show: () => void } {
  let shutting: ReturnType<typeof setTimeout> | undefined
  return {
    hide: () => {
      clearTimeout(shutting)
      shutting = setTimeout(() => { open.value = false }, SHUT)
    },
    show: () => {
      clearTimeout(shutting)
      open.value = true
      requestAnimationFrame(measure)
    }
  }
}

export const GlossaryTerm = defineComponent({
  name  : 'GlossaryTerm',
  props : { term: { required: true, type: String } },

  setup(props, { slots }) {
    const entry   = computed(() => GLOSSARY[props.term])
    const panelId = `tm-term-${(minted += 1)}`
    const word    = ref<HTMLElement>()
    const panel   = ref<HTMLElement>()
    const open    = ref(false)
    const seat    = ref({ above: false, left: 0, top: 0 })

    const { hide, show } = holding(open, () => {
      if (!word.value || !panel.value) return
      seat.value = placement(word.value.getBoundingClientRect(), panel.value.getBoundingClientRect(), {
        height : window.innerHeight,
        width  : window.innerWidth
      })
    })

    return () => {
      if (!entry.value) return slots.default?.()

      const body = open.value
        ? h(Teleport, { to: 'body' }, [
          h('span', { onPointerenter: show, onPointerleave: hide },
            [opened(props.term, entry.value, panelId, panel, seat.value)])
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

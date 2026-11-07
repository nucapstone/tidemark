import { Card }     from '@tidemark/kit/chrome'
import { PAUSES }   from '@tidemark/kit/drawing'
import { tv }       from 'tailwind-variants/lite'
import { withBase } from 'vitepress'
import { type VNode, computed, defineComponent, ref, withKeys } from 'vue'

import { GLOSSARY, GLOSSARY_TERM } from '../../../lib/glossary/entries.ts'
import type { Entry }              from '../../../lib/shared/site/content-schemas.ts'

/**
 * The parts of a word the glossary explains, marked once per page where the
 * page first writes it under a dotted rule in a hue no link, heading, or body
 * text carries, so a marked word is never taken for any of them, the rule
 * running solid under the pointer and ringing the word on the keyboard's focus,
 * and of the card naming the word, stating what it means, and leading on to
 * more, each lead closing on an arrow.
 */
const PARTS = tv({
  slots: {
    card   : 'flex flex-col text-13.6/1.55',
    onward : 'after:content-onward',
    says   : 'px-14.4 pt-11.2 pb-12 text-quiet',
    source : 'after:content-away',
    word   : 'px-14.4 pt-8 pb-7.2 text-celadon-text',

    more: [
      'px-14.4 py-8 text-link no-underline',
      'hover:underline hover:underline-offset-3 focus-visible:underline focus-visible:underline-offset-3'
    ],

    term: [
      'cursor-help border-x-0 border-t-0 border-b border-dotted border-b-celadon-shown',
      'hover:border-solid hover:outline-none focus-visible:rounded-2 focus-visible:border-solid focus-visible:outline-none',
      'focus-visible:ring-2 focus-visible:ring-celadon-shown'
    ]
  }
})()

/**
 * The card's hue, the glossary's own, and its widest, which never runs past
 * the window.
 */
const CARD = {
  '--tm-card-hue' : 'var(--tm-celadon-shown)',
  'maxWidth'      : 'min(var(--tm-space-368), calc(var(--tm-window) - var(--tm-space-24)))'
}

/**
 * The card that names a word, states what it means, and leads to more on it.
 */
function opened(term: string, entry: Entry, card: Card<Entry>): VNode {
  return (
    <span {...card.seated} class={PARTS.card()} style={CARD}>
      <span class={['caps tm-card-band', PARTS.word()]}>{term}</span>
      <span class={PARTS.says()}>{entry.definition}</span>
      {entry.href
        ? (
          <a class={['caps tm-card-well', PARTS.more(), PARTS.onward()]} href={withBase(entry.href)}>
            Read the page
          </a>
        )
        : null}
      {entry.source
        ? (
          <a
            class={['caps tm-card-well', PARTS.more(), PARTS.source()]}
            href={entry.source.url}
            rel='noreferrer'
            target='_blank'
          >
            {entry.source.said}
          </a>
        )
        : null}
    </span>
  )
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
      ? (
        <span
          aria-describedby={card.held.value ? card.id : undefined}
          class={PARTS.term()}
          onBlur={card.release}
          onFocus={show}
          onKeydown={withKeys(card.release, ['esc'])}
          onPointerenter={show}
          onPointerleave={card.release}
          ref={word}
          tabindex={0}
        >
          {slots.default?.()}
          {card.shown(held => (
            <span onPointerenter={show} onPointerleave={card.release}>{opened(props.term, held, card)}</span>
          ))}
        </span>
      )
      : slots.default?.()
  }
})

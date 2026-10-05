import { Transition, type VNode, h } from 'vue'

import type { Counted, Said } from '../../../../lib/shared/front/cycle/said.ts'

/**
 * The card beside the plate, every slot the same size whatever it holds: the
 * band, the pass's number beside the way it flies and its day, the strip of
 * its places and their count, the place last reached beside its rings, the
 * pass named after it, and the cycle's tally over its ticks.
 */
const card = (said: Said): VNode => {
  const { words } = said
  return h('div', { class: 'tm-cycle-card' }, [
    h('p', { class: 'tm-caps tm-cycle-band' }, [h('span', words.band)]),
    h('div', { class: 'tm-cycle-hero' }, [
      h('div', { class: 'tm-cycle-count' }, [
        h('span', { class: 'tm-caps' }, words.label),
        h('span', { class: 'tm-cycle-numeral' }, words.number)
      ]),
      h('div', { class: 'tm-cycle-heading' }, [
        h('span', { class: 'tm-cycle-way' }, [
          h('span', { class: 'tm-cycle-arrow-slot', innerHTML: said.arrow }),
          h('span', { class: 'tm-caps' }, words.way)
        ]),
        h('span', { class: 'tm-caps' }, words.day)
      ])
    ]),
    h('div', { class: 'tm-cycle-strip', innerHTML: said.strip }),
    h('p', { class: 'tm-caps tm-cycle-line' }, [h('span', words.reachedAs), pairOf(words.reached)]),
    h('div', { class: 'tm-cycle-last' }, [
      h('div', { class: 'tm-cycle-glyph', innerHTML: said.glyph }),
      h('div', { class: 'tm-cycle-last-words' }, [
        h('span', { class: 'tm-cycle-name' }, words.last),
        h('span', { class: 'tm-caps' }, words.lastAs)
      ])
    ]),
    h('p', { class: 'tm-caps tm-cycle-line tm-cycle-rule' }, [
      h('span', words.nextAs),
      h('span', { class: 'tm-cycle-figures tm-cycle-next' }, words.next)
    ]),
    h('div', { class: 'tm-cycle-total' }, [
      h('span', { class: 'tm-caps' }, 'This cycle'),
      pairOf(words.tally)
    ]),
    h('div', { class: 'tm-cycle-ticks', innerHTML: said.ticks })
  ])
}

/**
 * A count in its slot, its value in heavier figures ahead of the words it is
 * counted against.
 */
const pairOf = ({ of, value }: Counted): VNode => h('span', { class: 'tm-cycle-pair' }, [
  h('b', { class: 'tm-cycle-figures' }, value),
  h('span', { class: 'tm-cycle-figures tm-cycle-of' }, of)
])

/**
 * The side of the widget, the title over the line told under it, which trade
 * places through a quick fade as a reader points at a place and lets it go,
 * above the card, and the sentence a screen reader hears of the moment.
 */
export const side = (said: Said): VNode => h('div', { class: 'tm-cycle-side' }, [
  h('div', { class: 'tm-cycle-readout' }, [
    h(Transition, { mode: 'out-in', name: 'tm-cycle-swap' }, () => h('div', { key: said.words.title }, [
      h('span', { class: 'tm-cycle-title' }, said.words.title),
      h('span', { class: 'tm-caps tm-cycle-told' }, said.words.told)
    ]))
  ]),
  card(said),
  h('p', { 'aria-live': 'polite', 'class': 'visually-hidden' }, said.words.heard)
])

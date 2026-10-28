import { Reach, WORDS, aroundTable, everyValue }      from '@tidemark/kit/chrome'
import { Stack }                                      from '@tidemark/kit/controls'
import { type VNode, defineComponent, h, shallowRef } from 'vue'

import { CODES, type Code } from '../../../lib/shared/data/holdings.ts'

/**
 * Every code gathered by what it says of a reading, the groups in the order of
 * their first code.
 */
const GROUPED = [...Map.groupBy(CODES, one => one.grading)]
/**
 * The heading over each group of codes, under what the codes in it say of a
 * reading.
 */
const GROUPS: Readonly<Record<string, string>> = {
  graded   : 'Graded by a test',
  missing  : 'No reading',
  ungraded : 'Not graded'
}

/**
 * One code set out as a dictionary sets an entry, its number and the word the
 * page names it by as the headword with its mark hanging in the margin beside
 * it, over the manual's own name for it and the manual's definition, each line
 * on one left edge.
 */
const entry = (one: Code): VNode => h('div', { class: 'tm-flags-entry', key: one.code, style: tinted(one) }, [
  mark(one),
  h('p', { class: 'tm-flags-term' }, `${one.code} ${one.meaning}`),
  h('p', { class: 'tm-caps tm-flags-name' }, `In the manual: ${one.manual}`),
  h('p', { class: 'tm-flags-says' }, one.says)
])

/**
 * The color a code takes, which the widget's sheet declares once for each
 * code.
 */
const hue = (one: Code): string => `var(--tm-flag-${one.code})`

/**
 * A code's mark, a disc in its state color where a test graded the reading, a
 * ring where none did, and a hatched ring where there is no reading, so no
 * code is told apart by its color alone.
 */
const mark = (one: Code): VNode => h('span', {
  'aria-hidden'  : 'true',
  'class'        : 'tm-flags-mark',
  'data-grading' : one.grading
})

/**
 * Every code on one scale, each group under its heading, the band beneath the
 * graded codes running through each one's color.
 */
const scale = (reach: Reach<Code>): VNode => h('div', {
  'aria-label' : 'The codes a QARTOD column holds',
  'class'      : 'tm-flags-scale',
  'role'       : 'group',
  'style'      : { '--tm-flags-codes': CODES.length }
}, GROUPED.map(([grading, codes]) => h('div', {
  'class'        : 'tm-flags-group',
  'data-grading' : grading,
  'style'        : {
    '--tm-flags-band' : `linear-gradient(90deg, ${codes.map(hue).join(', ')})`,
    '--tm-flags-span' : codes.length
  }
}, [
  h('p', { class: 'tm-caps tm-flags-label' }, GROUPS[grading]),
  h('div', { class: 'tm-flags-stops' }, codes.map(one => stop(one, reach)))
])))

/**
 * The stop for one code, its number over its mark and its word, which a space
 * parts in the words the stop reads as, though the grid lays out no space.
 * Pointing at it or focusing it shows the code in the card, and pressing it
 * keeps it there.
 */
const stop = (one: Code, reach: Reach<Code>): VNode => h('button', {
  ...reach.marks(one),
  'aria-label' : `${one.code}, ${one.meaning}`,
  'class'      : ['tm-flags-stop', { 'tm-flags-shown': reach.shown.value === one }],
  'style'      : tinted(one)
}, [
  h('span', { class: 'tm-flags-numeral' }, String(one.code)),
  ' ',
  h('span', { class: 'tm-flags-word' }, [mark(one), h('span', { class: 'tm-caps' }, one.meaning)])
])

/**
 * The state color `one` sets on its stop, on its entry's mark, and on the
 * card's top rule.
 */
const tinted = (one: Code): Record<string, string> => ({ '--tm-flag': hue(one) })

/**
 * The codes a QARTOD column holds as one scale above a card that sets out the
 * code a reader reaches. The codes a test grades a reading with run from Pass
 * to Fail on one band through their state colors, and the code a test sets
 * where it graded nothing and the placeholder a missing reading holds each
 * stand apart beside them, every code's stop carrying its number, its mark,
 * and its word. Pointing at a code shows its entry in the card, under a top
 * rule drawn as the code's mark is drawn, and pressing it keeps it there, the
 * card holding one height whichever code shows. The section's own words stand
 * beneath the card, and the table of the codes the widget stands over stays
 * folded shut beneath it.
 */
export const FlagScale = defineComponent({
  name  : 'FlagScale',
  slots : WORDS,

  setup(_, { slots }) {
    const reach = new Reach(shallowRef(CODES[0]!))
    return () => {
      const { after, before, table } = aroundTable(slots.default)
      const shown                    = reach.shown.value
      return h('div', { class: 'tm-flags' }, [
        h('figure', { class: 'tm-flags-figure' }, [
          scale(reach),
          h(Stack, {
            'aria-live'    : 'polite',
            'class'        : 'tm-flags-card',
            'data-grading' : shown.grading,
            'shown'        : shown.code,
            'style'        : tinted(shown)
          }, () => CODES.map(entry)),
          h('figcaption', { class: 'tm-flags-foot' }, [
            h('div', before),
            h('div', { class: 'tm-flags-cited' }, after)
          ])
        ]),
        everyValue(table)
      ])
    }
  }
})

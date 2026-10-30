import { Reach, WORDS, aroundTable, everyValue }   from '@tidemark/kit/chrome'
import { Stack }                                   from '@tidemark/kit/controls'
import { tv }                                      from 'tailwind-variants/lite'
import { type VNode, defineComponent, shallowRef } from 'vue'

import { CODES, type Code } from '../../../lib/shared/data/holdings.ts'

/**
 * What a code says of a reading, that a test graded it, graded nothing, or
 * found no reading at all.
 */
type Grading = 'graded' | 'missing' | 'ungraded'

/**
 * The color each code takes, the success state for Pass, the warning state for
 * Suspect, the critical state for Fail, and the quiet ink where no test graded
 * the reading or there is no reading, under the code.
 */
const HUES: Readonly<Record<number, string>> = {
  1 : 'var(--tm-celadon)',
  2 : 'var(--tm-quiet)',
  3 : 'var(--tm-eureka)',
  4 : 'var(--tm-apricot)',
  9 : 'var(--tm-quiet)'
}
/**
 * The parts of the flag scale, its groups abreast, each as wide as the codes
 * it holds, above the card setting out the code a reader reaches. The band
 * under the codes a test grades a reading with runs through their state
 * colors, so the scale from Pass to Fail reads before a word does. A code's
 * mark is a disc, a ring where no test graded the reading, and a striped ring
 * where there is no reading, so no code is told apart by its color alone. The
 * card holds every code in one stack, under a rule across its top drawn as the
 * shown code's mark is drawn, and sets out a code as a dictionary sets an
 * entry, its mark hanging in a gutter of its own beside the headword. On a
 * phone the code no test graded and the placeholder a missing reading holds
 * share a row beneath the graded ones, and the entry takes less padding.
 */
const PARTS = tv({
  slots: {
    base    : 'mt-24 mb-8',
    cited   : '*:m-0 *:text-13/1.5 *:text-quiet',
    figure  : 'mx-0 mt-0 mb-14 grid gap-14',
    foot    : 'grid gap-4',
    label   : 'tm-caps m-0 text-quiet',
    name    : 'tm-caps mx-0 mt-2 mb-0 text-quiet',
    numeral : 'font-title text-30/1 font-400 text-ink lining-nums tabular-nums max-40:text-24',
    said    : '*:m-0 *:text-14/1.5 *:text-quiet',
    says    : 'mx-0 mt-8 mb-0 border-t border-rule pt-12 text-17/1.55 text-pretty text-ink',
    scale   : 'grid grid-cols-counted gap-12 max-40:grid-cols-2',
    term    : 'm-0 font-title text-25/1 font-400 text-ink lining-nums trim-cap',
    word    : 'flex min-w-0 items-center gap-7 *:last:truncate',

    card: [
      'relative overflow-hidden rounded-12 bg-raised shadow-groove',
      'before:absolute before:inset-x-0 before:top-0 before:z-1 before:box-border before:h-8'
    ],

    entry: [
      'grid grid-cols-mark gap-x-12 gap-y-6 px-22 pt-24 pb-18 *:not-first:col-start-2',
      'max-40:gap-x-10 max-40:px-16 max-40:pt-20 max-40:pb-16'
    ],

    group: 'col-spanned grid min-w-0 content-start gap-8',

    mark: 'inline-block size-12 flex-none rounded-pill',

    stop: [
      'grid min-w-0 cursor-pointer justify-items-start gap-6 rounded-9 border-0 px-12 pt-10 pb-14 text-left',
      'duration-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link motion-safe:transition',
      'max-40:px-8 max-40:pt-8 max-40:pb-12'
    ],

    stops: 'grid auto-cols-fr grid-flow-col gap-4 rounded-12 bg-raised p-4 shadow-groove'
  },

  variants: {
    grading: {
      graded: {
        card  : 'before:bg-hue',
        group : 'max-40:col-span-full',
        mark  : 'bg-hue',
        stops : 'relative after:absolute after:inset-x-14 after:bottom-4 after:h-4 after:rounded-2 after:bg-band'
      },
      missing: {
        card  : 'before:border-y-2 before:border-hue before:stripes-1.5/5',
        group : 'max-40:col-span-1',
        mark  : 'inset-ring-1.5 inset-ring-hue stripes-1.25/3.5'
      },
      ungraded: {
        card  : 'before:border-y-2 before:border-hue',
        group : 'max-40:col-span-1',
        mark  : 'inset-ring-1.75 inset-ring-hue'
      }
    },
    hung  : { true: { mark: 'row-start-1 size-16 self-center' } },
    shown : {
      false : { stop: 'bg-transparent text-quiet hover:ground-hue/16 hover:text-ink' },
      true  : { stop: 'bg-raised text-ink shadow-picked' }
    }
  }
})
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
const entry = (one: Code): VNode => (
  <div class={PARTS().entry()} key={one.code} style={tinted(one)}>
    {mark(one, true)}
    <p class={PARTS().term()}>{`${one.code} ${one.meaning}`}</p>
    <p class={PARTS().name()}>{`In the manual: ${one.manual}`}</p>
    <p class={PARTS().says()}>{one.says}</p>
  </div>
)

/**
 * The color a code takes.
 */
const hue = (one: Code): string => HUES[one.code]!

/**
 * A code's mark, a disc in its state color where a test graded the reading, a
 * ring where none did, and a hatched ring where there is no reading, so no
 * code is told apart by its color alone.
 */
const mark = (one: Code, hung = false): VNode => (
  <span aria-hidden='true' class={PARTS({ grading: one.grading as Grading, hung }).mark()} data-grading={one.grading} />
)

/**
 * Every code on one scale, each group under its heading, the band beneath the
 * graded codes running through each one's color.
 */
const scale = (reach: Reach<Code>): VNode => (
  <div aria-label='The codes a QARTOD column holds' class={PARTS().scale()} role='group' style={{ '--tm-count': CODES.length }}>
    {GROUPED.map(([grading, codes]) => (
      <div
        class={PARTS({ grading: grading as Grading }).group()}
        data-grading={grading}
        style={{ '--tm-band': `linear-gradient(90deg, ${codes.map(hue).join(', ')})`, '--tm-span': `span ${codes.length}` }}
      >
        <p class={PARTS().label()}>{GROUPS[grading]}</p>
        <div class={PARTS({ grading: grading as Grading }).stops()}>{codes.map(one => stop(one, reach))}</div>
      </div>
    ))}
  </div>
)

/**
 * The stop for one code, its number over its mark and its word, which a space
 * parts in the words the stop reads as, though the grid lays out no space.
 * Pointing at it or focusing it shows the code in the card, and pressing it
 * keeps it there.
 */
const stop = (one: Code, reach: Reach<Code>): VNode => (
  <button
    {...reach.marks(one)}
    aria-label={`${one.code}, ${one.meaning}`}
    class={PARTS({ shown: reach.shown.value === one }).stop()}
    style={tinted(one)}
  >
    <span class={PARTS().numeral()}>{String(one.code)}</span>
    {' '}
    <span class={PARTS().word()}>{mark(one)}<span class='tm-caps'>{one.meaning}</span></span>
  </button>
)

/**
 * The state color `one` sets on its stop, on its entry's mark, and on the
 * card's top rule.
 */
const tinted = (one: Code): Record<string, string> => ({ '--tm-hue': hue(one) })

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
      return (
        <div class={PARTS().base()}>
          <figure class={PARTS().figure()}>
            {scale(reach)}
            <Stack
              aria-live='polite'
              class={PARTS({ grading: shown.grading as Grading }).card()}
              data-grading={shown.grading}
              shown={shown.code}
              style={tinted(shown)}
            >
              {{ default: () => CODES.map(entry) }}
            </Stack>
            <figcaption class={PARTS().foot()}>
              <div class={PARTS().said()}>{before}</div>
              <div class={PARTS().cited()}>{after}</div>
            </figcaption>
          </figure>
          {everyValue(table)}
        </div>
      )
    }
  }
})

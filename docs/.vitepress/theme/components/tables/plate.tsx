import { Lighting }                                 from '@tidemark/kit/chrome'
import { Stack }                                    from '@tidemark/kit/controls'
import { tv }                                       from 'tailwind-variants/lite'
import { type VNodeArrayChildren, defineComponent } from 'vue'

import { TABLES, type Table, holdersOf } from '../../../lib/shared/data/holdings.ts'
import { joined, listed }                from '../../../lib/shared/common/listed.ts'
import { JOINED, ROWS }                  from '../../../lib/shared/tables/drawings.ts'

/**
 * The parts of a table's plate, on one raised card: the drawing of one of its
 * rows, its words, and its count of columns set large past a rule at the
 * right. The words hold what one row is over the chip of each shared key the
 * table holds, a chip lighting where a reader reaches it, and the sentence
 * naming what that key joins the table to. A narrow column sets the count
 * beneath the drawing and the words, past a rule above it, and draws every
 * part smaller.
 */
const PARTS = tv({
  slots: {
    base    : 'tr @container mx-0 mt-16 mb-20',
    caps    : 'tm-caps m-0 text-quiet',
    code    : 'bg-transparent p-0 text-12',
    drawing : 'wide-children *:rounded-10 *:border *:border-rule *:bg-page',
    joins   : 'mt-4 text-14/1.4 text-pretty text-quiet',
    keys    : 'm-0 flex flex-wrap gap-6 empty:hidden',
    mark    : '*:size-16',
    said    : 'm-0',
    says    : 'm-0 font-title text-20/1.75 text-pretty lining-nums @max-640:text-16',
    words   : 'grid min-w-0 justify-items-start gap-4',

    card: [
      'grid grid-cols-plate items-center gap-20 rounded-12 border border-rule bg-raised py-12 pr-24 pl-12',
      '@max-640:grid-cols-plated @max-640:gap-x-14 @max-640:gap-y-10 @max-640:py-10 @max-640:pr-12 @max-640:pl-10'
    ],

    chip: [
      'inline-flex cursor-default items-center gap-6 rounded-12 border py-2 pr-8 pl-4',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link motion-safe:transition-colors'
    ],

    count: [
      'grid content-center justify-items-center gap-2 self-stretch border-l border-rule pl-20',
      '@max-640:col-span-full @max-640:grid-flow-col @max-640:items-baseline @max-640:justify-start @max-640:gap-6',
      '@max-640:border-t @max-640:border-l-0 @max-640:pt-8 @max-640:pl-0'
    ],

    figure: 'font-title text-32/1 font-400 lining-nums tabular-nums @max-640:text-20'
  },

  variants: {
    lit: { false: { chip: 'border-rule bg-page' }, true: { chip: 'border-link bg-tint' } }
  }
})

/**
 * The sentence a plate says of its shared keys at rest, each beside how many
 * other tables it joins this one to, or that it joins none.
 */
function resting(table: Table): VNodeArrayChildren {
  if (table.keys.length === 0) return ['Joins no other table on a shared key.']
  return ['Shares ', ...joined(table.keys.map(key => [<code>{key}</code>, ` with ${holdersOf(key).length - 1}`])), ' other tables.']
}

/**
 * The sentence a plate says of one shared key once a reader reaches its chip,
 * naming every other table that key joins this one to.
 */
const joining = (table: Table, key: string): VNodeArrayChildren => [
  <code>{key}</code>,
  ` also keys ${listed(holdersOf(key).filter(other => other !== table).map(other => other.title))}.`
]

/**
 * The plate opening the section that sets out one table, named by the anchor
 * of that section in `of`: the drawing of one of its rows beside what one row
 * is, the chip of each shared key it holds, and how many columns it holds in a
 * large figure. Reaching a key's chip names every other table that key joins
 * the table to, in a slot holding its tallest sentence, so the plate never
 * shifts.
 */
export const TablePlate = defineComponent({
  name  : 'TablePlate',
  props : { of: { required: true, type: String } },

  setup(props) {
    const table    = TABLES.find(one => one.anchor === props.of)!
    const lighting = new Lighting(table.keys)
    return () => {
      const parts = PARTS()
      return (
        <figure {...lighting.keyed} class={parts.base()}>
          <div class={parts.card()}>
            <span aria-hidden='true' class={parts.drawing()} innerHTML={ROWS[table.schema]} />
            <div class={parts.words()}>
              <p class={parts.caps()}>One row per</p>
              <p class={parts.says()}>{table.row}</p>
              <p class={parts.keys()}>
                {table.keys.map(key => (
                  <span class={PARTS({ lit: lighting.lit.value === key }).chip()} data-entry={key} tabindex={0}>
                    <span aria-hidden='true' class={parts.mark()} innerHTML={JOINED[key]} />
                    <code class={parts.code()}>{key}</code>
                  </span>
                ))}
              </p>
              <Stack aria-live='polite' class={parts.joins()} shown={lighting.lit.value ?? ''}>
                {{
                  default: () => [
                    <p class={parts.said()} key=''>{resting(table)}</p>,
                    ...table.keys.map(key => <p class={parts.said()} key={key}>{joining(table, key)}</p>)
                  ]
                }}
              </Stack>
            </div>
            <p class={parts.count()}>
              <b class={parts.figure()}>{String(table.columns)}</b>
              <span class={parts.caps()}>columns</span>
            </p>
          </div>
        </figure>
      )
    }
  }
})

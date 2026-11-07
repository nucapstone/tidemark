import { WORDS, aroundTable, everyValue } from '@tidemark/kit/chrome'
import { Stack } from '@tidemark/kit/controls'
import { type VNode, defineComponent, ref } from 'vue'

import { FOCUSES } from '../../../../lib/shared/drawing/paint.ts'
import { LOOK, useColumn } from '../../../shared/drawn.tsx'
import { PLATE, SKETCHED } from '../common/plate.tsx'
import { chartOf, faderOf } from './faders.tsx'
import { Mixer } from './mixer.ts'
import { type Row, useTable } from './table.ts'
import { Equation, MOVES } from './terms.tsx'

const SAID = 'm-0 font-text text-16/1.6 text-pretty text-ink [&_a]:text-link'

/**
 * One line of the card beneath, the table's column head in the first of the
 * three columns the faders' tabs stand in and its words in the two beside.
 */
const line = (label: string, said: VNode): VNode => (
  <div class='grid gap-6 @min-520:grid-cols-3 @min-520:items-baseline @min-520:gap-x-20'>
    <span class='caps text-quiet'>{label}</span>
    <div class='@min-520:col-span-2'>{said}</div>
  </div>
)

/**
 * What the section's table says of one source, under the table's own column
 * heads, the lit equation leading the words.
 */
const card = (row: Row, columns: { handles: string, shows: string, studies: string }): VNode => (
  <div class='grid gap-18' key={row.focus}>
    {line('', <div class='text-18 [&>p]:justify-start'><Equation lit={MOVES[row.focus]} /></div>)}
    {line(columns.shows, <p class={SAID} innerHTML={row.shows} />)}
    {line(columns.handles, <p class={SAID} innerHTML={row.handles} />)}
    {line(columns.studies, <p class='m-0 flex flex-wrap items-center gap-x-10 gap-y-6 font-text text-14/1.5' innerHTML={row.studies} />)}
  </div>
)

/**
 * The four error sources as faders on one line, the difference h_S − h_g between
 * the satellite and the gauge, flat where they agree. Each fader's tab names
 * its source, its knob is the quantity the source enters, and its
 * track is drawn in the shape it adds, each raised source's share drawn
 * beneath the line in its hue. The card beneath sets the section's table for
 * the source held, layered so the card stays as tall as its longest. The widget
 * stands where the table stands, between the section's words before it and
 * after it, with the table folded shut beneath it.
 */
export const FourSources = defineComponent({
  name  : 'FourSources',
  slots : WORDS,

  setup(_, { slots }) {
    const { across, box } = useColumn()
    const section = ref<HTMLElement>()
    const read    = useTable(section)
    const mixer   = new Mixer()

    return (): VNode => {
      const { after, before, table } = aroundTable(slots.default)
      return (
        <div ref={section}>
          {before}
          <figure class={PLATE.base()} ref={box}>
            <div class={PLATE.frame()}>
              {chartOf(mixer, across.value)}
              <div class='grid gap-16 border-t border-t-rule px-20 pt-16 pb-20'>
                {FOCUSES.map((focus, at) => faderOf(mixer, focus, read.value.rows[at]?.name ?? '', across.value))}
              </div>
              <div class='border-t border-t-rule px-20 pt-20 pb-24'>
                <Stack aria-live='polite' shown={mixer.held.value}>
                  {{ default: () => read.value.rows.map(row => card(row, read.value.columns)) }}
                </Stack>
              </div>
            </div>
            <p class={LOOK.sketch()}>{SKETCHED}</p>
          </figure>
          {everyValue(table)}
          {after}
        </div>
      )
    }
  }
})

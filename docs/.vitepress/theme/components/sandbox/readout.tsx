import { inline }                      from '@tidemark/kit/chrome'
import { tv }                          from 'tailwind-variants/lite'
import { type DefaultTheme, withBase } from 'vitepress'
import type { VNode }                  from 'vue'

import { figures }                                    from '../../../lib/shared/common/listed.ts'
import * as cabinet                                   from '../../../lib/shared/sandbox/cabinet.ts'
import { blobOf, markOf, worded }                     from '../../../lib/shared/sandbox/fields.ts'
import { type Replayed, findingsOf }                  from '../../../lib/shared/sandbox/replay.ts'
import { type Provenance, type Stamped, readingData } from '../../../lib/shared/sandbox/schemas.ts'
import { chip, mark, sourced }                        from './pieces.tsx'

/**
 * The glass's words: its rows sharing the cabinet's grid, so every word and
 * chip stands in one first column and every value in the column beside it, each
 * word over its value in a narrow column, the visual's name in the display face,
 * a finding's sentence beside its chip, its lines held to one edge, or beneath
 * the chip where the row leaves it too little room. The place's count and the
 * link to its page share the first line of a narrow column, and where it stands
 * takes the next line whole, so the link leaves the narrow last column to the
 * drawers' pulls.
 */
const PARTS = tv({
  slots: {
    at     : 'text-ink tabular-nums',
    commit : [
      'font-numerals text-13 font-500 text-link no-underline underline-offset-3',
      'hover:underline focus-visible:underline'
    ],
    name : 'col-start-2 -col-end-1 m-0 border-0 p-0 text-24 leading-1.25 max-40:col-span-full',
    page : [
      'text-link no-underline underline-offset-3 hover:underline focus-visible:underline',
      'max-40:col-start-2 max-40:-col-end-1 max-40:row-start-1 max-40:justify-self-end'
    ],
    place  : 'col-span-full m-0 grid grid-cols-subgrid items-baseline caps leading-1.4 text-quiet max-40:gap-y-2',
    row    : 'col-span-full m-0 grid grid-cols-subgrid items-baseline leading-1.55 max-40:gap-y-2',
    says   : 'grow basis-240 text-15 text-ink',
    values : 'col-start-2 -col-end-1 flex flex-wrap items-baseline gap-x-10 gap-y-6 max-40:col-span-full',
    where  : 'max-40:col-span-full max-40:row-start-2',
    word   : 'caps text-quiet max-40:col-span-full'
  }
})()

/**
 * What the glass reads to name a visual: where the build stands, the visuals
 * the cabinet holds, each page's title, and what the last replay found.
 */
export interface Reading {
  built    : Provenance
  replayed : Replayed | null
  titles   : ReadonlyMap<string, string>
  visuals  : readonly Stamped[]
}

/**
 * One fact the glass names, as a row of the cabinet's grid with its word in
 * the first column and its values beside it.
 */
const row = (word: string, ...values: VNode[]): VNode => (
  <p class={PARTS.row()} data-row=''>
    <span class={PARTS.word()} data-word=''>{word}</span>
    <span class={PARTS.values()}>{values}</span>
  </p>
)

/**
 * The commit the build read, then every data file the visual reads, each a
 * chip carrying its source's mark, then each release whose tars feed those
 * files, each a chip of its own under the word naming whether it is published.
 */
const facts = (visual: Stamped, built: Provenance): VNode[] => worded(built, visual).map(([word, held]) => {
  if (word === 'Commit') {
    return row(word, ...held.map(each => <a class={PARTS.commit()} href={each.href} title={each.title}>{each.label}</a>))
  }
  if (word === 'Data') {
    return row(word, ...visual.data.map(datum => chip(datum, 'file', blobOf(built, datum), sourced(markOf(datum)))))
  }
  return row(word, ...held.map(each => chip(each.label, 'release', each.href)))
})

/**
 * What the glass names of a visual: its place among the cabinet's visuals and
 * where it stands, beside a link to it on its page, its name, its facts in the
 * order its stamp opens on them, and what the last replay found, each finding
 * a chip after its mark beside the sentence saying it.
 *
 * Args:
 *   visual  : The visual on the glass.
 *   reading : What the glass reads.
 */
export const readout = (visual: Stamped, { built, replayed, titles, visuals }: Reading): VNode[] => [
  <p class={PARTS.place()}>
    <span class={PARTS.at()} data-at=''>{`${figures(visuals.indexOf(visual) + 1)} of ${visuals.length}`}</span>
    <span class={PARTS.where()}>{cabinet.placeOf(visual, titles)}</span>
    <a class={PARTS.page()} href={withBase(cabinet.routeOf(visual))}>On its page</a>
  </p>,
  <h2 class={PARTS.name()}>{cabinet.nameOf(visual, titles)}</h2>,
  ...facts(visual, built),
  ...findingsOf(visual, replayed).map(([word, found]) =>
    row(word, chip(found.word, 'result', undefined, mark(found)), <span class={PARTS.says()}>{inline(found.says)}</span>))
]

/**
 * What the glass reads, from the theme's configuration.
 *
 * Args:
 *   theme : The theme's configuration.
 *   ready : What the last replay found, once it is read.
 */
export function readingOf(theme: DefaultTheme.Config & { provenance: Provenance }, ready: Replayed | null): Reading {
  return {
    built    : theme.provenance,
    replayed : ready,
    titles   : cabinet.titlesOf(theme.sidebar as DefaultTheme.SidebarMulti),
    visuals  : readingData(theme.provenance.visuals)
  }
}

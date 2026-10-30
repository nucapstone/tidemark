import { type DefaultTheme, withBase } from 'vitepress'
import { type VNode, h }               from 'vue'

import { figures }                                   from '../../../lib/shared/common/listed.ts'
import * as cabinet                                  from '../../../lib/shared/sandbox/cabinet.ts'
import { blobOf, fieldsOf, markOf }                  from '../../../lib/shared/sandbox/fields.ts'
import { type Replayed, findingsOf }                 from '../../../lib/shared/sandbox/replay.ts'
import { type Provenance, type Visual, readingData } from '../../../lib/shared/sandbox/schemas.ts'
import { inline }                                    from '../../controls/inline.ts'
import { chip, mark, sourced }                       from './pieces.ts'

/**
 * What the glass reads to name a visual: where the build stands, the visuals
 * the cabinet holds, each page's title, and what the last replay found.
 */
export interface Reading {
  built    : Provenance
  replayed : Replayed | null
  titles   : ReadonlyMap<string, string>
  visuals  : readonly Visual[]
}

/**
 * One fact the glass names, as a row of the cabinet's grid with its word in
 * the first column and its values beside it.
 */
const row = (word: string, ...values: VNode[]): VNode => h('p', { class: 'tm-cabinet-row' }, [
  h('span', { class: 'tm-caps tm-cabinet-word' }, word),
  h('span', { class: 'tm-cabinet-values' }, values)
])

/**
 * The commit the build read, then every data file the visual reads, each a
 * chip carrying its source's mark, then the release whose tars feed that
 * file, each where the visual has one.
 */
const facts = (visual: Visual, built: Provenance): VNode[] => fieldsOf(built, visual).map(each => {
  if (each.word === 'Commit') {
    return row(each.word, h('a', { class: 'tm-cabinet-commit', href: each.href, title: each.title }, each.label))
  }
  if (each.word === 'Release') return row(each.word, chip(each.label, 'release', each.href))
  return row(each.word, ...visual.data.map(datum => chip(datum, 'file', blobOf(built, datum), sourced(markOf(datum)))))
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
export const readout = (visual: Visual, { built, replayed, titles, visuals }: Reading): VNode[] => [
  h('p', { class: 'tm-caps tm-cabinet-place' }, [
    h('span', { class: 'tm-cabinet-at' }, `${figures(visuals.indexOf(visual) + 1)} of ${visuals.length}`),
    h('span', { class: 'tm-cabinet-where' }, cabinet.placeOf(visual, titles)),
    h('a', { class: 'tm-cabinet-page', href: withBase(cabinet.routeOf(visual)) }, 'On its page')
  ]),
  h('h2', { class: 'tm-cabinet-name' }, cabinet.nameOf(visual, titles)),
  ...facts(visual, built),
  ...findingsOf(visual, replayed).map(([word, found]) =>
    row(word, chip(found.word, 'result', undefined, mark(found)), h('span', { class: 'tm-cabinet-says' }, inline(found.says))))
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

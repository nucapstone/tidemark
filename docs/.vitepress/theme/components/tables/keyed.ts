import { type VNode, defineComponent, h } from 'vue'

import { coded }                                          from '../../../lib/shared/coded.ts'
import { HOLDINGS, JOINS, TOLD, type Holding, type Kept } from '../../../lib/shared/holdings.ts'
import { swatch }                                         from '../../../lib/shared/palette.ts'
import { JOINED, ROWS }                                   from '../../../lib/shared/tables/drawings.ts'
import { joins }                                          from '../../../lib/shared/tables/tables.ts'
import { keyTiles }                                       from '../../controls/key.ts'
import { Lighting }                                       from '../../lighting.ts'

/**
 * The column the key lights, where a reader reaches one.
 */
type Lit = string | undefined

/**
 * A title over how many `things` it holds, as a kind of data counts its tables
 * and a table its columns.
 */
const counted = (title: string | (VNode | string)[], count: number, things: string): VNode[] => [
  h('span', { class: 'tm-keyed-title' }, title),
  h('span', { class: 'tm-keyed-count' }, `${count} ${things}`)
]

/**
 * The index's head, naming its two columns and heading each join with its
 * mark, which lights the join as its tile does.
 */
const heads = (lit: Lit): VNode[] => [
  h('span', { class: 'tm-caps tm-keyed-head' }, 'Table'),
  h('span', { class: 'tm-caps tm-keyed-head tm-keyed-head-row' }, 'One row is'),
  ...JOINS.map(join => h('span', {
    'aria-hidden' : 'true',
    'class'       : ['tm-keyed-head-mark', { 'tm-keyed-cell-lit': lit === join }],
    'data-entry'  : join
  }, mark(join)))
]

/**
 * Every table one kind of data keeps, a kind keeping several gathered under
 * its own heading and counted.
 */
function kept(holding: Holding, lit: Lit): VNode[] {
  const listed = holding.tables.map(table => row(table, lit))
  return listed.length > 1
    ? [
      h('p', { class: 'tm-keyed-group' }, counted(holding.heading, listed.length, 'tables')),
      ...listed
    ]
    : listed
}

/**
 * The mark a join column wears, ringed as the index sets it.
 */
const mark = (join: string): VNode => h('span', { class: 'tm-keyed-mark', innerHTML: JOINED[join] })

/**
 * One table as a row of the index, a link to its section, with a drawing of
 * what one of its rows stands for, its name and how many columns it carries,
 * what one row is, and the mark of each join it carries, dimmed where it
 * carries none of the lit column.
 */
const row = (table: Kept, lit: Lit): VNode => h('a', {
  class : ['tm-keyed-row', { 'tm-keyed-dim': lit !== undefined && !joins(table, lit) }],
  href  : `#${table.anchor}`
}, [
  h('span', { class: 'tm-keyed-thumb', innerHTML: ROWS[table.schema] }),
  h('span', { class: 'tm-keyed-name' }, counted(titled(table.heading), table.columns.length, 'columns')),
  h('span', { class: 'tm-keyed-row-is' }, table.row),
  ...JOINS.map(join => h('span', { class: ['tm-keyed-cell', { 'tm-keyed-cell-lit': lit === join }] }, joins(table, join)
    ? [h('span', { 'aria-label': `joins on ${join}`, 'role': 'img' }, mark(join))]
    : [h('span', { 'aria-hidden': 'true', 'class': 'tm-keyed-none' })]))
])

/**
 * A table's heading as its section reads, where a file's name, set as code,
 * breaks only after a period or an underscore, so a name too long for its
 * cell wraps between its own words.
 */
const titled = (heading: string): (VNode | string)[] => coded(heading).map(piece => piece.code
  ? h('code', {}, piece.text.split(/(?<=[._])/u).flatMap((part, index) => index > 0 ? [h('wbr'), part] : [part]))
  : piece.text)

/**
 * The data tables page's key and its index of every table the project keeps.
 * The key is the front page's own, a tile for each column the tables join on
 * with its mark drawn large in the tile's well over its name and what it
 * holds, the tiles set abreast. Beneath it, each table stands as a row of the index
 * named as its section is headed, beside what one of its rows is and the mark
 * of each join it carries, every table of a kind of data that keeps several
 * gathered under that kind's heading. Reaching a column, from its tile or from
 * the index's own head, lights it down the index and dims every table not
 * carrying it, and pressing a row goes to that table's section.
 */
export const DataKey = defineComponent({
  name: 'DataKey',

  setup() {
    const lighting = new Lighting(JOINS)
    return () => h('figure', { ...lighting.keyed, class: ['tr', 'tm-keyed'], style: { '--tm-keyed-joins': JOINS.length } }, [
      keyTiles(JOINS.map(join => ({
        drawn : JOINED[join]!,
        entry : join,
        hue   : swatch('link'),
        name  : h('code', { class: 'tm-keyed-join' }, join),
        told  : TOLD.get(join)!
      })), lighting.lit.value),
      h('div', { class: 'tm-keyed-index' }, [...heads(lighting.lit.value), ...HOLDINGS.flatMap(holding => kept(holding, lighting.lit.value))]),
      h('figcaption', {}, 'Point at a column to light the tables holding it, or press a row to go to it.')
    ])
  }
})

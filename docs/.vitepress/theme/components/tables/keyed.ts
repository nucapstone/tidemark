import { withBase }            from 'vitepress'
import { type VNode, type VNodeArrayChildren, defineComponent, h } from 'vue'

import { HOLDINGS, JOINS, TOLD, type Table, holdersOf, routeOf, tablesOn } from '../../../lib/shared/data/holdings.ts'
import { listed }              from '../../../lib/shared/common/listed.ts'
import { swatch }              from '../../../lib/shared/identity/palette.ts'
import { JOINED, ROWS }        from '../../../lib/shared/tables/drawings.ts'
import { keyTiles }            from '../../controls/key.ts'
import { Lighting }            from '../../controls/lighting.ts'
import { Stack }               from '../../controls/stack.ts'
import { WORDS, everyValue }   from '../../controls/values.ts'

/**
 * A file's name with a place to break the line after each slash, underscore,
 * and dot in it, so a long name wraps between its parts.
 */
export const breaking = (name: string): VNodeArrayChildren =>
  name.split(/(?<=[/_.])/u).flatMap((part, index) => index === 0 ? [part] : [h('wbr'), part])

/**
 * A table's name as its section's heading writes it, in code where the
 * heading names the table's file.
 */
const titled = (table: Table): VNode =>
  table.code ? h('code', { class: 'tm-plate-file' }, breaking(table.title)) : h('span', table.title)

/**
 * The tables each page sets out, under the title of the page, in the order of
 * the kinds of data, leaving out a page that sets out none.
 */
const GROUPS = HOLDINGS.map(holding => ({ tables: tablesOn(holding.page), title: holding.title }))
  .filter(group => group.tables.length > 0)

/**
 * One table's row of the index, going to its section: the drawing of one of
 * its rows, its name as its heading writes it beside its column count, what
 * one row is, and the mark of each shared key it holds in that key's column,
 * lit where the key a reader reached is one it holds and dimmed where not.
 */
const indexed = (table: Table, lit?: string): VNode => h('a', {
  class : ['tm-keyed-row', { 'tm-keyed-dim': lit && !table.keys.includes(lit) }],
  href  : withBase(routeOf(table))
}, [
  h('span', { 'aria-hidden': 'true', 'class': 'tm-keyed-thumb', 'innerHTML': ROWS[table.schema] }),
  h('span', { class: 'tm-keyed-name' }, [titled(table), h('span', { class: 'tm-caps tm-keyed-count' }, `${table.columns} columns`)]),
  h('span', { class: 'tm-keyed-says' }, `One row per ${table.row}`),
  ...JOINS.map(key => h('span', { class: ['tm-keyed-cell', { 'tm-keyed-cell-lit': lit === key }] }, table.keys.includes(key)
    ? [h('span', { 'aria-label': `holds ${key}`, 'innerHTML': JOINED[key], 'role': 'img' })]
    : []))
])

/**
 * The index of every table the Data pages and the pass schedule set out,
 * headed by a column for what a table is, one for what one row is, and one
 * for each shared key under its mark, its rows grouped under the title of the
 * page setting each out, each lit as `lit` reaches the key it holds.
 */
const index = (lit?: string): VNode => h('nav', { 'aria-label': 'Every table the Data pages and the pass schedule set out', 'class': 'tm-keyed-index' }, [
  h('div', { class: 'tm-keyed-heads' }, [
    h('span', { class: 'tm-caps' }, 'Table'),
    h('span', { class: 'tm-caps' }, 'One row'),
    ...JOINS.map(key => h('span', {
      'aria-label' : key,
      'class'      : ['tm-keyed-head', { 'tm-keyed-cell-lit': lit === key }],
      'data-entry' : key,
      'innerHTML'  : JOINED[key],
      'role'       : 'img',
      'tabindex'   : 0
    }))
  ]),
  ...GROUPS.flatMap(group => [h('p', { class: 'tm-caps tm-keyed-group' }, group.title)]
    .concat(group.tables.map(table => indexed(table, lit))))
])

/**
 * The sentence beneath the index, naming every table the key a reader reached
 * joins, or saying how to read the index where no key is reached.
 */
const naming = (lit?: string): VNode =>
  h(Stack, { 'aria-live': 'polite', 'class': 'tm-keyed-named', 'shown': lit ?? '' }, () => [
    h('p', { key: '' }, 'A mark shows a table holding that key, which joins it to every other table holding it. Reach a key above to light those tables, or press a table to go to its section.'),
    ...JOINS.map(key => h('p', { key }, [h('code', key), ` joins ${listed(holdersOf(key).map(table => table.title))}.`]))
  ])

/**
 * The Data overview's key of the columns the tables join on, which is the
 * front page's own key, a tile for each column with its mark drawn large in
 * the tile's well over its name and what it holds, the tiles set abreast, the
 * one a reader reaches lit while the rest dim. Beneath it stands the index of
 * every table the Data pages and the pass schedule set out, grouped under the
 * page setting each out, which lights the tables holding the key a reader
 * reaches and names them. The table of the same columns the key stands over
 * stays folded shut beneath both.
 */
export const DataKey = defineComponent({
  name  : 'DataKey',
  slots : WORDS,

  setup(_, { slots }) {
    const lighting = new Lighting(JOINS)
    return () => {
      const lit = lighting.lit.value
      return h('figure', { ...lighting.keyed, class: ['tr', 'tm-keyed'], style: { '--tm-keyed-joins': JOINS.length } }, [
        keyTiles(JOINS.map(join => ({
          drawn : JOINED[join]!,
          entry : join,
          hue   : swatch('link'),
          name  : h('code', { class: 'tm-keyed-join' }, join),
          told  : TOLD.get(join)!
        })), lit),
        index(lit),
        naming(lit),
        everyValue(slots.default)
      ])
    }
  }
})

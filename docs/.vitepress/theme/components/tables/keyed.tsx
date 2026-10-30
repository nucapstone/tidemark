import { Lighting, WORDS, everyValue, keyTiles } from '@tidemark/kit/chrome'
import { Stack }                                 from '@tidemark/kit/controls'
import { tv }                                    from 'tailwind-variants/lite'
import { withBase }                              from 'vitepress'
import { type VNode, type VNodeArrayChildren, defineComponent } from 'vue'

import {
  HOLDINGS,
  JOINS,
  TOLD,
  type Table,
  holdersOf,
  routeOf,
  tablesOn
} from '../../../lib/shared/data/holdings.ts'
import { listed }       from '../../../lib/shared/common/listed.ts'
import { swatch }       from '../../../lib/shared/identity/palette.ts'
import { JOINED, ROWS } from '../../../lib/shared/tables/drawings.ts'

/**
 * The parts of the Data overview's key and the index beneath it. The key's
 * tiles stand abreast once the column is wide enough, each well holding its
 * mark large, and stack on a phone, each well a square at its tile's left.
 * The index lays every table's row out on the columns its heads set, a
 * table's name over its column count beside the drawing of one of its rows,
 * what one row is, and a narrow column for each shared key, on one raised
 * card, a row lighting as a pointer rests on it and dimming where it holds
 * no key a reader reached. A narrow column drops what one row is and draws
 * every part smaller.
 */
const PARTS = tv({
  slots: {
    base    : 'tr @container mx-0 mt-22 mb-28',
    count   : 'tm-caps text-quiet tabular-nums',
    drawn   : '*:size-46 max-48:*:size-34',
    file    : 'max-w-full justify-self-start text-12 wrap-anywhere text-ink',
    group   : 'tm-caps col-span-full m-0 border-t border-rule px-16 pt-16 pb-8 text-quiet',
    head    : 'leading-normal',
    heading : 'tm-caps pt-14 pr-12 pb-12 pl-16 text-quiet',
    heads   : 'col-span-full grid grid-cols-subgrid items-center border-b border-rule',
    index   : 'grid grid-cols-index overflow-hidden rounded-12 border border-rule bg-raised @max-600:grid-cols-indexed',
    join    : 'bg-transparent p-0 text-14.5 font-600 text-ink',
    named   : 'mx-0 mt-12 mb-0 text-14/1.55 text-quiet',
    said    : 'm-0',
    says    : 'py-10 pr-14 pl-4 text-14/1.4 text-pretty italic @max-600:hidden',
    tile    : 'max-48:grid-cols-welled',
    tiles   : 'mt-0 mb-14 gap-12 48:grid-cols-counted',
    title   : 'font-title text-16/1.25 lining-nums',
    told    : 'mt-6 leading-1.45',
    well    : 'h-84 max-48:h-72',
    words   : 'px-10 pt-12 pb-8 max-48:px-12 max-48:pt-4 max-48:pb-6',

    cell: 'flex items-center justify-center self-stretch motion-safe:transition-colors',

    held: [
      'inline-flex size-30 items-center justify-center rounded-20 border *:size-20',
      'motion-safe:transition-colors @max-600:size-24'
    ],

    mark: [
      'flex cursor-pointer items-center justify-center self-stretch py-8 *:size-20',
      'focus-visible:rounded-8 focus-visible:outline-2 focus-visible:-outline-offset-3 focus-visible:outline-link',
      'motion-safe:transition-colors'
    ],

    name: 'grid min-h-56 min-w-0 content-center gap-3 py-12 pr-12 pl-112 @max-600:min-h-52 @max-600:pl-74',

    row: [
      'relative col-span-full grid grid-cols-subgrid items-center text-inherit no-underline hover:wash-link/6',
      'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link motion-safe:transition'
    ],

    thumb: [
      'absolute top-1/2 left-14 w-80 -translate-y-1/2 @max-600:left-12 @max-600:w-50',
      'wide-children *:rounded-6 *:border *:border-rule *:bg-page'
    ]
  },

  variants: {
    after   : { true: { row: 'border-t edge-rule/60' } },
    dim     : { true: { row: 'opacity-30' } },
    dropped : { true: { heading: '@max-600:hidden' } },
    lit     : {
      false : { held: 'border-rule bg-page' },
      true  : { cell: 'bg-tint', held: 'border-link bg-raised', mark: 'bg-tint' }
    }
  }
})

/**
 * A file's name with a place to break the line after each slash, underscore,
 * and dot in it, so a long name wraps between its parts.
 */
export const breaking = (name: string): VNodeArrayChildren =>
  name.split(/(?<=[/_.])/u).flatMap((part, index) => index === 0 ? [part] : [<wbr />, part])

/**
 * A table's name as its section's heading writes it, in code where the
 * heading names the table's file.
 */
const titled = (table: Table): VNode =>
  table.code ? <code class={PARTS().file()}>{breaking(table.title)}</code> : <span class={PARTS().title()}>{table.title}</span>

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
 * Every row after the first of its page's rows takes a faint rule above it.
 */
const indexed = (table: Table, after: boolean, lit?: string): VNode => (
  <a class={PARTS({ after, dim: Boolean(lit) && !table.keys.includes(lit!) }).row()} href={withBase(routeOf(table))}>
    <span aria-hidden='true' class={PARTS().thumb()} innerHTML={ROWS[table.schema]} />
    <span class={PARTS().name()}>
      {titled(table)}
      <span class={PARTS().count()}>{`${table.columns} columns`}</span>
    </span>
    <span class={PARTS().says()}>{`One row per ${table.row}`}</span>
    {JOINS.map(key => (
      <span class={PARTS({ lit: lit === key }).cell()}>
        {table.keys.includes(key)
          ? <span aria-label={`holds ${key}`} class={PARTS({ lit: lit === key }).held()} innerHTML={JOINED[key]} role='img' />
          : null}
      </span>
    ))}
  </a>
)

/**
 * The index of every table the Data pages and the pass schedule set out,
 * headed by a column for what a table is, one for what one row is, and one
 * for each shared key under its mark, its rows grouped under the title of the
 * page setting each out, each lit as `lit` reaches the key it holds.
 */
const index = (lit?: string): VNode => (
  <nav aria-label='Every table the Data pages and the pass schedule set out' class={PARTS().index()}>
    <div class={PARTS().heads()}>
      <span class={PARTS().heading()}>Table</span>
      <span class={PARTS({ dropped: true }).heading()}>One row</span>
      {JOINS.map(key => (
        <span
          aria-label={key}
          class={PARTS({ lit: lit === key }).mark()}
          data-entry={key}
          innerHTML={JOINED[key]}
          role='img'
          tabindex={0}
        />
      ))}
    </div>
    {GROUPS.flatMap(group => [<p class={PARTS().group()}>{group.title}</p>]
      .concat(group.tables.map((table, at) => indexed(table, at > 0, lit))))}
  </nav>
)

/**
 * The sentence beneath the index, naming every table the key a reader reached
 * joins, or saying how to read the index where no key is reached.
 */
const naming = (lit?: string): VNode => (
  <Stack aria-live='polite' class={PARTS().named()} shown={lit ?? ''}>
    {{
      default: () => [
        <p class={PARTS().said()} key=''>A mark shows a table holding that key, which joins it to every other table holding it. Reach a key above to light those tables, or press a table to go to its section.</p>,
        ...JOINS.map(key => <p class={PARTS().said()} key={key}><code>{key}</code>{` joins ${listed(holdersOf(key).map(table => table.title))}.`}</p>)
      ]
    }}
  </Stack>
)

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
      const lit   = lighting.lit.value
      const parts = PARTS()
      return (
        <figure {...lighting.keyed} class={parts.base()} style={{ '--tm-count': JOINS.length }}>
          {keyTiles(JOINS.map(join => ({
            class : parts.tile(),
            drawn : JOINED[join]!,
            entry : join,
            hue   : swatch('link'),
            name  : <code class={parts.join()}>{join}</code>,
            told  : TOLD.get(join)!
          })), lit, {
            drawn : parts.drawn(),
            head  : parts.head(),
            tiles : parts.tiles(),
            told  : parts.told(),
            well  : parts.well(),
            words : parts.words()
          })}
          {index(lit)}
          {naming(lit)}
          {everyValue(slots.default)}
        </figure>
      )
    }
  }
})

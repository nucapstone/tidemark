import { Lighting }                                    from '@tidemark/kit/chrome'
import { Stack }                                       from '@tidemark/kit/controls'
import { type VNodeArrayChildren, defineComponent, h } from 'vue'

import { TABLES, type Table, holdersOf } from '../../../lib/shared/data/holdings.ts'
import { joined, listed }                from '../../../lib/shared/common/listed.ts'
import { JOINED, ROWS }                  from '../../../lib/shared/tables/drawings.ts'

/**
 * The sentence a plate says of its shared keys at rest, each beside how many
 * other tables it joins this one to, or that it joins none.
 */
function resting(table: Table): VNodeArrayChildren {
  if (table.keys.length === 0) return ['Joins no other table on a shared key.']
  return ['Shares ', ...joined(table.keys.map(key => [h('code', key), ` with ${holdersOf(key).length - 1}`])), ' other tables.']
}

/**
 * The sentence a plate says of one shared key once a reader reaches its chip,
 * naming every other table that key joins this one to.
 */
const joining = (table: Table, key: string): VNodeArrayChildren => [
  h('code', key),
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
    return () => h('figure', { ...lighting.keyed, class: ['tr', 'tm-plate'] }, h('div', { class: 'tm-plate-card' }, [
      h('span', { 'aria-hidden': 'true', 'class': 'tm-plate-drawing', 'innerHTML': ROWS[table.schema] }),
      h('div', { class: 'tm-plate-words' }, [
        h('p', { class: 'tm-caps tm-plate-label' }, 'One row per'),
        h('p', { class: 'tm-plate-says' }, table.row),
        h('p', { class: 'tm-plate-keys' }, table.keys.map(key => h('span', {
          'class'      : ['tm-plate-chip', { 'tm-plate-lit': lighting.lit.value === key }],
          'data-entry' : key,
          'tabindex'   : 0
        }, [h('span', { 'aria-hidden': 'true', 'innerHTML': JOINED[key] }), h('code', key)]))),
        h(Stack, { 'aria-live': 'polite', 'class': 'tm-plate-joins', 'shown': lighting.lit.value ?? '' }, () => [
          h('p', { key: '' }, resting(table)),
          ...table.keys.map(key => h('p', { key }, joining(table, key)))
        ])
      ]),
      h('p', { class: 'tm-plate-count' }, [
        h('b', String(table.columns)),
        h('span', { class: 'tm-caps' }, 'columns')
      ])
    ]))
  }
})

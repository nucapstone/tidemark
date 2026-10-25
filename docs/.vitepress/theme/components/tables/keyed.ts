import { defineComponent, h } from 'vue'

import { JOINS, TOLD }       from '../../../lib/shared/data/holdings.ts'
import { swatch }            from '../../../lib/shared/identity/palette.ts'
import { JOINED }            from '../../../lib/shared/tables/drawings.ts'
import { keyTiles }          from '../../controls/key.ts'
import { Lighting }          from '../../controls/lighting.ts'
import { WORDS, everyValue } from '../../controls/values.ts'

/**
 * The Data overview's key of the columns the tables join on, which is the
 * front page's own key, a tile for each column with its mark drawn large in
 * the tile's well over its name and what it holds, the tiles set abreast, the
 * one a reader reaches lit while the rest dim. The table of the same columns
 * the key stands over stays folded shut beneath it.
 */
export const DataKey = defineComponent({
  name  : 'DataKey',
  slots : WORDS,

  setup(_, { slots }) {
    const lighting = new Lighting(JOINS)
    return () => h('figure', { ...lighting.keyed, class: ['tr', 'tm-keyed'], style: { '--tm-keyed-joins': JOINS.length } }, [
      keyTiles(JOINS.map(join => ({
        drawn : JOINED[join]!,
        entry : join,
        hue   : swatch('link'),
        name  : h('code', { class: 'tm-keyed-join' }, join),
        told  : TOLD.get(join)!
      })), lighting.lit.value),
      everyValue(slots.default)
    ])
  }
})

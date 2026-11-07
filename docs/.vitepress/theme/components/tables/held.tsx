import { WORDS, everyValue } from '@tidemark/kit/chrome'
import { tv } from 'tailwind-variants/lite'
import { defineComponent } from 'vue'

import { COLUMNS, PARTS as SHARED, breaking, holds } from './columns.tsx'
import { PARTS as SHEET, Said, pips, shortTiles, useHolding } from './sheet.tsx'

const PARTS = tv({
  slots: {
    plate : 'mt-8 overflow-hidden rounded-12 border border-rule bg-raised',
    sheet : 'columns-3 gap-4 p-6 @max-600:columns-2',
    said  : 'border-t border-rule px-14 py-10'
  }
})

/**
 * The level holding each column of the samples table: a tile for each holder
 * over the table's columns set in three, each beside a pip for each holder of
 * it, the column a reader reaches reading out beneath, and the page's own table
 * folded shut under every value.
 */
export const LevelHeld = defineComponent({
  name  : 'LevelHeld',
  slots : WORDS,

  setup(_, { slots }) {
    const { lighting, reach } = useHolding()
    return () => {
      const parts  = PARTS()
      const sheet  = SHEET()
      const lit    = lighting.lit.value
      const shown  = reach.shown.value
      return (
        <figure {...lighting.keyed} class={SHARED().frame()}>
          {shortTiles(lit)}
          <div class={parts.plate()}>
            <div class={parts.sheet()}>
              {COLUMNS.map(column => (
                <button
                  {...reach.marks(column)}
                  class={[sheet.row(), lit && !holds(lit, column) ? sheet.dim() : '', !lit && column === shown ? sheet.held() : '']}
                >
                  {pips(column)}
                  <span class={sheet.label()}>{breaking(column.name)}</span>
                </button>
              ))}
            </div>
            <Said class={parts.said()} column={shown} lit={lit} />
          </div>
          {everyValue(slots.default)}
        </figure>
      )
    }
  }
})

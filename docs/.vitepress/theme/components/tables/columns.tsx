import { inline } from '@tidemark/kit/chrome'
import { tv } from 'tailwind-variants/lite'
import type { VNode } from 'vue'

import { HOLDINGS } from '../../../lib/shared/data/holdings.ts'

/** Where a granule of one level holds a column's value, as `Held` in `src/tidemark/sources/swot/frames.py` names it. */
type Kind = 'attribute' | 'band' | 'coordinate' | 'expert' | 'variable'

/** What a reader holds: a level, or the Expert source. */
export type Holder = 'expert' | 'l2' | 'l3'

/** One column of the samples table, with what it holds and how each level holds it. */
export interface Held {
  held? : { l2?: Kind, l3?: Kind }
  holds : string
  name  : string
}

const TABLE = HOLDINGS.flatMap(({ tables }) => tables).find(({ schema }) => schema === 'SampleSchema')!

/** Every column of the samples table, in the table's own order. */
export const COLUMNS: readonly Held[] = TABLE.columns as readonly Held[]

/** Whether a holder holds a column. */
export const holds = (holder: Holder, column: Held): boolean =>
  holder === 'expert' ? column.held?.l2 === 'expert' : Boolean(column.held?.[holder])

/** The columns a holder holds. */
export const heldBy = (holder: Holder): readonly Held[] => COLUMNS.filter(column => holds(holder, column))

/**
 * What each holder is painted in, as a paint and as the classes of its text
 * and its pip, and what it says, in the words of `SampleSchema`'s own
 * description.
 */
export const HOLDERS = {
  expert : {
    hue  : 'var(--tm-ube-shown)',
    name : 'Expert source',
    text : 'text-ube-shown',
    told : 'The terms of each correction, which an Unsmoothed row takes from the Expert sample nearest it.',
    well : 'bg-ube-shown'
  },
  l2 : {
    hue  : 'var(--tm-seacaller-shown)',
    name : 'Level 2',
    text : 'text-seacaller-shown',
    told : 'Both heights above the ellipsoid and the quality band of each, beside the terms of each correction.',
    well : 'bg-seacaller-shown'
  },
  l3 : {
    hue  : 'var(--tm-apricot-shown)',
    name : 'Level 3',
    text : 'text-apricot-shown',
    told : '`ssha_unfiltered`, which already has every correction applied, beside each term a reader adds back.',
    well : 'bg-apricot-shown'
  }
} as const satisfies Record<Holder, object>

/** The holders in the order a key sets them. */
export const ORDER: readonly Holder[] = ['l2', 'l3', 'expert']

/**
 * The parts every view of the table shares: its frame, a holder's name over
 * its sentence, and a column's name over what it holds, its backticks as code.
 */
export const PARTS = tv({
  slots: {
    code   : 'bg-transparent p-0 font-numerals text-12 tracking-0.1 text-inherit uppercase',
    frame  : 'tr @container relative my-22 min-w-0',
    head   : 'm-0 caps text-quiet',
    name   : 'font-numerals text-12.5 font-600 tracking-0.1 wrap-anywhere text-ink uppercase',
    said   : 'm-0 mt-2 text-14/1.45 text-pretty text-ink'
  }
})

/** A column's name, which may break only after an underscore. */
export const breaking = (name: string): (VNode | string)[] =>
  name.split('_').flatMap((part, at, all) => at < all.length - 1 ? [`${part}_`, <wbr />] : [part])

/** What a column holds, its backticks set as code. */
export const said = (column: Held): (VNode | string)[] => inline(column.holds, PARTS().code())

/**
 * A holder's columns as a small grid of the table's own, which marks its well.
 * Each column it holds is drawn filled and the rest as small dots, in the
 * table's own order.
 */
export const fingerprint = (holder: Holder, fill: string): string => {
  const side = 6
  const cells = COLUMNS.map((column, at) => {
    const on = holds(holder, column)
    return `<circle cx='${(at % side) * 10 + 5}' cy='${Math.floor(at / side) * 10 + 5}' r='${on ? 3.6 : 1.2}' fill='${on ? fill : 'var(--tm-rule)'}' />`
  })
  return `<svg viewBox='0 0 ${side * 10} ${Math.ceil(COLUMNS.length / side) * 10}'>${cells.join('')}</svg>`
}

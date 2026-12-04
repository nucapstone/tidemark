import { type ElementNode, NodeTypes } from '@vue/compiler-dom'

import { FIGURE } from '../../../../docs/.vitepress/lib/shared/site/constants.ts'
import * as markup from '../harness/markup.ts'

/**
 * The columns a table's widest row sets, a cell spanning several counting for each.
 */
const COLUMNS = 5

/**
 * The tags a table sits folded under: a native fold, and the figure every
 * widget stands in, which holds its table in the fold beneath it.
 */
const FOLDS = new Set(['details', FIGURE.toLowerCase()])

const textOf = (node: ElementNode): string => node.children
  .map(child => child.type === NodeTypes.TEXT ? child.content : child.type === NodeTypes.ELEMENT ? textOf(child) : '')
  .join('')

const spanOf = (cell: ElementNode): number => Number(markup.attributeOf(cell, 'colspan') ?? 1)

/**
 * Names each visible table in `html` that sets at least `COLUMNS` columns and
 * stands under no fold, by its columns' count and the words of its first row.
 *
 * Args:
 *   html: The markup a page renders to.
 */
export function unfoldedWide(html: string): string[] {
  const held = markup.elementsIn(html)
  return held.filter(one => one.node.tag === 'table'
    && !one.above.some(above => FOLDS.has(above.tag.toLowerCase()) || markup.attributeOf(above, 'hidden') !== undefined))
    .flatMap(({ node: table }) => {
      const rows    = held.filter(one => one.node.tag === 'tr' && one.above.includes(table))
      const cells   = (row: ElementNode) => held.filter(one => one.above.at(-1) === row).map(one => one.node)
      const columns = Math.max(0, ...rows.map(row => cells(row.node).reduce((sum, cell) => sum + spanOf(cell), 0)))
      return columns >= COLUMNS
        ? [`a table of ${columns} columns headed ${cells(rows[0]!.node).map(textOf).join(' | ')}`]
        : []
    })
}

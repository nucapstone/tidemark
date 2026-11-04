import type { MarkdownRenderer } from 'vitepress'

import { JOINS }                            from '../shared/data/holdings.ts'
import { PALETTE, type PaletteName, swatch } from '../shared/identity/palette.ts'
import { JOINED }                           from '../shared/tables/drawings.ts'
import * as tokens                           from './tokens.ts'

/**
 * Each color of the palette under its hex, which is how a page writes it.
 */
const NAMED = new Map(Object.entries(PALETTE).map(([name, hex]) => [hex, name as PaletteName]))
/**
 * The custom property a swatched span carries its color in, which the page's
 * sheet paints the swatch from.
 */
export const SWATCH_COLOR = '--tm-swatch'
export const SWATCH_MARK  = 'tm-swatch'

/**
 * Sets a swatch beside every code span a page writes as one of the palette's
 * hexes, the way GitHub previews a color in an issue or a pull request, while
 * the span keeps the hex exactly as the page wrote it, which is what GitHub's
 * file view shows. The swatch takes the custom property the palette declares
 * for that color, so a hex the palette does not hold takes none.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function swatchMark(md: MarkdownRenderer): void {
  tokens.onInlines(md, 'tidemark-swatch', children => {
    for (const child of children) {
      const name = child.type === 'code_inline' ? NAMED.get(child.content) : undefined
      if (!name) continue
      child.attrJoin('class', SWATCH_MARK)
      child.attrSet('style', `${SWATCH_COLOR}: ${swatch(name)}`)
    }
    return children
  })
}

/**
 * The classes the mark of a shared key takes before the key's name, a glyph
 * at the size of a line's words, set off from the name.
 */
export const JOINED_MARK = 'mr-6 inline-flex align-middle *:size-16'

/**
 * The opening of the comment heading each region `docs:render` writes a
 * table's columns into, and of the one closing it.
 */
const [OPENS, CLOSES] = [tokens.marker('tables-'), tokens.marker('tables-', true)]

/**
 * Sets the mark of a column the tables join on before that column's name, on
 * its row of every table of columns a page writes, the tables `docs:render`
 * writes into its regions named for each kind of data, so a reader meets a
 * shared key's mark wherever a table holds it. A row names its column in a
 * code span opening its first cell, and a code span elsewhere keeps no mark.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function joinMark(md: MarkdownRenderer): void {
  md.core.ruler.push('tidemark-joins', state => {
    let within = false
    for (const [index, token] of state.tokens.entries()) {
      if (token.type === 'html_block') within = token.content.startsWith(OPENS) || (within && !token.content.startsWith(CLOSES))
      const named = token.type === 'td_open' && state.tokens[index - 1]?.type === 'tr_open' ? state.tokens[index + 1]?.children : undefined
      const code  = named?.[0]
      if (!within || code?.type !== 'code_inline' || !JOINS.includes(code.content)) continue
      named!.unshift(Object.assign(new state.Token('html_inline', '', 0), {
        content: `<span class="${JOINED_MARK}" aria-hidden="true">${JOINED[code.content]}</span>`
      }))
    }
    return true
  })
}

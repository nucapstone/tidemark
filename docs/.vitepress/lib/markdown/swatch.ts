import type { MarkdownRenderer } from 'vitepress'

import { PALETTE, type PaletteName, swatch } from '../shared/palette.ts'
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
  md.core.ruler.after('inline', 'tidemark-swatch', state => {
    tokens.bodyInlines(state, children => {
      for (const child of children) {
        const name = child.type === 'code_inline' ? NAMED.get(child.content) : undefined
        if (!name) continue
        child.attrJoin('class', SWATCH_MARK)
        child.attrSet('style', `${SWATCH_COLOR}: ${swatch(name)}`)
      }
      return children
    })
    return true
  })
}

import path from 'node:path'

import type { MarkdownRenderer } from 'vitepress'

import { FIGURES }    from '../config/figures.ts'
import { PLACED }     from '../config/placements.ts'
import { embedded }   from '../shared/drawing/paint.ts'
import type { Piece } from './tokens.ts'

/**
 * The drawing an image names, by the file it embeds.
 */
export const drawingOf = (image: Piece): string => path.basename(image.attrGet('src')!, '.svg')

/**
 * Whether a run of a paragraph's words is one image alone, naming a drawing in
 * `resting`.
 */
const restsOn = (piece: Piece | undefined, resting: ReadonlySet<string>): boolean =>
  piece?.type === 'inline' && piece.children?.length === 1 && piece.children[0]!.type === 'image'
  && resting.has(drawingOf(piece.children[0]!))

/**
 * Replaces each image a page embeds with the drawing that image names, labeled
 * with the page's own words. An SVG inside an `<img>` takes its scheme from the
 * desktop and never from VitePress's `dark` class, so the drawing is set
 * inline. A paragraph holding nothing but an image of the drawing a widget on
 * the page opens on is dropped, since that widget draws it.
 *
 * Args:
 *   md     : The renderer VitePress builds for the site.
 *   placed : Each page's drawings, under the page, which name the drawing each
 *     widget opens on.
 */
export function embedDrawings(md: MarkdownRenderer, placed = PLACED): void {
  const asImage = md.renderer.rules.image!

  md.renderer.rules.image = (...args) => {
    const [tokens, index] = args
    const token           = tokens[index]!
    const draw            = FIGURES[drawingOf(token)]
    return draw ? embedded(draw(), token.content) : asImage(...args)
  }
  md.core.ruler.push('tidemark-resting', state => {
    const resting = new Set(placed[state.env?.relativePath as string]?.flatMap(one => one.rests ?? []))
    state.tokens  = state.tokens.filter((_, at, all) =>
      ![all[at - 1], all[at], all[at + 1]].some(piece => restsOn(piece, resting)))
    return true
  })
}

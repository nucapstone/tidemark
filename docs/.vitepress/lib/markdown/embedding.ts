import path from 'node:path'

import type { MarkdownRenderer } from 'vitepress'

import { FIGURES }    from '../config/figures.ts'
import { STAMP }      from '../config/placements.ts'
import { embedded }   from '../shared/drawing/paint.ts'
import type { Piece } from './tokens.ts'

/**
 * The drawing an image names, by the file it embeds.
 */
export const drawingOf = (image: Piece): string => path.basename(image.attrGet('src')!, '.svg')

/**
 * Replaces each image a page embeds with the drawing that image names, labeled
 * with the page's own words, beside the drawing's stamp. An SVG inside an
 * `<img>` takes its scheme from the desktop and never from VitePress's `dark`
 * class, so the drawing is set inline.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function embedDrawings(md: MarkdownRenderer): void {
  const asImage = md.renderer.rules.image!

  md.renderer.rules.image = (...args) => {
    const [tokens, index] = args
    const token           = tokens[index]!
    const figure          = FIGURES[drawingOf(token)]
    return figure
      ? `${embedded(figure.draw(), token.content)}<${STAMP} name="${drawingOf(token)}" />`
      : asImage(...args)
  }
}

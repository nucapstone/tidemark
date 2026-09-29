import path from 'node:path'

import type { MarkdownRenderer } from 'vitepress'

import { FIGURES }  from '../config/figures.ts'
import { embedded } from '../shared/drawing/paint.ts'

/**
 * Replaces each image a page embeds with the drawing that image names, labeled
 * with the page's own words. An SVG inside an `<img>` takes its scheme from the
 * desktop and never from VitePress's `dark` class, so the drawing is set
 * inline.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function embedDrawings(md: MarkdownRenderer): void {
  const asImage = md.renderer.rules.image!

  md.renderer.rules.image = (...args) => {
    const [tokens, index] = args
    const token           = tokens[index]!
    const draw            = FIGURES[path.basename(token.attrGet('src')!, '.svg')]
    return draw ? embedded(draw(), token.content) : asImage(...args)
  }
}

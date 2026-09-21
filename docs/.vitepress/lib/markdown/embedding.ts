import path from 'node:path'

import type { MarkdownRenderer } from 'vitepress'

import { FIGURES }  from '../config/figures.ts'
import { embedded } from '../shared/paint.ts'

/**
 * Replaces each image a page embeds with the drawing that image names, so the
 * drawing sits inside the page rather than in a file the page loads. A browser
 * reads an SVG inside an `<img>` element as a document of its own, and that
 * document takes its colors from the desktop's setting rather than from the
 * `dark` class VitePress puts on the page, so a drawing loaded that way keeps
 * its light paper while the rest of the site is dark.
 *
 * The drawing takes the words the page wrote as its label, and the page still
 * names the committed file, which is what a reader sees on GitHub's file view.
 *
 * Args:
 *   md : The renderer VitePress builds for the site.
 */
export function embedDrawings(md: MarkdownRenderer): void {
  const asImage = md.renderer.rules.image!

  md.renderer.rules.image = (tokens, index, options, env, self) => {
    const token = tokens[index]!
    const draw  = FIGURES[path.basename(token.attrGet('src') ?? '', '.svg')]
    return draw ? embedded(draw(), token.content) : asImage(tokens, index, options, env, self)
  }
}

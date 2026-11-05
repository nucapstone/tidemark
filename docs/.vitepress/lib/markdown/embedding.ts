import path from 'node:path'

import type { MarkdownRenderer } from 'vitepress'

import { FIGURES }                     from '../config/figures.ts'
import { STAMP }                       from '../shared/site/constants.ts'
import { embedded }                    from '../shared/drawing/paint.ts'
import { SANDBOX_PAGE, SANDBOX_ROUTE } from '../shared/sandbox/cabinet.ts'
import { type Piece, htmlBlock }       from './tokens.ts'

/**
 * The name the sandbox's own page is imported under, as the component its
 * file compiles to.
 */
const IMPORTED = 'Sandbox'

/**
 * The drawing an image names, by the file it embeds.
 */
export const drawingOf = (image: Piece): string => path.basename(image.attrGet('src')!, '.svg')

/**
 * The file a page is built from, relative to the pages folder, which for a page
 * VitePress builds from a dynamic route is the route's own file beside it, the
 * one its environment names as the real path.
 */
function builtFrom({ relativePath = '', realPath = relativePath }: { realPath?: string, relativePath?: string }): string {
  return relativePath.replace(/[^/]*$/u, realPath.split('/').at(-1)!)
}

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

/**
 * Renders each page the sandbox builds for one visual as the sandbox's own
 * page, imported as the component its file compiles to in place of the copy
 * the route's file includes, which every such page reads from the one chunk
 * the build compiles that file into.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function embedSandbox(md: MarkdownRenderer): void {
  const source = `./${path.posix.relative(path.posix.dirname(SANDBOX_ROUTE), SANDBOX_PAGE)}`
  md.core.ruler.push('tidemark-sandbox', state => {
    if (builtFrom(state.env) !== SANDBOX_ROUTE) return true
    state.tokens.splice(0, state.tokens.length,
      htmlBlock(state, `<script setup>\nimport ${IMPORTED} from '${source}'\n</script>\n`),
      htmlBlock(state, `<${IMPORTED} />\n`))
    return true
  })
}

import type { MarkdownRenderer } from 'vitepress'

import { FIGURE, PLACED } from '../config/placements.ts'
import type { Placement } from '../shared/site/content-schemas.ts'
import type { Core }      from './tokens.ts'

/**
 * Where a section's own words end, which is at the next heading or at the
 * studies a page cites, since those follow every section.
 */
const ENDS = new Set(['footnote_block_open', 'heading_open'])

const closes = (tokens: Core['tokens'], opens: number): number => {
  const next = tokens.findIndex((token, index) => index > opens && ENDS.has(token.type))
  return next === -1 ? tokens.length : next
}

function place(state: Core, placement: Placement): void {
  const tag = (content: string): Core['tokens'][number] =>
    Object.assign(new state.Token('html_block', '', 0), { content })
  const { ends, from, wraps } = spanOf(state.tokens, placement)
  if (!wraps) {
    state.tokens.splice(ends, 0, tag(`<${FIGURE} name="${placement.draw}" />\n`))
    return
  }
  state.tokens.splice(ends, 0, tag(`</${FIGURE}>\n`))
  state.tokens.splice(from, 0, tag(`<${FIGURE} name="${placement.draw}">\n`))
}

/**
 * Where a placement's drawing goes among `tokens`, as the first token it takes
 * in and the token it ends before, and whether it wraps what lies between or
 * stands at the end. A section runs from its heading to the next, and a region
 * between its two markers, which it always wraps.
 */
function spanOf(
  tokens                                  : Core['tokens'],
  { after, draw, region, wraps = false } : Placement
): { ends: number, from: number, wraps: boolean } {
  if (region !== undefined) {
    const marker = (name: string): number =>
      tokens.findIndex(token => token.type === 'html_block' && token.content === `<!-- ${name} -->\n`)
    const [opens, ends] = [marker(`tidemark-${region}`), marker(`/tidemark-${region}`)]
    if (opens === -1 || ends === -1) {
      throw new Error(`no region named ${region} to place the ${draw} drawing over`)
    }
    return { ends, from: opens + 1, wraps: true }
  }
  const heading = tokens.findIndex((token, index) =>
    token.type === 'heading_open' && tokens[index + 1]?.content.trim() === after)
  if (heading === -1) throw new Error(`no section named ${after} to place the ${draw} drawing in`)
  return { ends: closes(tokens, heading), from: heading + 3, wraps }
}

/**
 * Puts each page's drawings inside the sections the prose for them sits in, so
 * a reader meets each having just read what it is for rather than before. A
 * drawing that wraps its section's words takes them in as its own, which is
 * how it sets them beside itself, and a drawing over a region takes the
 * region's table in the same way. The page itself carries no tag, which is
 * what keeps it plain Markdown wherever it is read.
 *
 * Args:
 *   md     : The renderer VitePress builds for the site.
 *   placed : Each page's drawings, under the page.
 *
 * Raises:
 *   Error: Where a page names a section or a region it no longer has, since a
 *     drawing with nowhere to go would otherwise vanish without a word.
 */
export function placeFigures(md: MarkdownRenderer, placed = PLACED): void {
  md.core.ruler.push('tidemark-figures', state => {
    for (const placement of placed[state.env?.relativePath as string] ?? []) place(state, placement)
    return true
  })
}

import type { MarkdownRenderer } from 'vitepress'

import { FIGURE, PLACED } from '../config/placements.ts'
import type { Placement } from '../shared/content-schemas.ts'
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

function place(state: Core, { after, draw, wraps = false }: Placement): void {
  const heading = state.tokens.findIndex((token, index) =>
    token.type === 'heading_open' && state.tokens[index + 1]?.content.trim() === after)

  if (heading === -1) throw new Error(`no section named ${after} to place the ${draw} drawing in`)

  const tag = (content: string): Core['tokens'][number] =>
    Object.assign(new state.Token('html_block', '', 0), { content })
  const end = closes(state.tokens, heading)
  if (!wraps) {
    state.tokens.splice(end, 0, tag(`<${FIGURE} name="${draw}" />\n`))
    return
  }
  state.tokens.splice(end, 0, tag(`</${FIGURE}>\n`))
  state.tokens.splice(heading + 3, 0, tag(`<${FIGURE} name="${draw}">\n`))
}

/**
 * Puts each page's drawings inside the sections the prose for them sits in, so
 * a reader meets each having just read what it is for rather than before. A
 * drawing that wraps its section's words takes them in as its own, which is
 * how it sets them beside itself. The page itself carries no tag, which is
 * what keeps it plain Markdown wherever it is read.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 *
 * Raises:
 *   Error: Where a page names a section it no longer has, since a drawing with
 *     nowhere to go would otherwise vanish without a word.
 */
export function placeFigures(md: MarkdownRenderer): void {
  md.core.ruler.push('tidemark-figures', state => {
    for (const placement of PLACED[state.env?.relativePath as string] ?? []) place(state, placement)
    return true
  })
}

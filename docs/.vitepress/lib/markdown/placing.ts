import type { MarkdownRenderer } from 'vitepress'

import { FIGURE, PLACED } from '../config/placements.ts'

/** Where in a page's tokens one section's prose ends, which is its last token before the next. */
const closes = (tokens: readonly { type: string }[], opens: number): number => {
  const next = tokens.findIndex((token, index) => index > opens && token.type === 'heading_open')
  return next === -1 ? tokens.length : next
}

/**
 * Puts each page's drawing inside the section the prose for it sits in, so a
 * reader meets it having just read what it is for rather than before. The page
 * itself carries no tag, which is what keeps it plain Markdown wherever it is
 * read.
 *
 * Args:
 *   md : The renderer VitePress builds for the site.
 *
 * Raises:
 *   Error: Where a page names a section it no longer has, since a drawing with
 *     nowhere to go would otherwise vanish without a word.
 */
export function placeFigures(md: MarkdownRenderer): void {
  md.core.ruler.push('tidemark-figures', state => {
    const placement = PLACED[state.env?.relativePath as string]
    if (!placement) return true

    const heading = state.tokens.findIndex((token, index) =>
      token.type === 'heading_open'
      && state.tokens[index + 1]?.content.trim() === placement.after)

    if (heading === -1) {
      throw new Error(`no section named ${placement.after} to place the ${placement.draw} drawing in`)
    }

    const figure = new state.Token('html_block', '', 0)
    figure.content = `<${FIGURE} name="${placement.draw}" />\n`
    state.tokens.splice(closes(state.tokens, heading), 0, figure)
    return true
  })
}

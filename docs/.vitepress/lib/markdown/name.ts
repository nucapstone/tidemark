import type { MarkdownRenderer } from 'vitepress'

import { SITE_TITLE }                          from '../shared/constants.ts'
import { type Piece, bodyInlines, bounded, replaceText } from './tokens.ts'

/** The class the theme paints, so the project's name reads the same on every page. */
export const NAME_MARK = 'tm-name'

/** The name standing on its own, rather than as part of a longer word or an address. */
const MENTION = bounded(SITE_TITLE)

/**
 * Paints the project's name wherever a page writes it out in its own prose,
 * which VitePress runs over every page as it renders. The rule mints a real
 * pair of span tokens rather than raw markup, so the renderer escapes the
 * words between them exactly as it escapes the rest of the page.
 *
 * Args:
 *   md : The renderer VitePress builds for the site.
 */
export function nameMark(md: MarkdownRenderer): void {
  md.core.ruler.after('inline', 'tidemark-name', state => {
    bodyInlines<Piece>(state as never, children =>
      replaceText(children, state.Token as never, MENTION, (found, run) => {
        const open = new state.Token('span_open', 'span', 1)
        open.attrSet('class', NAME_MARK)
        open.level = run.level
        const inner = Object.assign(new state.Token('text', '', 0), { content: found[1]!, level: run.level + 1 })
        const close = Object.assign(new state.Token('span_close', 'span', -1), { level: run.level })
        return [open as never, inner as never, close as never]
      }))
    return true
  })
}

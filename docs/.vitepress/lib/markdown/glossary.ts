import type { MarkdownRenderer } from 'vitepress'

import { GLOSSARY }                                           from '../glossary/entries.ts'
import { phrases }                                            from '../glossary/phrases.ts'
import { KEEP, type Piece, bodyInlines, bounded, replaceText } from './tokens.ts'

/** The class the theme paints on a word the glossary explains. */
export const TERM_MARK = 'tm-term'

/** The token this rule mints, which its own renderer turns into the component. */
const TERM = 'tidemark_term'

/** Where the page records which entries it has already explained. */
const SHOWN = 'tidemarkTermsShown'

/** Every spelling escaped for a pattern, so a term carrying punctuation still matches literally. */
const guard = (spelling: string): string => spelling.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`)

/**
 * Explains each word the glossary carries the first time a page writes it, and
 * leaves every later use of that word alone, so a page reads as prose rather
 * than as a page of links. A word already inside a link is left alone too,
 * since it is on its way somewhere the reader chose.
 *
 * Args:
 *   md : The renderer VitePress builds for the site.
 */
export function glossaryMark(md: MarkdownRenderer): void {
  const known = phrases(GLOSSARY)
  const pattern = bounded([...known.keys()].map(guard).join('|'))

  md.core.ruler.after('inline', 'tidemark-glossary', state => {
    const shown = (state.env[SHOWN] ??= new Set<string>()) as Set<string>

    bodyInlines<Piece>(state as never, children =>
      replaceText(children, state.Token as never, pattern, (found, run) => {
        const term = known.get(found[1]!)!
        if (shown.has(term)) return KEEP
        shown.add(term)
        const token = Object.assign(new state.Token(TERM, '', 0), {
          content : found[1]!,
          level   : run.level,
          meta    : { term }
        })
        return [token as never]
      }, false))

    return true
  })

  md.renderer.rules[TERM] = (tokens, index) => {
    const token = tokens[index]!
    const term = md.utils.escapeHtml(String(token.meta.term))
    return `<GlossaryTerm term="${term}">${md.utils.escapeHtml(token.content)}</GlossaryTerm>`
  }
}

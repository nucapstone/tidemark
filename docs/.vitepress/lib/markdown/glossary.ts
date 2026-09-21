import type { MarkdownRenderer } from 'vitepress'

import { GLOSSARY } from '../glossary/entries.ts'
import { phrases }  from '../glossary/phrases.ts'
import * as tokens  from './tokens.ts'

/** The class the theme paints on a word the glossary explains. */
export const TERM_MARK = 'tm-term'

/** The token this rule mints, which its own renderer turns into the component. */
const TERM = 'tidemark_term'

/** Where the page records which entries it has already explained. */
const SHOWN = 'tidemarkTermsShown'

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
  const known   = phrases(GLOSSARY)
  const pattern = tokens.bounded([...known.keys()].map(RegExp.escape).join('|'))

  tokens.markRuns(md, 'tidemark-glossary', pattern, (found, run, state) => {
    const shown = (state.env[SHOWN] ??= new Set<string>()) as Set<string>
    const term  = known.get(found[1]!)!
    if (shown.has(term)) return tokens.KEEP
    shown.add(term)
    return [Object.assign(new state.Token(TERM, '', 0), {
      content : found[1]!,
      level   : run.level,
      meta    : { term }
    })]
  }, false)

  md.renderer.rules[TERM] = (stream, index) => {
    const token = stream[index]!
    const term  = md.utils.escapeHtml(String(token.meta.term))
    return `<GlossaryTerm term="${term}">${md.utils.escapeHtml(token.content)}</GlossaryTerm>`
  }
}

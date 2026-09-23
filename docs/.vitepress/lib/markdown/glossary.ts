import type { MarkdownRenderer } from 'vitepress'

import { GLOSSARY, GLOSSARY_TERM } from '../glossary/entries.ts'
import { phrases }                 from '../glossary/phrases.ts'
import * as tokens                 from './tokens.ts'
import { WHOLE_MARK }              from './whole.ts'

const SHOWN       = 'tidemarkTermsShown'
export const TERM = 'tidemark_term'
/**
 * The most words a marked phrase holds and still keeps to one line, so its
 * underline never breaks across two, whereas a longer name wraps as prose does.
 */
const WHOLE_WORDS = 2

/**
 * Explains each word the glossary carries the first time a page writes it, and
 * leaves every later use of that word alone, so a page reads as prose rather
 * than as a page of links. A word already inside a link is left alone too,
 * since it is on its way somewhere the reader chose.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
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
    const whole = token.content.split(' ').length > WHOLE_WORDS ? '' : ` class="${WHOLE_MARK}"`
    return `<${GLOSSARY_TERM} term="${term}"${whole}>${md.utils.escapeHtml(token.content)}</${GLOSSARY_TERM}>`
  }
}

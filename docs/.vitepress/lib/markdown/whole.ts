import type { MarkdownRenderer } from 'vitepress'

import * as tokens from './tokens.ts'

/**
 * The runs a line should never break inside, since the two halves of each read
 * as one word, meaning a measurement beside its unit, such as 58.7 mm, a name
 * beside the number that belongs to it, such as NAVD 88, and a hyphenated
 * compound holding a number or joining two capitalized names, such as Jason-2,
 * 120-day, and CO-OPS.
 */
const WHOLE = [
  String.raw`\d(?:[\d.,]*\d)? (?:mm|cm|km|m)²?`,
  String.raw`\p{Lu}{2,} \d+`,
  String.raw`\p{L}+-\d+|\d+-\p{L}+|\p{Lu}{2,}-\p{Lu}{2,}`
] as const
export const WHOLE_MARK = 'tm-whole'
const RUN               = tokens.bounded(WHOLE.join('|'))

/**
 * Keeps each run that reads as one word on one line, so a line never ends on a
 * number whose unit opens the next, or on a hyphen a reader would take for the
 * page's own. The rule runs after every other, so a word the glossary explains
 * is already a token of its own and a bare address is already a link, and it
 * mints a real pair of span tokens, as the name rule does, so the words between
 * them are escaped like the rest of the page.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function wholeMark(md: MarkdownRenderer): void {
  md.core.ruler.push('tidemark-whole', state => {
    const { Token } = state
    tokens.bodyInlines(state, children => tokens.replaceText(children, Token, RUN, (found, run) => [
      Object.assign(new Token('span_open', 'span', 1), { attrs: [['class', WHOLE_MARK]], level: run.level }),
      Object.assign(new Token('text', '', 0), { content: found[1]!, level: run.level + 1 }),
      Object.assign(new Token('span_close', 'span', -1), { level: run.level })
    ]))
    return true
  })
}

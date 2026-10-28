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
 * Where a line may break inside an address a page prints as its own link,
 * which is after each slash standing alone, so the scheme keeps its host, and
 * before the query.
 */
const PARTS = /(?<=[^/]\/)(?!\/)|(?=\?)/u

/**
 * Sets the text of each link a page writes as its own address, meaning an
 * address inside angle brackets or one markdown-it finds in the prose, as the
 * address's parts, each kept whole and each joined to the next by a place to
 * break, so a long address breaks only between its parts and a line opens only
 * on a segment of its path or on its query. The text is read back from every
 * run of it, so a run another rule kept whole inside the address joins its
 * part.
 *
 * Args:
 *   children : The children of one inline token, with each run kept whole.
 *   mint     : The token constructor markdown-it supplies.
 */
function addressed(children: tokens.Piece[], mint: tokens.Core['Token']): tokens.Piece[] {
  const opens = children.findIndex(child => child.type === 'link_open' && child.info === 'auto')
  if (opens === -1) return children
  const closes         = children.findIndex((child, index) => index > opens && child.type === 'link_close')
  const level          = children[opens]!.level + 1
  const [first, ...on] = children.slice(opens + 1, closes).map(child => child.content).join('').split(PARTS)
    .filter(Boolean)
    .map(part => tokens.spanned(WHOLE_MARK, part, level, mint))
  const parts = on.reduce((joined, part) =>
    joined.concat(Object.assign(new mint('html_inline', '', 0), { content: '<wbr>', level }), part), first!)
  return [...children.slice(0, opens + 1), ...parts, ...addressed(children.slice(closes), mint)]
}

/**
 * Keeps each run that reads as one word on one line, so a line never ends on a
 * number whose unit opens the next, or on a hyphen a reader would take for the
 * page's own, and breaks an address a page prints as its own link only between
 * its parts. The rule runs after every rule that marks a word, so a word the
 * glossary explains is already a token of its own and a bare address is
 * already a link, and it mints a real pair of span tokens, as the name rule
 * does, so the words between them are escaped like the rest of the page.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function wholeMark(md: MarkdownRenderer): void {
  tokens.onInlines(md, 'tidemark-whole', (children, { Token }) => addressed(
    tokens.replaceText(children, Token, RUN, (found, run) => tokens.spanned(WHOLE_MARK, found[1]!, run.level, Token)),
    Token
  ), true)
}

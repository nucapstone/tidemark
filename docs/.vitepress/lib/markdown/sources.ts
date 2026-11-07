import type { MarkdownRenderer } from 'vitepress'

import { type Core, type Piece, enclosed, spanned, text } from './tokens.ts'

/**
 * The classes of the parts of an entry in the list of sources, meaning the
 * names and the year, the title, the venue with its volume and pages, the
 * address, and the arrows back to the entry's citations, which the sheet sets in
 * slots of their own, and the quotation marks and stops between them, which stay
 * in the text a reader copies and out of view.
 */
const SOURCE_ISSUE = 'tm-source-issue'
const SOURCE_LINK  = 'tm-source-link'
const SOURCE_MARK  = 'visually-hidden'
const SOURCE_TITLE = 'tm-source-title'
const SOURCE_VENUE = 'tm-source-venue'
const SOURCE_WAYS  = 'tm-source-ways'
const SOURCE_WHO   = 'caps tm-source-who'

/**
 * The stop closing the names and the year a definition opens on, which
 * `tidemark.site.citations` writes ahead of the rest of its words.
 */
const YEAR_STOP = /(?<=\s\d{4})\.\s/u

/**
 * The end of a quoted title, its closing mark, which `tidemark.site.citations` writes
 * after a period unless the title closes on a mark of its own, and the space
 * after it.
 */
const TITLE_END = /(?:\.|(?<=[?!]))"\s+/u

/**
 * Whether `token` is one of the arrows back to an entry's citations.
 */
const isArrow = (token?: Piece): boolean => token?.type === 'footnote_anchor'

/**
 * Whether `pieces` past an address hold nothing but the stop the form closes on.
 */
const isClosing = (pieces: Piece[]): boolean =>
  ['', '.'].includes(pieces.map(piece => piece.content).join(''))

/**
 * Pieces cut around a mark in their text, which may already be parted by the
 * tokens of a word another rule marked.
 */
interface Cut {
  after : Piece[]
  ahead : Piece[]
  mark  : string
}

/**
 * Cuts `pieces` around the first match of `pattern` in a run of their text,
 * leaving out what the match closes on past its mark, or returns nothing where
 * no run holds a match.
 */
function cutAt(pieces: Piece[], pattern: RegExp, mint: Core['Token']): Cut | undefined {
  const at    = pieces.findIndex(piece => piece.type === 'text' && pattern.test(piece.content))
  const found = pattern.exec(pieces[at]?.content ?? '')
  if (!found) return undefined
  const { content, level } = pieces[at]!
  const rest               = content.slice(found.index + found[0].length)
  return {
    after : [...rest ? [text(rest, level, mint)] : [], ...pieces.slice(at + 1)],
    ahead : [...pieces.slice(0, at), text(content.slice(0, found.index), level, mint)],
    mark  : found[0].trimEnd()
  }
}

/**
 * Takes the space a run of pieces opens and closes on off its ends, so the line
 * can break on either side of the run.
 */
const trimmed = (pieces: Piece[]): Piece[] => {
  const [first, last] = [pieces[0], pieces.at(-1)]
  if (first?.type === 'text') first.content = first.content.trimStart()
  if (last?.type === 'text') last.content = last.content.trimEnd()
  return pieces
}

/**
 * Sets the pieces between a title and its address as the venue, what a page
 * names in italics ahead of the volume and the pages, and the space closing the
 * venue, or nothing where the pieces hold no venue.
 */
function venued(pieces: Piece[], level: number, mint: Core['Token']): Piece[] {
  if (pieces.length === 0) return []
  const named = pieces.findIndex(child => child.type === 'em_close') + 1
  const issue = pieces.slice(named)
  return [
    ...enclosed(SOURCE_VENUE, [
      ...pieces.slice(0, named),
      ...issue[0]?.content.startsWith(' ') ? [text(' ', level, mint)] : [],
      ...enclosed(SOURCE_ISSUE, trimmed(issue), level, mint)
    ], level, mint),
    text(' ', level, mint)
  ]
}

/**
 * Sets each part of a definition in a span of its own, leaving a definition in
 * any other form than the one `tidemark.site.citations` writes as it stands.
 */
function parted(children: Piece[], mint: Core['Token']): Piece[] {
  const who    = cutAt(children, YEAR_STOP, mint)
  const title  = who?.after[0]?.content.startsWith('"') ? cutAt(who.after, TITLE_END, mint) : undefined
  const opens  = title?.after.findIndex(child => child.type === 'link_open') ?? -1
  const closes = title?.after.findLastIndex(child => child.type === 'link_close') ?? -1
  const stop   = title?.after.slice(closes + 1) ?? []
  if (!who || !title || opens === -1 || !isClosing(stop)) return children
  const { level } = children[0]!
  const span      = (name: string, pieces: Piece[]): Piece[] => enclosed(name, pieces, level, mint)
  const mark      = (content: string): Piece[] => spanned(SOURCE_MARK, content, level, mint)
  const space     = (): Piece => text(' ', level, mint)
  const quoted    = title.ahead[0]!
  quoted.content  = quoted.content.slice(1)
  return [
    ...span(SOURCE_WHO, [...who.ahead, ...mark(who.mark)]),
    space(),
    ...span(SOURCE_TITLE, [...mark('"'), ...title.ahead, ...mark(title.mark)]),
    space(),
    ...venued(title.after.slice(0, opens), level, mint),
    ...span(SOURCE_LINK, title.after.slice(opens, closes + 1)),
    ...stop.length > 0 ? span(SOURCE_MARK, stop) : []
  ]
}

/**
 * Sets the parts of each definition in the list of sources in spans of their
 * own, and gathers the arrows back to its citations in one, ahead of the rule
 * keeping a run whole, whose span around a name and its year parts the year
 * from the stop the cut reads after it.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function sourceMark(md: MarkdownRenderer): void {
  md.core.ruler.push('tidemark-source-parts', state => {
    for (const [index, token] of state.tokens.entries()) {
      if (token.type === 'inline' && state.tokens[index - 2]?.type === 'footnote_open') {
        token.children = parted(token.children!, state.Token)
      }
    }
    state.tokens = state.tokens.flatMap((token, index, all) => {
      if (!isArrow(token)) return [token]
      const [opening, closing] = enclosed(SOURCE_WAYS, [], token.level, state.Token)
      return [
        ...isArrow(all[index - 1]) ? [] : [opening!],
        token,
        ...isArrow(all[index + 1]) ? [] : [closing!]
      ]
    })
    return true
  })
}

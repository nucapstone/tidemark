import type { MarkdownRenderer } from 'vitepress'

/**
 * The document markdown-it hands a core rule, read off the renderer's own
 * signature so this module declares no dependency of its own on markdown-it.
 */
export type Core = Parameters<Parameters<MarkdownRenderer['core']['ruler']['after']>[2]>[0]

/**
 * One token of that document, typed off the same signature.
 */
export type Piece = Core['tokens'][number]

/**
 * A character that makes a phrase part of a longer word, such as the hyphen of
 * a compound.
 */
export const JOINER = String.raw`[\w-]`
export const KEEP   = null

function divide(
  run     : Piece,
  mint    : Core['Token'],
  pattern : RegExp,
  swap    : (match: RegExpExecArray, run: Piece) => Piece[] | null
): Piece[] {
  const pieces: Piece[] = []
  let cursor            = 0

  for (const found of run.content.matchAll(pattern)) {
    const replacement = swap(found, run)
    if (!replacement) continue
    if (found.index > cursor) pieces.push(text(run.content.slice(cursor, found.index), run.level, mint))
    pieces.push(...replacement)
    cursor = found.index + found[0].length
  }

  if (pieces.length === 0) return [run]
  if (cursor < run.content.length) pieces.push(text(run.content.slice(cursor), run.level, mint))
  return pieces
}

const text = (content: string, level: number, mint: Core['Token']): Piece =>
  Object.assign(new mint('text', '', 0), { content, level })

/**
 * Visits the children of every inline token in a page's body, leaving a
 * heading's alone, since its words reach the page's outline and its sidebar
 * entry rather than only the page.
 *
 * Args:
 *   state : The document markdown-it is walking.
 *   visit : Given one block and its children, returns what replaces them.
 */
export function bodyInlines(state: { tokens: Piece[] }, visit: (children: Piece[]) => Piece[]): void {
  for (const [index, block] of state.tokens.entries()) {
    const heading = state.tokens[index - 1]?.type.startsWith('heading_') ?? false
    if (block.type === 'inline' && block.children && !heading) {
      block.children = visit(block.children)
    }
  }
}

/**
 * A pattern matching `source` only where it stands as a word of its own, so a
 * hyphenated or underscored compound is left exactly as a page wrote it. The
 * phrase itself is the first group, which every rule reads back.
 *
 * Args:
 *   source: One phrase, or several joined by a pipe for the longest to win.
 */
export function bounded(source: string): RegExp {
  return new RegExp(`(?<!${JOINER})(${source})(?!${JOINER})`, 'gu')
}

/**
 * Registers one rule that rewrites a run of plain text wherever `pattern`
 * matches it, which is the whole of what a marking rule does beyond deciding
 * what each match becomes. A rule written through this one never walks the
 * document itself.
 *
 * Args:
 *   md      : The renderer VitePress builds for the site.
 *   name    : What the rule is registered under.
 *   pattern : What to find, carrying the phrase as its first group.
 *   swap    : Given one match, the run it sits in, and the document being
 *     walked, what replaces that match.
 *   inLinks : Whether to rewrite text that already sits inside a link.
 */
export function markRuns(
  md      : MarkdownRenderer,
  name    : string,
  pattern : RegExp,
  swap    : (found: RegExpExecArray, run: Piece, state: Core) => Piece[] | null,
  inLinks = true
): void {
  md.core.ruler.after('inline', name, state => {
    bodyInlines(state, children =>
      replaceText(children, state.Token, pattern, (found, run) => swap(found, run, state), inLinks))
    return true
  })
}

/**
 * Rewrites every run of plain text among `children` around each match of
 * `pattern`, leaving every other kind of token exactly as it was, which is what
 * keeps a code span, an image, and a token another rule already minted out of
 * reach. A replacement of `KEEP` leaves that one match as written and carries
 * on scanning the rest of the run.
 *
 * Args:
 *   children : The children of one inline token.
 *   mint     : The token constructor markdown-it supplies.
 *   pattern  : What to find, carrying the phrase as its first group.
 *   swap     : Given one match and the run it sits in, what replaces it.
 *   inLinks  : Whether to rewrite text that already sits inside a link.
 */
export function replaceText(
  children : Piece[],
  mint     : Core['Token'],
  pattern  : RegExp,
  swap     : (match: RegExpExecArray, run: Piece) => Piece[] | null,
  inLinks  = true
): Piece[] {
  let depth = 0

  return children.flatMap(child => {
    if (child.type === 'link_open') depth += 1
    if (child.type === 'link_close') depth -= 1
    if (child.type !== 'text' || (!inLinks && depth > 0)) return [child]
    return divide(child, mint, pattern, swap)
  })
}

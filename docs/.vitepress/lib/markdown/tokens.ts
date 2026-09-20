/**
 * The little of a markdown-it token these rules read and build, declared here
 * so each rule stays a pure function a test can drive without a renderer.
 */
export interface Piece {
  children : Piece[] | null
  content  : string
  level    : number
  meta?    : Record<string, unknown>
  type     : string
}

/** How markdown-it hands a rule the constructor for the tokens it mints. */
export type Mint<T> = new (type: string, tag: string, nesting: 0 | 1 | -1) => T

/**
 * A pattern matching `source` only where it stands as a word of its own, so a
 * hyphenated or underscored compound is left exactly as a page wrote it. The
 * phrase itself is the first group, which every rule reads back.
 *
 * Args:
 *   source : One phrase, or several joined by a pipe for the longest to win.
 */
export function bounded(source: string): RegExp {
  return new RegExp(String.raw`(?<![\w-])(${source})(?![\w-])`, 'gu')
}

/**
 * Visits the children of every inline token in a page's body, leaving a
 * heading's alone, since its words reach the page's outline and its sidebar
 * entry rather than only the page.
 *
 * Args:
 *   state : The document markdown-it is walking.
 *   visit : Given one block and its children, returns what replaces them.
 */
export function bodyInlines<T extends { children: T[] | null, type: string }>(
  state : { tokens: T[] },
  visit : (children: T[]) => T[]
): void {
  for (const [index, block] of state.tokens.entries()) {
    const heading = state.tokens[index - 1]?.type.startsWith('heading_') ?? false
    if (block.type === 'inline' && block.children && !heading) {
      block.children = visit(block.children)
    }
  }
}

/** Where a rule declines to touch the text it was offered. */
export const KEEP = null

/**
 * Rewrites every run of plain text among `children` around each match of
 * `pattern`, leaving every other kind of token exactly as it was, which is
 * what keeps a code span, an image, and a token another rule already minted
 * out of reach. A replacement of `KEEP` leaves that one match as written and
 * carries on scanning the rest of the run.
 *
 * Args:
 *   children : The children of one inline token.
 *   mint     : The token constructor markdown-it supplies.
 *   pattern  : What to find, carrying the phrase as its first group.
 *   swap     : Given one match and the run it sits in, what replaces it.
 *   inLinks  : Whether to rewrite text that already sits inside a link.
 */
export function replaceText<T extends Piece>(
  children : T[],
  mint     : Mint<T>,
  pattern  : RegExp,
  swap     : (match: RegExpExecArray, run: T) => T[] | null,
  inLinks  = true
): T[] {
  let depth = 0

  return children.flatMap(child => {
    if (child.type === 'link_open') depth += 1
    if (child.type === 'link_close') depth -= 1
    if (child.type !== 'text' || (!inLinks && depth > 0)) return [child]
    return divide(child, mint, pattern, swap)
  })
}

const text = <T extends Piece>(content: string, level: number, mint: Mint<T>): T =>
  Object.assign(new mint('text', '', 0), { content, level })

/** One run of text, cut into the pieces each match asks for and the text between them. */
function divide<T extends Piece>(
  run     : T,
  mint    : Mint<T>,
  pattern : RegExp,
  swap    : (match: RegExpExecArray, run: T) => T[] | null
): T[] {
  const pieces: T[] = []
  let cursor = 0

  pattern.lastIndex = 0
  for (let found = pattern.exec(run.content); found; found = pattern.exec(run.content)) {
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

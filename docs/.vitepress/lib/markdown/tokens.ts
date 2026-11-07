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
 * A block of markup the renderer writes into the page as it stands, such as a
 * component's tag, minted for the document `state`.
 */
export const htmlBlock = (state: Core, content: string): Piece =>
  Object.assign(new state.Token('html_block', '', 0), { content })

/**
 * The comment opening a region `docs:render` writes whose name opens on
 * `name`, or the one closing it where `closing` is set, through the end of the
 * name, as `Region.marker` in `tidemark.site.docs.outputs` writes it.
 */
export const marker = (name: string, closing = false): string => `<!-- ${closing ? '/' : ''}tidemark-${name}`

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

/**
 * A run of plain text at `level`, as a rule mints one beside the tokens it sets.
 */
export const text = (content: string, level: number, mint: Core['Token']): Piece =>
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
  onInlines(md, name, (children, state) =>
    replaceText(children, state.Token, pattern, (found, run) => swap(found, run, state), inLinks))
}

/**
 * Registers one rule that rewrites the children of every inline token in a
 * page's body, which runs once markdown-it has parsed the inline tokens, or
 * after every other rule where it runs `last`, as one that reads the tokens
 * the other rules mint does.
 *
 * Args:
 *   md    : The renderer VitePress builds for the site.
 *   name  : What the rule is registered under.
 *   visit : Given the children of one inline token and the document being
 *     walked, what replaces them.
 *   last  : Whether the rule runs after every other.
 */
export function onInlines(
  md    : MarkdownRenderer,
  name  : string,
  visit : (children: Piece[], state: Core) => Piece[],
  last  = false
): void {
  const rule = (state: Core): boolean => {
    bodyInlines(state, children => visit(children, state))
    return true
  }
  if (last) md.core.ruler.push(name, rule)
  else md.core.ruler.after('inline', name, rule)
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

/**
 * The pair of span tokens a rule mints around `pieces`, carrying `className`.
 *
 * Args:
 *   className : The class the span carries.
 *   pieces    : The tokens the span holds.
 *   level     : How deep the span is nested.
 *   mint      : The token constructor markdown-it supplies.
 */
export const enclosed = (className: string, pieces: Piece[], level: number, mint: Core['Token']): Piece[] => [
  Object.assign(new mint('span_open', 'span', 1), { attrs: [['class', className]], level }),
  ...pieces,
  Object.assign(new mint('span_close', 'span', -1), { level })
]

/**
 * The pair of span tokens a rule mints around `content` in place of one match,
 * so the renderer escapes the words between them exactly as it escapes the
 * rest of the page.
 *
 * Args:
 *   className : The class the span carries.
 *   content   : The words the span holds.
 *   level     : How deep the run the match sits in is nested.
 *   mint      : The token constructor markdown-it supplies.
 */
export const spanned = (className: string, content: string, level: number, mint: Core['Token']): Piece[] =>
  enclosed(className, [text(content, level + 1, mint)], level, mint)

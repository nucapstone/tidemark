import type { MarkdownRenderer } from 'vitepress'

import { sourceMark }                                                             from './sources.ts'
import { type Core, type Piece, enclosed, htmlBlock, marker, onInlines, spanned } from './tokens.ts'

/**
 * The classes of the inline holding each run of citations a sentence writes
 * one straight after another, a lone citation a run of its own, and of the
 * pennant inside it, which the kit's sheet flies, meaning the box holding its staff, the cloth inside that box, and the
 * panel each figure stands on, the panel the number's own link.
 */
export const CITE_RUN    = 'tm-cite-run'
export const CITE_HOLD   = 'tm-pennant tm-pennant-flown'
export const CITE_CLOTH  = 'tm-pennant-cloth'
export const CITE_NUMBER = 'tm-pennant-figure'

/**
 * The class the pennant opening each entry in the list of sources takes
 * beside the box of a pennant flown in a sentence, and the classes of each
 * source a caption lists, flown as a pennant naming the source beside its
 * figure.
 */
const CITE_LISTED = 'tm-pennant-listed'
const CITE_NAMED  = 'tm-pennant tm-pennant-named'
const CITE_NAME   = 'tm-pennant-name'

/**
 * The word joiner opening and closing a run, which keeps a line from breaking
 * between the run and the word it cites or the mark after it, since a line
 * may otherwise break on either side of the box the numbers sit in. It is
 * minted as markup, which a reader of a page's words, such as its opening,
 * leaves out.
 */
const JOINED = '\u2060'

/**
 * What the name of the region holding a drawing's caption opens on, ahead of
 * the drawing's name, which `docs:render` writes beneath each embedding of a
 * drawing drawn from data.
 */
export const CAPTION = 'caption-'

/**
 * The number a citation shows, counting from one in the order a page first
 * cites each entry.
 */
const numbered = (token: Piece): number => Number(token.meta.id) + 1

/**
 * Whether `token` is the marker opening the region holding a drawing's
 * caption, or the one closing it where `closing` is set.
 */
const captioning = (token: Piece, closing = false): boolean =>
  token.type === 'html_block' && token.content.startsWith(marker(CAPTION, closing))

/**
 * Numbers every reference to one study the same. markdown-it-footnote writes a
 * second reference to a study it has already numbered as `[1:1]` and a third as
 * `[1:2]`, which a reader takes for a section number rather than a citation.
 * The caption keeps the part that names the study, bare, and drops the part
 * that counts the references, and each reference keeps the anchor of its own
 * that the back link at the foot of the page returns to. A source a caption
 * lists is named for a screen reader as a source.
 *
 * Every anchor a footnote takes is named for its label rather than for its
 * number, with the label HTML-escaped for use inside an attribute. A citation's
 * anchor therefore reads `#footnote-lichtman2025`, and a link to it still
 * reaches the note after the citations above it are reordered, whereas an
 * inline note (written `^[...]`) carries no label and keeps its number.
 *
 * Every back link after a study's first is joined to the one before it, so the
 * arrows wrap together, and each definition is parted through `sourceMark`.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function citeMark(md: MarkdownRenderer): void {
  const { footnote_anchor: returned, footnote_anchor_name: named, footnote_ref: cited } = md.renderer.rules

  md.renderer.rules.footnote_anchor_name = (tokens, index, ...rest): string => {
    const label: unknown = tokens[index]!.meta.label
    return typeof label === 'string' ? `-${md.utils.escapeHtml(label)}` : named!(tokens, index, ...rest)
  }

  md.renderer.rules.footnote_caption = (tokens, index): string => String(numbered(tokens[index]!))

  md.renderer.rules.footnote_ref = (tokens, index, ...rest): string => {
    const token = tokens[index]!
    const label = token.meta.listed ? ` aria-label="Source ${numbered(token)}"` : ''
    return cited!(tokens, index, ...rest).replace('<a ', `<a class="${CITE_NUMBER}"${label} `)
  }

  md.renderer.rules.footnote_anchor = (tokens, index, ...rest): string => {
    const html = returned!(tokens, index, ...rest)
    return Number(tokens[index]!.meta.subId) > 0 ? `\u00A0${html.trimStart()}` : html
  }

  sourceMark(md)
}

/**
 * Sets one source a caption lists, its number ahead of its name, as the item
 * the sheet lays out, naming the number as a listed source and setting the
 * name in a span of its own.
 */
function sourced(inline: Piece, mint: Core['Token']): void {
  const [number, ...name] = inline.children!
  number!.meta.listed = true
  name[0]!.content    = name[0]!.content.trimStart()
  inline.children     = [number!, ...enclosed(CITE_NAME, name, number!.level, mint)]
}

/**
 * Sets the caption `docs:render` writes beneath a drawing drawn from data as
 * the line of its sources, which the sheet lays out under a short rule in the
 * citation's hue: the label in small capitals, then each source in the list
 * beneath it, its number ahead of its name, each number its footnote's own link,
 * and a line after the list, where the caption writes one, linking to the seal
 * crediting a source.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function captionMark(md: MarkdownRenderer): void {
  md.core.ruler.push('tidemark-caption', state => {
    const opened = state.tokens.flatMap((token, index) => captioning(token) ? [index] : [])
    for (const opens of opened.toReversed()) {
      const closes = state.tokens.findIndex((token, index) => index > opens && captioning(token, true))
      const caption = state.tokens.slice(opens, closes)
      const listed  = caption.findIndex(token => token.type === 'bullet_list_close')
      for (const [index, token] of caption.entries()) {
        const line = listed >= 0 && index > listed ? 'tm-caption-credit' : 'tm-caption-label'
        if (token.type === 'paragraph_open' && !token.hidden) token.attrSet('class', `caps ${line}`)
        if (token.type === 'bullet_list_open') token.attrSet('class', 'caps tm-caption-list')
        if (token.type === 'list_item_open') token.attrSet('class', CITE_NAMED)
        if (token.type === 'inline' && state.tokens[opens + index - 1]!.hidden) sourced(token, state.Token)
      }
      state.tokens.splice(closes, 0, htmlBlock(state, '</div>\n'))
      state.tokens.splice(opens + 1, 0, htmlBlock(state, '<div class="tm-caption">\n'))
    }
    return true
  })
}

/**
 * Holds `pieces` on the cloth inside the box the kit's sheet flies as a
 * pennant, which takes the classes `hold` names.
 */
const flown = (pieces: Piece[], level: number, mint: Core['Token'], hold = CITE_HOLD): Piece[] =>
  enclosed(hold, enclosed(CITE_CLOTH, pieces, level + 1, mint), level, mint)

/**
 * Holds the citations among `children` that a sentence writes one straight
 * after another in one run, its numbers on one cloth in a box of their own
 * between a word joiner on either side, leaving a source a caption lists as it
 * stands.
 */
function held(children: Piece[], mint: Core['Token']): Piece[] {
  const opens = children.findIndex(child => child.type === 'footnote_ref' && !child.meta.listed)
  if (opens === -1) return children
  let closes = opens
  while (children[closes + 1]?.type === 'footnote_ref') closes += 1
  const { level } = children[opens]!
  const joiner    = (): Piece => Object.assign(new mint('html_inline', '', 0), { content: JOINED, level })
  const numbers   = flown(children.slice(opens, closes + 1), level, mint)
  return [
    ...children.slice(0, opens),
    ...enclosed(CITE_RUN, [joiner(), ...numbers, joiner()], level, mint),
    ...held(children.slice(closes + 1), mint)
  ]
}

/**
 * Opens the first paragraph of each entry in the list of sources at the foot
 * of a page on the box holding the entry's number on its cloth, which the
 * sheet flies ahead of the entry's words as the pennant a run of citations
 * flies. The number is the one every citation of the entry shows.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function listMark(md: MarkdownRenderer): void {
  md.core.ruler.push('tidemark-cite-list', ({ Token, tokens }) => {
    let entry: Piece | undefined
    for (const token of tokens) {
      if (token.type === 'footnote_open') entry = token
      if (token.type !== 'inline' || !entry) continue
      token.children!.unshift(...flown(spanned(CITE_NUMBER, String(numbered(entry)), 2, Token), 0, Token, `${CITE_HOLD} ${CITE_LISTED}`))
      entry = undefined
    }
    return true
  })
}

/**
 * Sets each run of citations a sentence writes one straight after another as
 * one inline the line never breaks inside, opening and closing on a word
 * joiner around the box holding its numbers, which the sheet flies as one
 * pennant. The rule runs after the caption's, so a source a caption lists is
 * already marked as listed and keeps its own line.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function runMark(md: MarkdownRenderer): void {
  onInlines(md, 'tidemark-cite-run', (children, { Token }) => held(children, Token), true)
}

import type { MarkdownRenderer } from 'vitepress'

import { type Core, type Piece, marker } from './tokens.ts'

/**
 * The class a citation takes when it follows another directly, which is the
 * one place two marks sit side by side and need a gap between them.
 */
export const CITED_AFTER = 'tm-cite-after'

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
 * The caption keeps the part that names the study and drops the part that
 * counts the references, and each reference keeps the anchor of its own that
 * the back link at the foot of the page returns to. A source a caption lists
 * shows its number bare, since the list names what it is, and is named for a
 * screen reader as a source.
 *
 * Every anchor a footnote takes is named for its label rather than for its
 * number, with the label HTML-escaped for use inside an attribute. A citation's
 * anchor therefore reads `#footnote-lichtman2025`, and a link to it still
 * reaches the note after the citations above it are reordered, whereas an
 * inline note (written `^[...]`) carries no label and keeps its number.
 *
 * Two studies cited together take a gap between their marks only where the
 * page writes one straight after the other, and every back link after a
 * study's first is joined to the one before it, so the arrows wrap together.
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

  md.renderer.rules.footnote_caption = (tokens, index): string => {
    const token = tokens[index]!
    return token.meta.listed ? String(numbered(token)) : `[${numbered(token)}]`
  }

  md.renderer.rules.footnote_ref = (tokens, index, ...rest): string => {
    const html  = cited!(tokens, index, ...rest)
    const token = tokens[index]!
    if (token.meta.listed) return html.replace('<a ', `<a aria-label="Source ${numbered(token)}" `)
    const after = tokens[index - 1]?.type === 'footnote_ref'
    return after ? html.replace('footnote-ref', `footnote-ref ${CITED_AFTER}`) : html
  }

  md.renderer.rules.footnote_anchor = (tokens, index, ...rest): string => {
    const html = returned!(tokens, index, ...rest)
    return Number(tokens[index]!.meta.subId) > 0 ? `\u00A0${html.trimStart()}` : html
  }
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
  inline.children     = [
    number!,
    Object.assign(new mint('span_open', 'span', 1), { attrs: [['class', 'tm-caption-name']], level: number!.level }),
    ...name,
    Object.assign(new mint('span_close', 'span', -1), { level: number!.level })
  ]
}

/**
 * Sets the caption `docs:render` writes beneath a drawing drawn from data as
 * the line of its sources, which the sheet lays out under the rule the list
 * of sources at the foot of the page opens on: the label in small capitals,
 * then each source in the list beneath it, its number ahead of its name, each
 * number its footnote's own link.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function captionMark(md: MarkdownRenderer): void {
  md.core.ruler.push('tidemark-caption', state => {
    const tag    = (content: string): Piece => Object.assign(new state.Token('html_block', '', 0), { content })
    const opened = state.tokens.flatMap((token, index) => captioning(token) ? [index] : [])
    for (const opens of opened.toReversed()) {
      const closes = state.tokens.findIndex((token, index) => index > opens && captioning(token, true))
      for (const [index, token] of state.tokens.slice(opens, closes).entries()) {
        if (token.type === 'paragraph_open' && !token.hidden) token.attrSet('class', 'tm-caps tm-caption-label')
        if (token.type === 'bullet_list_open') token.attrSet('class', 'tm-caps tm-caption-list')
        if (token.type === 'list_item_open') token.attrSet('class', 'tm-caption-source')
        if (token.type === 'inline' && state.tokens[opens + index - 1]!.hidden) sourced(token, state.Token)
      }
      state.tokens.splice(closes, 0, tag('</div>\n'))
      state.tokens.splice(opens + 1, 0, tag('<div class="tm-caption">\n'))
    }
    return true
  })
}

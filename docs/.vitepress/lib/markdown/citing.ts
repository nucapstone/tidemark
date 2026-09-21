import type { MarkdownRenderer } from 'vitepress'

/** What markdown-it-footnote records about one reference, of which only the study matters here. */
interface Cite {
  id    : number
  subId : number
}

/**
 * Numbers every reference to one study the same. markdown-it-footnote writes a
 * second reference to a study it has already numbered as `[1:1]` and a third as
 * `[1:2]`, which a reader takes for a section number rather than a citation.
 * The caption keeps the part that names the study and drops the part that
 * counts the references, and each reference keeps the anchor of its own that
 * the back link at the foot of the page returns to.
 *
 * Args:
 *   md : The renderer VitePress builds for the site.
 */
export function citeMark(md: MarkdownRenderer): void {
  md.renderer.rules.footnote_caption = (tokens, index): string =>
    `[${(tokens[index]!.meta as Cite).id + 1}]`
}

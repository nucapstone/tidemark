import type { MarkdownRenderer } from 'vitepress'

import { captionMark, citeMark, listMark, runMark } from './citing.ts'
import { embedDrawings, embedSandbox }              from './embedding.ts'
import { formulaMark }                              from './formula.ts'
import { glossaryMark }                             from './glossary.ts'
import { lengthMark }                               from './length.ts'
import { nameMark }                                 from './name.ts'
import { placeFigures, scrolledMark }               from './placing.ts'
import { joinMark, swatchMark }                     from './swatch.ts'
import { titleMark }                                from './titled.ts'
import { wholeMark }                                from './whole.ts'

/**
 * Every rule the site adds to VitePress's renderer, beginning with the formula
 * rule, which sets each formula a page writes between dollar signs with KaTeX,
 * as GitHub does, and paints each length inside one. Each other rule either
 * replaces how a single kind of token renders or walks the page as it is
 * parsed, and the glossary rule and the embedding rule each do both. A walk
 * registered after markdown-it's inline rules lands directly behind it, so the
 * name rule reads the text first, the length rule second, and the glossary
 * last. The swatch rule reads only code spans, which no other rule rewrites,
 * and the rule setting each table in a block that scrolls replaces only how a
 * table's opening and closing tags render.
 * The rule setting the parts of each definition in the list of sources, the
 * embedding rule's walk, the rule keeping a run whole, the rule marking each
 * shared key's row, the rule setting a drawing's caption, the rule holding each
 * run of citations together, the rule opening each entry in the list of sources
 * on its number, and the rule placing a drawing each join the end of the walk in
 * that order, so each reads the page after every word is marked, a definition is
 * parted before a run is kept whole across its names and its year, a caption's
 * sources are marked before the runs are held, the list of sources holds its
 * entries once the footnote plugin has gathered them, and a caption is set before
 * it moves with its drawing. The rule rendering a page the sandbox builds for one
 * visual as the sandbox's own page joins last, since it sets every other token
 * of that page aside.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function markdownRules(md: MarkdownRenderer): void {
  titleMark(md)
  formulaMark(md)
  citeMark(md)
  embedDrawings(md)
  glossaryMark(md)
  lengthMark(md)
  nameMark(md)
  swatchMark(md)
  scrolledMark(md)
  wholeMark(md)
  joinMark(md)
  captionMark(md)
  runMark(md)
  listMark(md)
  placeFigures(md)
  embedSandbox(md)
}

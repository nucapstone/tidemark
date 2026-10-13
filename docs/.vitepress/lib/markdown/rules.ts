import type { MarkdownRenderer } from 'vitepress'

import { citeMark }      from './citing.ts'
import { embedDrawings } from './embedding.ts'
import { formulaMark }   from './formula.ts'
import { glossaryMark }  from './glossary.ts'
import { lengthMark }    from './length.ts'
import { nameMark }      from './name.ts'
import { placeFigures }  from './placing.ts'
import { swatchMark }    from './swatch.ts'
import { wholeMark }     from './whole.ts'

/**
 * Every rule the site adds to VitePress's renderer, beginning with the formula
 * rule, which sets each formula a page writes between dollar signs with KaTeX,
 * as GitHub does, and paints each length inside one. Each other rule either
 * replaces how a single kind of token renders or walks the page as it is
 * parsed, and the glossary rule and the embedding rule each do both. A walk
 * registered after markdown-it's inline rules lands directly behind it, so the
 * name rule reads the text first, the length rule second, and the glossary
 * last. The swatch rule reads only code spans, which no other rule rewrites.
 * The embedding rule's walk, the rule keeping a run whole, and the rule placing
 * a drawing each join the end of the walk in that order, so each reads the
 * page after every word is marked.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function markdownRules(md: MarkdownRenderer): void {
  formulaMark(md)
  citeMark(md)
  embedDrawings(md)
  glossaryMark(md)
  lengthMark(md)
  nameMark(md)
  swatchMark(md)
  wholeMark(md)
  placeFigures(md)
}

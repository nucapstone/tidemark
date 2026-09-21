import type { MarkdownRenderer } from 'vitepress'

import { citeMark }      from './citing.ts'
import { embedDrawings } from './embedding.ts'
import { glossaryMark }  from './glossary.ts'
import { nameMark }      from './name.ts'
import { placeFigures }  from './placing.ts'

/**
 * Every rule the site adds to VitePress's renderer. Each one either replaces
 * how a single kind of token renders or walks the page as it is parsed, and
 * the glossary rule does both. The glossary registers its walk ahead of the
 * name rule's, so a word it explains is already a token of its own by the
 * time the name rule reads the same text.
 *
 * Args:
 *   md : The renderer VitePress builds for the site.
 */
export function markdownRules(md: MarkdownRenderer): void {
  citeMark(md)
  embedDrawings(md)
  glossaryMark(md)
  nameMark(md)
  placeFigures(md)
}

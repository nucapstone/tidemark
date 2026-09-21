import type { MarkdownRenderer } from 'vitepress'

import { citeMark }     from './citing.ts'
import { glossaryMark } from './glossary.ts'
import { nameMark }     from './name.ts'
import { placeFigures } from './placing.ts'

/**
 * Every rule the site adds to VitePress's renderer, in the order they run. The
 * glossary goes first so a word it explains is already a token of its own by
 * the time the name rule walks the same text.
 *
 * Args:
 *   md : The renderer VitePress builds for the site.
 */
export function markdownRules(md: MarkdownRenderer): void {
  citeMark(md)
  glossaryMark(md)
  nameMark(md)
  placeFigures(md)
}

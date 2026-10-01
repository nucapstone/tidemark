import markdownItKatex            from '@vscode/markdown-it-katex'
import type { MarkdownRenderer } from 'vitepress'

import { citeMark }      from './citing.ts'
import { embedDrawings } from './embedding.ts'
import { glossaryMark }  from './glossary.ts'
import { lengthMark }    from './length.ts'
import { nameMark }      from './name.ts'
import { placeFigures }  from './placing.ts'
import { swatchMark }    from './swatch.ts'
import { wholeMark }     from './whole.ts'

// The package ships CommonJS, so Node's loader, which reads the site's
// configuration, hands back its exports object where Vite hands back the plugin.
const katex = (markdownItKatex as unknown as { default?: typeof markdownItKatex }).default ?? markdownItKatex

/**
 * Every rule the site adds to VitePress's renderer, beginning with KaTeX, which
 * sets each formula a page writes between dollar signs as GitHub does. Each
 * other rule either replaces how a single kind of token renders or walks the
 * page as it is parsed, and the glossary rule does both. A walk registered after markdown-it's inline rules
 * lands directly behind it, so the name rule reads the text first, the length
 * rule second, and the glossary last. The swatch rule reads only code spans,
 * which no other rule rewrites. The rule keeping a run whole and the rule
 * placing a drawing each join the end of the walk, the drawing last, so each
 * reads the page after every word is marked.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function markdownRules(md: MarkdownRenderer): void {
  md.use(katex)
  citeMark(md)
  embedDrawings(md)
  glossaryMark(md)
  lengthMark(md)
  nameMark(md)
  swatchMark(md)
  wholeMark(md)
  placeFigures(md)
}

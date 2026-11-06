import markdownItKatex            from '@vscode/markdown-it-katex'
import type { MarkdownRenderer } from 'vitepress'

import { LENGTH_ORDER, tinted } from '../shared/drawing/letters.ts'
import type { Length }          from '../shared/drawing/paint.ts'

// The package ships CommonJS, so Node's loader, which reads the site's
// configuration, hands back its exports object where Vite hands back the plugin.
const katex = (markdownItKatex as unknown as { default?: typeof markdownItKatex }).default ?? markdownItKatex

const LETTER = new RegExp(
  `<span class="mord mathnormal"((?: style="[^"]*")?)>([${LENGTH_ORDER.join('')}])</span>`, 'gu'
)

/**
 * Writes the span KaTeX set for a length's letter again with that length's
 * class added, keeping the spacing KaTeX gave the letter.
 */
const tint = (_: string, style: string, length: Length): string =>
  `<span class="mord mathnormal ${tinted(length)}"${style}>${length}</span>`

/**
 * Sets each formula a page writes between dollar signs with KaTeX, inline or on
 * lines of its own, as GitHub sets the same Markdown, then paints each length
 * of `h + d = z` a formula sets in the color that length's letter takes among
 * words, adding the length's class to the span KaTeX writes for the letter, so
 * the letter keeps KaTeX's face. Each renderer KaTeX registers for a formula is
 * wrapped rather than replaced.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function formulaMark(md: MarkdownRenderer): void {
  md.use(katex)
  for (const rule of ['math_block', 'math_inline', 'math_inline_block'] as const) {
    const render = md.renderer.rules[rule]!
    md.renderer.rules[rule] = (...args) => render(...args).replace(LETTER, tint)
  }
}

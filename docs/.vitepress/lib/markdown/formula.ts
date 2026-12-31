import markdownItKatex from '@vscode/markdown-it-katex'
import type { MarkdownRenderer } from 'vitepress'

import { FORMULAS } from '../config/formulas.ts'
import { LENGTH_ORDER, tinted } from '../shared/drawing/letters.ts'
import type { Length } from '../shared/drawing/paint.ts'
import { htmlBlock } from './tokens.ts'

// The package ships CommonJS, so Node's loader, which reads the site's
// configuration, hands back its exports object where Vite hands back the plugin.
const katex = (markdownItKatex as unknown as { default?: typeof markdownItKatex }).default ?? markdownItKatex

/**
 * The tokens markdown-it writes for a formula, inline, on lines of its own, or
 * inline between double dollar signs.
 */
const RULES = ['math_block', 'math_inline', 'math_inline_block'] as const

/**
 * Whether a token of `type` sets a formula.
 */
const formula = (type: string): boolean => (RULES as readonly string[]).includes(type)

const LETTER = new RegExp(
  `<span class="mord mathnormal"((?: style="[^"]*")?)>([${LENGTH_ORDER.join('')}])</span>`,
  'gu'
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
 * wrapped rather than replaced. A page setting a formula imports `FORMULAS`,
 * which links KaTeX's sheet and holds the page until the sheet applies, so no
 * page loads the sheet without a formula to set.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function formulaMark(md: MarkdownRenderer): void {
  md.use(katex)
  md.core.ruler.push('tidemark-formulas', state => {
    if (state.tokens.some(token => formula(token.type) || token.children?.some(child => formula(child.type)))) {
      const page = JSON.stringify(state.env.relativePath ?? 'index.md')
      state.tokens.unshift(
        htmlBlock(state, `<script>\nimport formulas from '${FORMULAS}'\nawait formulas(${page})\n</script>\n`)
      )
    }
    return true
  })
  for (const rule of RULES) {
    const render = md.renderer.rules[rule]!
    md.renderer.rules[rule] = (...args) => render(...args).replaceAll(LETTER, tint)
  }
}

import type { MarkdownRenderer } from 'vitepress'

import { LETTER_TAG, lettered } from '../shared/letters.ts'
import { isLength }             from '../shared/paint.ts'
import * as tokens              from './tokens.ts'

const JOINING = new RegExp(tokens.JOINER, 'u')

/**
 * Whether the italic opening at `index` is part of a longer word, since an
 * asterisk may open and close an italic inside one, as `a*h*b` does.
 */
function inWord(children: readonly tokens.Piece[], index: number): boolean {
  const [before, after] = [children[index - 1], children[index + 3]]
  return before?.type === 'text' && JOINING.test(before.content.at(-1) ?? '')
    || after?.type === 'text' && JOINING.test(after.content.at(0) ?? '')
}

/**
 * Sets each length of `z = h + d` a page writes as a lone italic letter, such
 * as `*h*`, in the face the drawings give that length and the text step of its
 * color, which VitePress runs over every page as it renders. The letter becomes
 * the `var` element HTML keeps for a symbol standing for a quantity, whereas a
 * letter inside code, a heading, or a longer word stays as the page wrote it.
 *
 * Args:
 *   md: The renderer VitePress builds for the site.
 */
export function lengthMark(md: MarkdownRenderer): void {
  md.core.ruler.after('inline', 'tidemark-length', state => {
    tokens.bodyInlines(state, children => {
      for (const [index, open] of children.entries()) {
        const [letter, close] = children.slice(index + 1, index + 3)
        if (open.type !== 'em_open' || close?.type !== 'em_close' || inWord(children, index)) continue
        if (letter?.type !== 'text' || !isLength(letter.content)) continue
        open.attrSet('class', lettered(letter.content))
        for (const piece of [open, close]) piece.tag = LETTER_TAG
      }
      return children
    })
    return true
  })
}

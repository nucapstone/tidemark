import type { VNode } from 'vue'

import { coded } from './coded.ts'

/**
 * A line whose backticks mark code, as a docstring or a step's box writes it,
 * set as text beside a code element for each marked span, each in the classes
 * `code` names where the widget sets its code apart from the page's.
 */
export const inline = (line: string, code?: string): (VNode | string)[] =>
  coded(line).map(piece => piece.code ? <code class={code}>{piece.text}</code> : piece.text)

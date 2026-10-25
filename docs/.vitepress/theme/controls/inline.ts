import { type VNode, h } from 'vue'

import { coded } from '../../lib/shared/common/coded.ts'

/**
 * A line whose backticks mark code, as a docstring or a step's box writes it,
 * set as text beside a code element for each marked span.
 */
export const inline = (line: string): (VNode | string)[] =>
  coded(line).map(piece => piece.code ? h('code', {}, piece.text) : piece.text)

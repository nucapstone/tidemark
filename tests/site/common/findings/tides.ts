import type { VueWrapper } from '@vue/test-utils'

/**
 * The words a figure's drawing sets as the part `part`.
 */
export const wordsOf = (widget: VueWrapper, part: string): string[] =>
  widget.findAll(`[data-part=${part}]`).map(each => each.text())

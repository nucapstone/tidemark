import type { VueWrapper } from '@vue/test-utils'

import * as tides from '../../../../docs/.vitepress/lib/shared/findings/tides.ts'

/**
 * Each tile a key naming every constituent sets, its name and what raises
 * it with its period.
 */
export const NAMED = tides.CONSTITUENTS.map(name => [name, tides.describedOf(name)])

/**
 * Each tile of a figure's key as a reader reads it, the name over the words
 * beneath it.
 */
export const tilesIn = (widget: VueWrapper): string[][] =>
  widget.findAll('.tm-key-tile').map(tile => [tile.find('.tm-key-head').text(), tile.find('.tm-key-told').text()])

/**
 * The words a figure's drawing sets as the part `part`.
 */
export const wordsOf = (widget: VueWrapper, part: string): string[] => widget.findAll(`[data-part=${part}]`).map(each => each.text())

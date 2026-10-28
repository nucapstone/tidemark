/**
 * What every slide on the page draws from, declared once for the page: the
 * site's title as a symbol, each of its parts painted from a custom property
 * a slide sets for its scheme, and the steps filter the half swaths are drawn
 * through.
 */
import title from '../../../assets/title.svg?raw'

import { drawnIn, inserted } from '../../../.vitepress/lib/shared/drawing/svg.ts'
import { stepsFilter }       from '../../../.vitepress/lib/shared/schedule/network.ts'

/**
 * The id the title's symbol goes under.
 */
export const TITLE = 'tk-title'

/**
 * Declares the title and the steps filter in a drawing of its own at the end
 * of `body`.
 */
export function define(body: HTMLElement): void {
  const { inked, viewBox } = drawnIn(title)
  const painted            = inked.replaceAll(/class="(\w)"/gu, 'fill="var(--tk-title-$1)"')
  const symbol             = `<symbol id="${TITLE}" viewBox="${viewBox}">${painted}</symbol>`
  const defs               = `<defs>${symbol}${stepsFilter()}</defs>`
  inserted(`<svg class="tk-defs" aria-hidden="true" width="0" height="0">${defs}</svg>`, body)
}

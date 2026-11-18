import { type Component, type FunctionalComponent, h } from 'vue'

import heights                   from '../../../lib/rendered/still-heights.html?raw'
import residuals                 from '../../../lib/rendered/still-residuals.html?raw'
import type { Stilled, Widgets } from './previews.tsx'

/**
 * A widget's still, the markup `markup` the widget draws at 640 px with its
 * own figures, written by `mise draw`, which reads no data and runs no script.
 */
const still = (markup: string): Component => {
  const drawn: FunctionalComponent = () => h('div', { class: 'contents', innerHTML: markup })
  return drawn
}

/**
 * The previews' widgets drawn as stills, each by the name a step gives it.
 */
export const STILLS: Pick<Widgets, Stilled> = { heights: still(heights), residuals: still(residuals) }

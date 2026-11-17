import { type Component, defineAsyncComponent } from 'vue'

import type { Widgets } from '../reproduce/previews.tsx'

/**
 * The still of the widget `name` names, loaded with the others when the
 * first preview draws one.
 */
const still = (name: keyof Widgets): Component =>
  defineAsyncComponent(async () => (await import('../reproduce/stills.tsx')).STILLS[name])

/**
 * The residuals figure, loaded apart from the page holding it, since it
 * carries every gauge's summary of its residuals.
 */
export const GaugeResiduals = defineAsyncComponent(async () =>
  (await import('../residuals/residuals.tsx')).GaugeResiduals)
/**
 * One pass reduced to one height, loaded apart from the page holding it,
 * since it carries every sample of the pass it draws.
 */
export const PassHeights = defineAsyncComponent(async () =>
  (await import('../heights/heights.tsx')).PassHeights)
/**
 * The walkthrough from an empty machine to a replayed release, loaded apart
 * from the Reproduce overview holding it.
 */
export const Walkthrough = defineAsyncComponent(async () =>
  (await import('../reproduce/walkthrough.tsx')).Walkthrough)
/**
 * The stills the walkthrough's previews draw of their widgets, each by the
 * name its step gives it, loaded together apart from the walkthrough, since
 * they carry each widget's markup.
 */
export const STILLS: Widgets = {
  heights   : still('heights'),
  residuals : still('residuals'),
  shelf     : still('shelf')
}

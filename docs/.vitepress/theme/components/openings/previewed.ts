import { type Component, defineAsyncComponent } from 'vue'

import type { Stilled, Widgets } from '../reproduce/previews.tsx'

/**
 * The still of the widget `name` names, loaded with the others when the
 * first preview draws one.
 */
const still = (name: Stilled): Component =>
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
 * One pass's climb from the ellipsoid to NAVD 88, loaded apart from the page
 * holding it, since it carries every pass at every gauge.
 */
export const PassClimb = defineAsyncComponent(async () =>
  (await import('../heights/climb.tsx')).PassClimb)
/**
 * The walkthrough from an empty machine to a replayed release, loaded apart
 * from the Reproduce overview holding it.
 */
export const Walkthrough = defineAsyncComponent(async () =>
  (await import('../reproduce/walkthrough.tsx')).Walkthrough)
/**
 * The widgets the walkthrough's previews draw, each by the name its step gives
 * it: the stills, loaded together apart from the walkthrough, since they carry
 * each widget's markup, and the Data overview's clone, loaded apart from the
 * page holding it, which the replay's seed fills as it unpacks.
 */
export const PREVIEWS: Widgets = {
  heights   : still('heights'),
  residuals : still('residuals'),
  shelf     : defineAsyncComponent(async () => (await import('../data/shelf.tsx')).Shelf)
}

import { defineAsyncComponent } from 'vue'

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
 * The Data overview's clone, loaded apart from the page holding it, since it
 * draws every place a fetch fills.
 */
const Shelf = defineAsyncComponent(async () =>
  (await import('../data/shelf.tsx')).Shelf)
/**
 * The walkthrough from an empty machine to a replayed release, loaded apart
 * from the Reproduce overview holding it.
 */
export const Walkthrough = defineAsyncComponent(async () =>
  (await import('../reproduce/walkthrough.tsx')).Walkthrough)
/**
 * The widgets the walkthrough's previews draw live, each by the name its step
 * gives it.
 */
export const WIDGETS = { heights: PassHeights, residuals: GaugeResiduals, shelf: Shelf }

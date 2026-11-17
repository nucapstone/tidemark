import { defineAsyncComponent } from 'vue'

/**
 * The analysis graph, loaded apart from the page holding it, since its layout
 * carries dagre.
 */
export const AnalysisGraph = defineAsyncComponent(async () =>
  (await import('../analysis/graph.tsx')).AnalysisGraph)
/**
 * Two Ways to Establish z, loaded apart from the page holding it, since it
 * draws and rigs the measurement chain.
 */
export const EstablishZ = defineAsyncComponent(async () =>
  (await import('../network/establish.tsx')).EstablishZ)
/**
 * First Soundings, loaded apart from the front page's own sections, since its
 * window holds the features of four other pages.
 */
export const FirstSoundings = defineAsyncComponent(async () =>
  (await import('../front/first-soundings/first-soundings.tsx')).FirstSoundings)
/**
 * The residuals figure, loaded apart from the page holding it, since it
 * carries every gauge's summary of its residuals.
 */
export const GaugeResiduals = defineAsyncComponent(async () =>
  (await import('../residuals/residuals.tsx')).GaugeResiduals)
/**
 * The install's terminal, loaded apart from the page holding it, since it
 * carries every line the install prints.
 */
export const InstallTerminal = defineAsyncComponent(async () =>
  (await import('../install/terminal.tsx')).InstallTerminal)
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

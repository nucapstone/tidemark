import { defineAsyncComponent } from 'vue'

/**
 * The analysis graph, loaded apart from the page holding it, since it lays out
 * every step and the process each opens into.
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
 * The install's terminal, loaded apart from the page holding it, since it
 * carries every line the install prints.
 */
export const InstallTerminal = defineAsyncComponent(async () =>
  (await import('../install/terminal.tsx')).InstallTerminal)
/**
 * One pass as each product the fetch keeps holds it, loaded apart from the page
 * holding it, since it carries every sample it draws.
 */
export const PassesKept = defineAsyncComponent(async () =>
  (await import('../swot/products/products.tsx')).PassesKept)
/**
 * The recorded talk, loaded apart from the page holding it, since it draws each
 * slide of the talk from the talk's own modules.
 */
export const RecordedTalk = defineAsyncComponent(async () => (await import('../talk/talk.tsx')).RecordedTalk)

import { defineAsyncComponent } from 'vue'

/**
 * The findings figure of one gauge pass by pass, loaded apart from the page
 * holding it, since it carries every pass at every gauge.
 */
export const GaugeTraces = defineAsyncComponent(async () =>
  (await import('../findings/gauge.tsx')).GaugeTraces)
/**
 * The findings figure of one pass across the gauges, loaded apart from the
 * page holding it, since it carries every pass at every gauge.
 */
export const PassAcross = defineAsyncComponent(async () =>
  (await import('../findings/crossing.tsx')).PassAcross)
/**
 * The findings figure of the spread by condition, loaded apart from the page
 * holding it, since it carries every bin `tidemark measure` ships.
 */
export const SpreadPanels = defineAsyncComponent(async () =>
  (await import('../findings/spreads.tsx')).SpreadPanels)

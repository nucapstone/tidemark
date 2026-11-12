import { defineAsyncComponent } from 'vue'

/**
 * The findings figure of one pass across the gauges, loaded apart from the
 * page holding it, since it carries every pass at every gauge.
 */
export const PassAcross = defineAsyncComponent(async () =>
  (await import('../findings/crossing.tsx')).PassAcross)
/**
 * The findings figure of one gauge pass by pass, loaded apart from the page
 * holding it, since it carries every pass at every gauge.
 */
export const GaugeGrouped = defineAsyncComponent(async () =>
  (await import('../findings/gauge.tsx')).GaugeGrouped)
/**
 * The offsets page's filter picking the gauge and the pass every figure on
 * the page shows, loaded apart from the page holding it, since it carries
 * every pass at every gauge.
 */
export const PageFilter = defineAsyncComponent(async () =>
  (await import('../findings/filter.tsx')).PageFilter)
/**
 * The findings figure tracing one pass from the ellipsoid to its residual,
 * loaded apart from the page holding it, since it carries every pass at
 * every gauge.
 */
export const PassTelescope = defineAsyncComponent(async () =>
  (await import('../findings/pass.tsx')).PassTelescope)
/**
 * The findings figure of the spread by condition, loaded apart from the page
 * holding it, since it carries every bin `tidemark measure` ships.
 */
export const SpreadPanels = defineAsyncComponent(async () =>
  (await import('../findings/spreads.tsx')).SpreadPanels)

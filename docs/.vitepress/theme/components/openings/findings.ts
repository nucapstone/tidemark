import { defineAsyncComponent } from 'vue'

/**
 * The findings figure of the brook's level hour by hour against the harbor's,
 * loaded apart from the page holding it, since it carries every hour at the
 * brook.
 */
export const BrookAgainstHarbor = defineAsyncComponent(async () =>
  (await import('../neighbors/brook.tsx')).BrookAgainstHarbor)
/**
 * The findings figure of the jump across each known change, loaded apart from
 * the page holding it, since it carries every jump `tidemark measure` ships.
 */
export const ChangeJumps = defineAsyncComponent(async () =>
  (await import('../findings/jumps.tsx')).ChangeJumps)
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
/**
 * The findings figure of the four large target biases grouped by their cause,
 * loaded apart from the page holding it, since it carries each gauge's level
 * beside its neighbor's.
 */
export const TwoCauses = defineAsyncComponent(async () =>
  (await import('../neighbors/causes.tsx')).TwoCauses)

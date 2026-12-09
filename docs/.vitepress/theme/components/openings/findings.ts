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
 * Coverage's figure of where each gauge sits across each pass, loaded apart
 * from the page holding it, since it carries every pass at every place.
 */
export const PassLanes = defineAsyncComponent(async () =>
  (await import('../findings/lanes.tsx')).PassLanes)
/**
 * A Findings page's filter at the window's corner over every gauge holding a
 * pass, loaded apart from the page holding it, since it carries every pass
 * at every gauge.
 */
export const PageFilter = defineAsyncComponent(async () =>
  (await import('../findings/filter.tsx')).PageFilter)
/**
 * Coverage's filter at the window's corner over every place a pass reaches,
 * loaded apart from the page holding it beside the figure sharing its places.
 */
export const LanesFilter = defineAsyncComponent(async () =>
  (await import('../findings/reached.tsx')).LanesFilter)
/**
 * Coverage's figure of where the looks due at the gauges go, loaded apart
 * from the page holding it, since it carries every look at every gauge.
 */
export const LooksKept = defineAsyncComponent(async () =>
  (await import('../findings/looks.tsx')).LooksKept)
/**
 * The page of corrections tried, loaded apart from the page holding it, since
 * it carries every correction and the studies that prompted it.
 */
export const CorrectionsFilter = defineAsyncComponent(async () =>
  (await import('../findings/corrections.tsx')).Corrections)
/**
 * Coverage's figure of the looks held through the cycles, loaded apart from
 * the page holding it, since it carries every gauge's part in every cycle.
 */
export const CycleSlots = defineAsyncComponent(async () =>
  (await import('../findings/cycles.tsx')).CycleSlots)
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
 * The findings figure of Portland's tide at each pass beside the passes'
 * residuals, loaded apart from the page holding it, since it carries every
 * pass at Portland.
 */
export const PortlandPasses = defineAsyncComponent(async () =>
  (await import('../findings/portland.tsx')).PortlandPasses)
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
/**
 * The findings figure of each gauge's spread, screen move, and datum on the
 * coast, loaded apart from the page holding it, since it carries every pass
 * at every gauge.
 */
export const SpreadRings = defineAsyncComponent(async () =>
  (await import('../findings/rings.tsx')).SpreadRings)
/**
 * The findings figure of the four large target biases grouped by their cause,
 * loaded apart from the page holding it, since it carries each gauge's level
 * beside its neighbor's.
 */
export const TwoCauses = defineAsyncComponent(async () =>
  (await import('../neighbors/causes.tsx')).TwoCauses)
/**
 * The tide page's figure of each constituent's departure from NOAA against
 * the record's length, loaded apart from the page holding it.
 */
export const ShortRecords = defineAsyncComponent(async () =>
  (await import('../findings/short.tsx')).ShortRecords)
/**
 * The tide page's figure of the miss across each hidden gap, loaded apart
 * from the page holding it.
 */
export const GapMiss = defineAsyncComponent(async () =>
  (await import('../findings/gaps.tsx')).GapMiss)
/**
 * The tide page's figure of the fit less NOAA at each station, loaded apart
 * from the page holding it.
 */
export const NoaaCheck = defineAsyncComponent(async () =>
  (await import('../findings/check.tsx')).NoaaCheck)
/**
 * The statistics figure of every gauge's passes piled into a ridge, loaded
 * apart from the page holding it, since it carries every pass at every gauge.
 */
export const GaugeRidges = defineAsyncComponent(async () =>
  (await import('../findings/ridges.tsx')).Ridges)

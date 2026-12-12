import { defineAsyncComponent } from 'vue'

import { drawnLater } from './later.ts'

/**
 * The pair of panels closing the account of the height from orbit, loaded
 * only on the network page, the one page that sets them.
 */
export const Anchors = drawnLater(async () => (await import('../network/anchors.tsx')).anchors)
/**
 * The survey's wait beside the satellite's repeat, loaded only on the network
 * page, as each of that page's drawings of the two networks is.
 */
export const Cadence = drawnLater(async () => (await import('../network/ways.tsx')).cadence)
/**
 * How far SWOT departs from each gauge, loaded only on the network page, since
 * it carries every pass at every gauge and the coastline.
 */
export const ElevationsCompared = defineAsyncComponent(async () =>
  (await import('../comparison/comparison.tsx')).ElevationsCompared)
/**
 * The sum of the three lengths behind a gauge's elevation, loaded only on the
 * network page, as each of that page's drawings of the two networks is.
 */
export const Identity = drawnLater(async () => (await import('../network/ways.tsx')).identity)
/**
 * The forecast's zero and the gauge's at the table nearest the gauge picked,
 * loaded only on the network page, since it sums a year of each table's tide.
 */
export const TwoDatums = defineAsyncComponent(async () => (await import('../network/datums.tsx')).TwoDatums)

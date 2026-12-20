/**
 * Slide 6's recording: where each beat opens, and the second each word the
 * motions follow is spoken, 0.1 s early as the beats are cued.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 12.12, 16.78, 26.68], total: 36.66 }

export const SAID = {
  covers: 14.34,
  fresh: 32.4,
  gap: 12.12,
  hold: 20.46,
  kennebec: 9.04,
  looks: 16.78,
  neracoos: 26.68,
  noaa: 29.64,
  several: 7.26,
  swaths: 3.66,
  swot: 0.3,
  twentyOne: 1.7,
  usgs: 30.96
} as const

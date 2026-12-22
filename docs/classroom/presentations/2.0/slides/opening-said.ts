/**
 * Slide 1's recording: where each beat opens, and the second each word the
 * motions follow is spoken, 0.1 s early as the beats are cued. The total runs
 * 0.9 s past the last word, while the closing quote mark settles.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 8.87, 17.41], total: 29.41 }

/**
 * `quote` holds the second each word of the question arrives, in the order the
 * slide writes them, where "SWOT" is spoken ahead of "could".
 */
export const SAID = {
  baranes  : 10.11,
  emma     : 4.69,
  gauges   : 15.13,
  james    : 7.23,
  kaylee   : 6.03,
  lowcost  : 14.35,
  question : 16.61,
  quote    : [25.35, 25.41, 25.63, 25.91, 26.13, 26.43, 26.73, 27.13, 27.29, 27.61, 27.83, 27.95, 28.13],
  tidemark : 3.03,
  whether  : 17.41
} as const

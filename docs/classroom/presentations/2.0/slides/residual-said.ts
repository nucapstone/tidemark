/**
 * Slide 7's recording: where each beat opens, and the second on that clock at
 * which each word's motion begins. The clock runs at the recording's pace from
 * the start of the slide's chapter, and a word's motion leads its sound by a
 * tenth of a second.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 9, 15.71, 31.66, 38.18], total: 45.6 }

export const SAID = {
  coastline: 7.22,
  each: 0.37,
  ellipsoid: 17.92,
  five: 4.94,
  gauges: 32.35,
  geoid: 25.43,
  land: 27.79,
  mean: 14.79,
  median: 8.98,
  north: 23.07,
  offset: 39.06,
  residual: 35.11,
  residuals: 39.91,
  spread: 41.3,
  stray: 11.83,
  thats: 29.29,
  thousands: 1.46,
  within: 4.46
} as const

/**
 * The second on that clock the record's beat moves from, 50 ms ahead of where
 * the beat opens.
 */
export const RECORDED = RECORDING.starts[4]! - 0.05

/**
 * Slide 7's recording: where each beat opens, and the second on that clock at
 * which each word's motion begins.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 8.66, 15.37, 32.32, 39.28], total: 46.86 }

export const SAID = {
  coastline: 6.9,
  ellipsoid: 17.75,
  five: 4.62,
  gauges: 33.1,
  geoid: 25.76,
  land: 28.26,
  mean: 14.48,
  median: 8.66,
  north: 23.24,
  offset: 40.14,
  residual: 35.86,
  residuals: 41.06,
  spread: 42.38,
  stray: 11.52,
  thats: 29.85,
  thousands: 1.124,
  within: 4.14
} as const

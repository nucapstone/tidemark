/**
 * Slide 8's recording: where each beat opens, and the second each word the
 * motions follow is spoken, 0.1 s early as the beats are cued.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 19.3, 22.06, 36.8], total: 45.12 }

export const SAID = {
  anchors: 8.28,
  biased: 5.04,
  each: 24.64,
  established: 12.26,
  every: 38.39,
  from: 4.6,
  hundred: 26.38,
  median: 1.54,
  medianClaim: 21.16,
  misplaced: 3.82,
  offset: 13.7,
  passes: 0.58,
  satellite: 5.3,
  spreads: 27.79,
  steady: 33.5,
  those: 36.8,
  three: 19.3,
  within: 22.88
} as const

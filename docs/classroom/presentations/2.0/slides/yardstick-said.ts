/**
 * Slide 8's recording: where each beat opens, counted from the second its
 * first beat begins, and the second of the take each word the motions follow
 * is spoken, 0.1 s early as the beats are cued.
 */
import type { Recording } from './timeline.ts'

/**
 * The spans of the take the recording leaves out, each as the second of the
 * take it starts at and its length.
 */
const CUTS = [
  [6.2, 0.06],
  [14.5, 0.25],
  [21.6, 0.03],
  [31.9, 0.205],
  [36.2, 0.23]
] as const

/**
 * How far the take runs ahead of the recording as the first beat begins.
 */
const LEAD = 0.04

export const RECORDING: Recording = { starts: [0, 18.95, 21.69, 35.98], total: 44.19 }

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

/**
 * The second of the take the recording plays at its own second `recorded`,
 * jumping each span it leaves out.
 */
export const takeAt = (recorded: number): number =>
  CUTS.reduce((at, [from, length]) => (at < from ? at : at + length), recorded + LEAD)

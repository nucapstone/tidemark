/**
 * Slide 3's recording: where each beat opens, and the second each word's
 * motions are timed from, counted from the second the voice starts and, for
 * most, a few frames ahead of the word itself.
 */
import type { Recording } from './timeline.ts'

/**
 * The seconds the change into the slide ends before the voice starts.
 */
export const LEAD = 0.08

export const RECORDING: Recording = { starts: [0, 6.61, 13.43, 16.48, 22.23], total: 27.56 }

export const SAID = {
  bar: 26.33,
  crosses: 17.02,
  d: 5.82,
  distance: 4.18,
  down: 2.28,
  equals: 21.025,
  five: 24.715,
  h: 15.73,
  navd: 9.737,
  our: 26.17,
  pier: 1.833,
  plus: 20.48,
  survey: 11.34,
  swot: 13.38,
  within: 24.38,
  z: 12.29,
  zAgain: 21.48
} as const

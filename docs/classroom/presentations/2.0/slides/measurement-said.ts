/**
 * Slide 3's recording: where each beat opens, and the second each word its
 * motions follow is spoken, from the second the voice starts.
 */
import type { Recording } from './timeline.ts'

/**
 * The seconds the change into the slide ends before the voice starts.
 */
export const LEAD = 0.08

export const RECORDING: Recording = { starts: [0, 6.61, 13.43, 16.48, 22.23], total: 27.56 }

export const SAID = {
  bar: 26.39,
  crosses: 17.02,
  d: 5.82,
  distance: 4.23,
  down: 2.35,
  equals: 21.1,
  five: 24.78,
  h: 15.73,
  navd: 9.82,
  our: 26.23,
  pier: 1.9,
  plus: 20.55,
  survey: 11.39,
  swot: 13.38,
  within: 24.43,
  z: 12.29,
  zAgain: 21.48
} as const

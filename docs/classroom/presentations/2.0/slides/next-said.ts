/**
 * Slide 12's recording, in seconds of the edited talk counted from the slide's
 * first word at 493.52: where each beat opens, and the second at which the
 * motions each word cues begin, 0.1 s early as the beats are cued. Each beat
 * spans exactly its stretch of the talk, which plays the slide at the
 * recording's own pace.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 8.43, 35.57, 60.33], total: 65.83 }

export const SAID = {
  add: 47.89,
  agency: 31.95,
  any: 6.19,
  compare: 44.49,
  crosses: 21.92,
  error: 3.88,
  kennebec: 60.53,
  leave: 36.58,
  pass: 11.13,
  same: 7.63,
  split: 52.02,
  tell: 3.28,
  together: 11.37,
  two: 16.99,
  unknown: 13.65,
  which: 27.08
} as const

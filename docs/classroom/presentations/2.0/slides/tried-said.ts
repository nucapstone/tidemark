/**
 * Slide 11's recording, in seconds of the edited talk counted from the slide's
 * first word at 438.61: where each beat opens, and the second at which the
 * motions each word cues begin. Each beat spans exactly its stretch of the
 * talk, which plays the slide at the recording's own pace, and the last one
 * runs on to the next slide, 0.32 s past the last word.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 3, 14.88, 35.46, 46.13], total: 52.7 }

export const SAID = {
  anchors: 35.91,
  average: 44.64,
  away: 44.88,
  bar: 46.57,
  blewitt: 14.8,
  every: 46.07,
  fixed: 6.45,
  five: 35.65,
  harbor: 34.02,
  jumps: 23.65,
  n16: 11.3,
  n27: 2.93,
  n4: 5,
  n7: 28.94,
  p08: 38.78,
  partner: 31.38,
  rise: 18.19,
  seavey: 10.22,
  shares: 42.98,
  shrink: 0.88,
  six: 19.69,
  worse: 27.82
} as const

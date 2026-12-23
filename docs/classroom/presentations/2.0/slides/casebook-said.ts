/**
 * Slide 10's recording, in seconds of the edited talk counted from the slide's
 * first word at 384.4: where each beat opens, and the second at which the
 * motions each word cues begin. Each beat spans exactly its stretch of the
 * talk, which plays the slide at the recording's own pace, and the last one
 * runs on through the slide's 0.29 s of rest, until the change into slide 11
 * begins at 436.21. The sheets for Stonington, Jonesport, and Stonington again
 * turn just before their beats open.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 3.57, 17.01, 27.63, 35.81, 41.53], total: 51.81 }

export const SAID = {
  after: 11.91,
  again: 41.42,
  bar: 10.37,
  dropped: 17.43,
  even: 46.12,
  flag: 49.28,
  four: 0.24,
  gauge: 28.69,
  harbor: 32.62,
  jonesport: 16.92,
  jump: 25.45,
  lindsey: 27.65,
  main: 30.73,
  matches: 13.83,
  n73: 7.52,
  n80: 6.89,
  october: 19.3,
  processing: 35.82,
  published: 5.79,
  rated: 44.54,
  reason: 21.97,
  same: 26.28,
  sees: 33.33,
  sits: 28.9,
  sixteen: 39.68,
  steady: 11.22,
  stonington: 3.55,
  swot: 2.34,
  turned: 1.12
} as const

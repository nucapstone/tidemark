/**
 * Slide 10's recording: where each beat opens, and the second each word the
 * motions follow is spoken, 0.1 s early as the beats are cued. Within the
 * second beat, the cues stand where the talk's video draws their motions, and
 * the turns to Jonesport and back to Stonington stand just before their beats
 * open, as the video draws them.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 3.62, 17.82, 28.96, 37.16, 43.18], total: 54.34 }

export const SAID = {
  after: 12.43,
  again: 43.1,
  bar: 10.8,
  dropped: 18.34,
  even: 47.98,
  flag: 51.14,
  four: 0.24,
  gauge: 30.02,
  harbor: 34,
  jonesport: 17.74,
  jump: 26.68,
  lindsey: 28.96,
  main: 32.06,
  matches: 14.46,
  n73: 7.79,
  n80: 7.13,
  october: 20.2,
  processing: 37.16,
  published: 5.97,
  rated: 46.2,
  reason: 22.78,
  same: 27.52,
  sees: 34.62,
  sits: 30.22,
  sixteen: 41.17,
  steady: 11.75,
  stonington: 3.62,
  swot: 2.34,
  turned: 1.12
} as const

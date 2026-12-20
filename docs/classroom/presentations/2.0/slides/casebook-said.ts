/**
 * Slide 10's recording: where each beat opens, and the second each word the
 * motions follow is spoken, 0.1 s early as the beats are cued.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 3.62, 17.82, 28.96, 37.16, 43.18], total: 54.34 }

export const SAID = {
  after: 12.22,
  again: 43.18,
  bar: 10.38,
  dropped: 18.34,
  even: 47.98,
  flag: 51.14,
  four: 0.24,
  gauge: 30.02,
  harbor: 33.88,
  jonesport: 17.82,
  jump: 26.68,
  lindsey: 28.96,
  main: 32.06,
  matches: 14.3,
  n73: 7.58,
  n80: 6.92,
  october: 20.2,
  processing: 37.16,
  published: 5.86,
  rated: 46.2,
  reason: 22.78,
  same: 27.52,
  sees: 34.62,
  sits: 30.22,
  sixteen: 41.17,
  steady: 11.54,
  stonington: 3.62,
  swot: 2.34,
  turned: 1.12
} as const

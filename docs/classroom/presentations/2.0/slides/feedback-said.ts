/**
 * Slide 5's recording: where each beat opens, and the second each word the
 * motions follow is spoken, 0.1 s early as the beats are cued. The seconds are
 * the edited recording's, counted from the slide's first word, so a motion
 * lands on its word on either side of each cut pause.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 20.1, 30.21, 43.03], total: 49.55 }

export const SAID = {
  back: 44.22,
  base: 33.87,
  datums: 18.08,
  either: 9.25,
  kenn: 26.82,
  km: 23.43,
  leave: 25.31,
  less: 39.71,
  lower: 42.96,
  map: 28.61,
  noaa: 13.9,
  nov: 30.36,
  pier: 22.43,
  port: 19.97,
  pub: 12.35,
  rt: 37.84,
  swot: 10.49,
  truth: 15.76,
  trust: 36.19,
  usgs: 14.69,
  cover: 27.87
} as const

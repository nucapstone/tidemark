/**
 * Slide 5's recording: where each beat opens, and the second each word the
 * motions follow is spoken, 0.1 s early as the beats are cued.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 20.98, 31.88, 45.6], total: 52.42 }

export const SAID = {
  back: 46.76,
  base: 35.76,
  datums: 18.9,
  either: 9.84,
  kenn: 27.96,
  km: 24.3,
  leave: 26.5,
  less: 42.28,
  lower: 45.5,
  map: 29.9,
  noaa: 14.74,
  nov: 32.08,
  pier: 23.3,
  port: 20.88,
  pub: 13.16,
  rt: 40.36,
  swot: 11.3,
  truth: 16.58,
  trust: 38.38,
  usgs: 15.54,
  cover: 29.16
} as const

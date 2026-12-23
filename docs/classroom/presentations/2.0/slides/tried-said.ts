/**
 * Slide 11's recording: where each beat opens, and the second each word the
 * motions follow is spoken, 0.1 s early as the beats are cued.
 */
import { RECORDING as TALK } from '../../../../.vitepress/lib/shared/talk/recorded.ts'
import * as time from './timeline.ts'

export const RECORDING: time.Recording = { starts: [0, 3.2, 15.57, 37.54, 48.5], total: 54.9 }

export const SAID = {
  anchors: 37.98,
  average: 46.86,
  away: 47.1,
  bar: 48.98,
  blewitt: 15.57,
  every: 48.5,
  fixed: 6.8,
  five: 37.72,
  harbor: 35.78,
  jumps: 24.7,
  n16: 11.89,
  n27: 3.2,
  n4: 5.25,
  n7: 30.5,
  p08: 40.96,
  partner: 33.21,
  rise: 18.96,
  seavey: 10.6,
  shares: 45.2,
  shrink: 0.88,
  six: 20.56,
  worse: 29.18
} as const

/**
 * The seconds the voice has played once the slide's clock reads `now`.
 */
export const heard = time.paced(TALK.slides[10]!, RECORDING, TALK.voices![10]!)

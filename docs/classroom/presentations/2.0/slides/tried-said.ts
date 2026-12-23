/**
 * Slide 11's recording: where each beat opens, and the second on that clock at
 * which the video starts each motion, at or near the word it follows.
 */
import { RECORDING as TALK } from '../../../../.vitepress/lib/shared/talk/recorded.ts'
import * as time from './timeline.ts'

export const RECORDING: time.Recording = { starts: [0, 3.2, 15.57, 37.54, 48.5], total: 54.9 }

export const SAID = {
  anchors: 37.98,
  average: 46.86,
  away: 47.22,
  bar: 48.98,
  blewitt: 15.37,
  every: 48.5,
  fixed: 6.8,
  five: 37.72,
  harbor: 35.9,
  jumps: 24.7,
  n16: 11.82,
  n27: 3.17,
  n4: 5.29,
  n7: 30.55,
  p08: 40.96,
  partner: 33.21,
  rise: 18.96,
  seavey: 10.75,
  shares: 45.26,
  shrink: 0.94,
  six: 20.56,
  worse: 29.18
} as const

/**
 * The seconds the voice has played once the slide's clock reads `now`.
 */
export const heard = time.paced(TALK.slides[10]!, RECORDING, TALK.voices![10]!)

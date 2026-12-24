/**
 * Slide 9's recording, in seconds of the edited talk counted from the slide's
 * first word at 330.57: where each beat opens, and the second at which the
 * motions each word cues begin. Each beat spans exactly its stretch of the
 * talk, which plays the slide at the recording's own pace, and the last one
 * runs on through the slide's 0.9 s of rest.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 16.68, 19.27, 24.28, 45.61], total: 51.52 }

export const SAID = {
  bath: 30.33,
  boothbay: 41.95,
  closer: 50.03,
  eight: 19.58,
  fore: 35.01,
  four: 46.363,
  machias: 28.79,
  median: 21.76,
  nine: 25.05,
  off: 9.4,
  radar: 36.47,
  seventeen: 0.88,
  spread: 21.09,
  ten: 16.62
} as const

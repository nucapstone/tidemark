/**
 * Slide 13 starts each beat and motion 0.1 s ahead of its word, in the
 * seconds of the take it was drawn to. The recording runs at the take's
 * pace from the second its voice starts, less the part of the pause after
 * “datum” that it cuts, and holds another 56 frames at 60 a second past the
 * last word, until the outro takes over. “Thank you.” starts at the second the
 * video draws it rather than 0.1 s ahead of a word.
 */
import type * as time from './timeline.ts'

// Where on the slide's clock the recording cuts its pause, and the seconds it drops.
export const CUT = { at: 9.3, length: 0.38 } as const
// The seconds by which the video's frames run ahead of the recording's times on this slide.
export const LEAD = 1 / 300
export const SAID = {
  baranes: 26.58,
  command: 16.98,
  datum: 8.68,
  findings: 18.38,
  gauges: 2.79,
  half: 2.29,
  question: 1.18,
  release: 14.05,
  replay: 14.61,
  reproduces: 10.68,
  satellite: 4.05,
  site: 23.07,
  thanks: 25.5633,
  watching: 29.68
} as const
export const VOICE_END = SAID.watching + 0.32 - CUT.length
export const RECORDING: time.Recording = {
  starts: [0, 23.17, 25.19],
  total: VOICE_END + 56 / 60
}

/**
 * The take's second the slide draws once its clock reads `now`.
 */
export const taken = (now: number): number => (now < CUT.at ? now : now + CUT.length)

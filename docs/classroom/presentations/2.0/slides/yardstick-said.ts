/**
 * Slide 8's recording: where each beat opens, counted from the second its
 * voice starts, and the second of the recording each word the motions follow
 * is spoken, 0.1 s early as the beats are cued.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 18.96, 21.7, 36.04], total: 44.2 }

export const SAID = {
  anchors: 8.18,
  biased: 5,
  each: 24.26,
  established: 12.16,
  every: 37.58,
  from: 4.56,
  hundred: 26,
  median: 1.5,
  medianClaim: 20.81,
  misplaced: 3.78,
  offset: 13.6,
  passes: 0.54,
  satellite: 5.26,
  spreads: 27.41,
  steady: 32.92,
  those: 35.99,
  three: 18.95,
  within: 22.53
} as const

/**
 * The second the reading's slide has reached at `now`, on a scene standing at
 * `beat` with its frame at `frame` milliseconds. The slide is cued just before
 * the fourth beat opens. A recorded frame carries the second the recording
 * plays, so it runs into the slide there and through the fourth beat's first
 * instant, while a beat on its own clock, or the third held at its end, stays
 * at rest on the third beat's settled figures.
 */
export const slideAt = (beat: number, frame: number, now: number): number => {
  const fourth = RECORDING.starts[3]!
  const playing = (beat === 3 || now < fourth) && Math.abs(frame / 1000 - now) < 1e-6
  return playing || now > fourth + 0.001 ? now : Math.min(now, SAID.those)
}

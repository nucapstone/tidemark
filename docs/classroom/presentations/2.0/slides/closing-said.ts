/**
 * Slide 13 starts each beat and motion 0.1 s ahead of its word. The
 * picture holds at the later of 0.25 s past the take and 0.9 s past
 * “watching”, where the outro takes over.
 */
import type { Recording } from './timeline.ts'

export const SAID = {
  baranes    : 26.68,
  command    : 16.98,
  datum      : 8.68,
  findings   : 18.38,
  gauges     : 2.84,
  half       : 2.34,
  question   : 1.18,
  release    : 14.06,
  replay     : 14.62,
  reproduces : 10.68,
  satellite  : 4.08,
  watching   : 29.68
} as const
export const RECORDING: Recording = {
  starts : [0, 23.58, 25.64],
  total  : Math.max(30.12 + 0.25, SAID.watching + 0.9)
}

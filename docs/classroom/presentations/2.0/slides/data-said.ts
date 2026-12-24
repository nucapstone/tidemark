/**
 * Slide 6's recording, in seconds of the edited talk counted from the moment
 * the slide's clock starts at 201.17, when the change into it ends: where each
 * beat opens, and the second at which the motions each word cues begin, 0.1 s
 * ahead of the word. Each beat spans exactly its stretch of the talk, which
 * plays the slide at the recording's own pace, and the last one runs on
 * through the slide's 0.9 s of rest.
 */
import type { Recording } from './timeline.ts'

export const RECORDING: Recording = { starts: [0, 11.93, 16.59, 26.34], total: 36.22 }

export const SAID = {
  covers: 14.15,
  fresh: 31.99,
  gap: 11.93,
  hold: 20.213,
  kennebec: 8.87,
  looks: 16.547,
  neracoos: 26.4,
  noaa: 29.32,
  several: 7.21,
  swaths: 3.63,
  swot: 0.28,
  twentyOne: 1.68,
  usgs: 30.64
} as const

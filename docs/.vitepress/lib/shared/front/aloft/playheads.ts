import { GLOWS, Gridded } from './grid.ts'

/**
 * Every playhead flying the craft, under the name a take goes by, each setting
 * each pass's half swaths as a grid of points over the sea alone that sweeps
 * over the coast as the pass flies: the `swept` lighting every point alike,
 * the `wake` fading them behind the sweep's front, and the `swell` swelling
 * them as the front reaches them.
 */
export const PLAYHEADS = {
  swell : new Gridded(GLOWS.swell),
  swept : new Gridded(GLOWS.even),
  wake  : new Gridded(GLOWS.wake)
} as const

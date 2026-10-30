import { Gridded } from './grid.ts'
import { Hatched } from './hatched.ts'
import { Sweep }   from './sweep.ts'

/**
 * Every playhead flying the craft, under the name a take goes by: the `sweep`
 * running a bar along each pass's track on a tether from the craft, the
 * `hatch` engraving each pass's half swaths beneath the fan, and the `grid`
 * setting them as a grid of points over the sea alone, each pass named in its
 * gap.
 */
export const PLAYHEADS = {
  grid  : new Gridded(),
  hatch : new Hatched(),
  sweep : new Sweep()
} as const

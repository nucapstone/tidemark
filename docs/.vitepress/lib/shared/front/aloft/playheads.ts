import { FEATHERING, Feathered } from './feathered.ts'
import { UNROLLING, Unrolled }   from './unrolled.ts'
import { Watered }               from './water.ts'

/**
 * Every playhead flying the craft, under the name a take goes by, each lighting
 * each pass's half swaths over the coast as the pass flies, at the settings
 * `eased` gives over its own: `unrolled` laying them down along the track the
 * way the pass flies, `water` doing the same over the water alone, beneath the
 * land, and `feathered` lighting them as light on the water that brightens and
 * recedes in place.
 */
export const playheads = (eased: { least?: number } = {}) => ({
  feathered : new Feathered({ ...FEATHERING, ...eased }),
  unrolled  : new Unrolled({ ...UNROLLING, ...eased }),
  water     : new Watered({ ...UNROLLING, ...eased })
}) as const

/**
 * Every playhead flying the craft as the front page's widget draws it, with
 * each pass's light easing out over the whole of its fade.
 */
export const PLAYHEADS = playheads()

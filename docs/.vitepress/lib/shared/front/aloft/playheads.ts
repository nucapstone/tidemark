import { LAYING, Lit } from './lit.ts'
import * as terrain    from './terrain.ts'

/**
 * Every playhead flying the craft, under the name a take goes by, each unrolling
 * each pass's half swaths along the track as feathered light over the water
 * alone, at the settings `eased` gives over its own: `base` over the plate as
 * it stands, and the others over the ground of their own name.
 */
export const playheads = (eased: { least?: number } = {}) => {
  const laying = { ...LAYING, ...eased }
  return {
    base      : new Lit(laying),
    contoured : new Lit(laying, terrain.CONTOURED),
    grounds   : new Lit(laying, terrain.GROUNDS),
    soundings : new Lit(laying, terrain.SOUNDINGS)
  } as const
}

/**
 * Every playhead flying the craft as the front page's widget draws it, with
 * each pass's light easing out over the whole of its fade.
 */
export const PLAYHEADS = playheads()

import { Aloft }         from '../front/aloft/aloft.ts'
import { LAYING, Light } from '../front/aloft/light.ts'
import { SETTLING }      from '../front/cycle/schemas.ts'
import { Filmed }        from './filmed.ts'
import type { Motion }   from './frames.ts'
import { REELING }       from './schemas.ts'

/**
 * The plate over the cycle's ruler through one lap, beneath the satellite
 * flying the ruler's lane, each pass's two half swaths unrolling along the
 * track as light over the water alone, which eases to none where it would stand
 * at the reel's least, over the terrain's tinted steps, each gauge taking its
 * ring as the pass covers it.
 */
export const CYCLE: Motion = delay => new Filmed({
  ...SETTLING,
  ruler: { ...SETTLING.ruler, playhead: new Aloft(new Light({ ...LAYING, least: REELING.least })) }
}).frames(delay)

import { GAUGE, type Swath } from './schemas.ts'

/**
 * Where the strip lays its marks, in the plate's own units. Each letter of the
 * sum stands `aside` from the length it names, `nudge` below that length's
 * middle, and the unknown's `below` its foot. The surface is sampled `pad`
 * past either end, so no edge of the water shows.
 */
export interface Strip {
  apex   : number
  bead   : { lift: number, opacity: number, radius: number }
  beside : number
  bleed  : number
  deck   : number
  face   : number
  halo   : { falloff: number, from: number, grow: number, opacity: number }
  letter : { aside: number, below: number, nudge: number }
  onset  : number
  pad    : number
  pin    : number
  sample : number
  spread : number
  steps  : readonly number[]
  swath  : Swath
  zero   : number
}

/** Seconds each mark of a reading takes, from the moment the pass takes it. */
export interface Timing {
  fade   : number
  halo   : number
  hold   : number
  ripple : number
  rise   : number
  settle : number
}

export const STRIP: Strip = {
  apex   : -150,
  bead   : { lift: 4, opacity: 0.85, radius: 3.2 },
  beside : 36,
  bleed  : 20,
  deck   : 60,
  get face() { return this.deck + GAUGE.face },
  halo   : { falloff: 1.6, from: 5, grow: 17, opacity: 0.8 },
  letter : { aside: 24, below: 33, nudge: 6 },
  onset  : 80,
  get pad() { return this.sample * 2 },
  pin    : 3.4,
  sample : 4,
  spread : 90,
  steps  : [0, 1 / 3, 2 / 3],
  swath  : { nadir: 30, reach: 132 },
  zero   : 260
}
export const TIMING: Timing = { fade: 2.6, halo: 0.9, hold: 2.3, ripple: 1.5, rise: 0.34, settle: 0.7 }

import * as schemas from '../../drawing/schemas.ts'

export type Carve = (typeof CARVES)[number]

/**
 * One jack-o'-lantern floating on the water through October, standing midway
 * between the place `after` counts to from the left and the next, with how
 * wide it is and the face carved in it.
 */
export interface Lantern {
  after : number
  carve : Carve
  size  : number
}

interface Run {
  length : number
  reach  : number
  turn   : number
}

/**
 * The sea the strip draws. Every run travels the way the pulse does, at the
 * speed its length earns it, since deep water carries a long wave faster than a
 * short one by the square root of its length. The ground shallows toward the
 * near end, which shortens each run and slows it without changing how often it
 * arrives, so the waves bunch closer together and stand taller as they go.
 */
export interface Sea {
  grow     : number
  mid      : number
  offset   : number
  passes   : number
  quickest : number
  runs     : readonly Run[]
  sensor   : number
  shorten  : number
  span     : number
  sweep    : number
}

/**
 * Where the strip lays its marks, in the plate's own units but for each
 * `opacity`, the halo's `falloff`, and the `steps` a crossing's beads leave at,
 * which are shares. Each letter of the sum stands `aside` from the length it
 * names, `nudge` below that length's middle, and the unknown's `below` its
 * foot. The surface is sampled `pad` past either end, so no edge of the water
 * shows, the water's wash opens `wash.above` over its middle, and the track
 * stops `track` above the water. Each of the `lanterns` sits `sunk` of its
 * own width below the surface.
 */
export interface Strip {
  apex     : number
  bead     : { lift: number, opacity: number, radius: number }
  beside   : number
  bleed    : number
  deck     : number
  face     : number
  halo     : { falloff: number, from: number, grow: number, opacity: number }
  lanterns : { at: readonly Lantern[], sunk: number }
  letter   : { aside: number, below: number, nudge: number }
  onset    : number
  pad      : number
  pin      : number
  sample   : number
  spread   : number
  steps    : readonly number[]
  swath    : schemas.Swath
  track    : number
  wash     : { above: number, stops: readonly (readonly [offset: number, opacity: number])[] }
  zero     : number
}

/**
 * Seconds each mark of a reading takes from the moment the pass takes it, where
 * `enter` is how long a halo or a pair of beads takes to come up from nothing,
 * `stands` is how long its halo stands, and `stall` is the most of a stalled
 * frame, such as a tab left in the background, that the clock carries into the
 * next one.
 */
export interface Timing {
  enter  : number
  fade   : number
  hold   : number
  ripple : number
  rise   : number
  settle : number
  stall  : number
  stands : number
}

/**
 * The faces a jack-o'-lantern is carved with, two triangle eyes over a jagged
 * mouth, a wide grin with teeth, and two round eyes over a small smile.
 */
export const CARVES = ['classic', 'grin', 'round'] as const
export const SEA: Sea = {
  grow     : 0.5,
  mid      : 165,
  offset   : 40,
  passes   : 9,
  quickest : 150,
  sensor   : 760,
  shorten  : 0.45,
  span     : schemas.PLATE.width,
  sweep    : 5,
  runs     : [
    { length: 640, reach: 14,  turn: 0 },
    { length: 274, reach: 6,   turn: 1.1 },
    { length: 171, reach: 3.5, turn: 2.3 },
    { length: 96,  reach: 2,   turn: 0.4 }
  ]
}
export const STRIP: Strip = {
  apex     : -150,
  bead     : { lift: 4, opacity: 0.85, radius: 3.2 },
  beside   : 36,
  bleed    : 20,
  deck     : 60,
  get face() { return schemas.faceOf(this.deck) },
  halo     : { falloff: 1.6, from: 5, grow: 17, opacity: 0.8 },
  letter   : { aside: 24, below: 33, nudge: 6 },
  onset    : 80,
  get pad() { return this.sample * 2 },
  pin      : 3.4,
  sample   : 4,
  spread   : 90,
  steps    : [0, 1 / 3, 2 / 3],
  swath    : { nadir: 30, reach: 132 },
  track    : 3,
  wash     : { above: 46, stops: [[0, 0.2], [1, 0]] },
  zero     : 260,

  lanterns: {
    sunk : 0.12,
    at   : [
      { after: 1, carve: 'classic', size: 18 },
      { after: 4, carve: 'grin',    size: 24 },
      { after: 6, carve: 'round',   size: 16 }
    ]
  }
}
export const TIMING: Timing = {
  enter  : 0.15,
  fade   : 2.6,
  hold   : 2.3,
  ripple : 1.5,
  rise   : 0.34,
  settle : 0.7,
  stall  : 0.05,
  stands : 0.9
}

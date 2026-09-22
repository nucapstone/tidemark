import type { Mark } from './paint.ts'

export type Along = readonly [first: number, each: number]

export interface Chart {
  height : number
  inset  : number
  margin : number
  width  : number
}

export interface Coast extends Swath {
  apex      : number
  datum     : number
  deck      : number
  sensor    : number
  shoreline : number
  standoff  : number
}

/**
 * The contours behind every page, where a pair is the shallowest line's value
 * beside what each deeper line adds to it.
 */
export interface Depths {
  apart   : number
  base    : number
  carry   : Along
  drift   : { height: number, lean: number, rate: number }
  height  : number
  ink     : { fade: number, lead: Ink, rest: Ink }
  lag     : Along
  lines   : number
  opening : number
  period  : number
  rate    : Along
  ripples : readonly { height: number, speed: number, waves: number }[]
  run     : number
  span    : number
  step    : number
  stretch : Along
  swell   : Along
  sway    : { height: number, lean: number }
}

/** The drop from a gauge's deck to the face of the sensor hanging under it. */
interface Ink {
  opacity : number
  width   : number
}

interface Gauge {
  face : number
}

export interface Plate {
  height : number
  inset  : number
  ladder : readonly { every: number, mark: Mark, reach: number }[]
  width  : number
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

/** Where the strip lays its marks, in the plate's own units. */
export interface Strip {
  apex   : number
  beside : number
  deck   : number
  face   : number
  held   : number
  onset  : number
  sample : number
  spread : number
  steps  : readonly number[]
  swath  : Swath
  zero   : number
}

export interface Swath {
  nadir : number
  reach : number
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

export const BEAM: Swath = { nadir: 34, reach: 86 }

// The plate takes the shape the gauges themselves cover, so they fill it rather
// than crowding a band across its middle.
export const CHART: Chart = { height: 494, inset: 14, margin: 26, width: 720 }

export const COAST: Coast = {
  apex      : 330,
  datum     : 372,
  deck      : 200,
  nadir     : 50,
  reach     : 180,
  sensor    : 652,
  shoreline : 762,
  standoff  : 92
}

export const DEPTHS: Depths = {
  apart   : 30,
  base    : 0.59,
  carry   : [1.5, -0.15],
  drift   : { height: 9, lean: 0.3, rate: 0.7 },
  height  : 420,
  ink     : { fade: 0.025, lead: { opacity: 0.4, width: 2.4 }, rest: { opacity: 0.26, width: 1.3 } },
  lag     : [0, 0.8],
  lines   : 5,
  opening : 14,
  period  : 24_000,
  rate    : [1, 0.07],
  ripples : [
    { height: 1, speed: 1, waves: 3.6 },
    { height: 0.45, speed: -0.62, waves: 6.1 },
    { height: 0.2, speed: 1.75, waves: 10.4 }
  ],
  run     : 1.6,
  span    : 1200,
  step    : 10,
  stretch : [1, 0.03],
  swell   : [30, -1.3],
  sway    : { height: 6, lean: 0.4 }
}

export const GAUGE: Gauge = { face: 21 }

export const PLATE: Plate = {
  height : 300,
  inset  : 14,
  ladder : [
    { every: 10,  mark: 'tick',     reach: 4  },
    { every: 50,  mark: 'tick-mid', reach: 7  },
    { every: 100, mark: 'tick-top', reach: 11 }
  ],
  width  : 960
}

export const CHAIN: Plate = { ...PLATE, height: 660, width: 600 }

export const SEA: Sea = {
  grow     : 0.5,
  mid      : 165,
  offset   : 40,
  passes   : 9,
  quickest : 150,
  runs     : [
    { length: 640, reach: 14,  turn: 0 },
    { length: 274, reach: 6,   turn: 1.1 },
    { length: 171, reach: 3.5, turn: 2.3 },
    { length: 96,  reach: 2,   turn: 0.4 }
  ],
  sensor   : 760,
  shorten  : 0.45,
  span     : 960,
  sweep    : 5
}

export const SECTION: Plate = { ...PLATE, height: 410 }

export const STRIP: Strip = {
  apex   : -150,
  beside : 36,
  deck   : 62,
  get face() { return this.deck + GAUGE.face },
  held   : 7,
  onset  : 80,
  sample : 4,
  spread : 88,
  steps  : [0, 0.34, 0.68],
  swath  : { nadir: 30, reach: 132 },
  zero   : 262
}

export const TIMING: Timing = { fade: 2.6, halo: 0.9, hold: 2.3, ripple: 1.5, rise: 0.34, settle: 0.7 }

import type { Mark } from './paint.ts'

export type Along = readonly [first: number, each: number]

/** The plate the map is drawn on, where pins nearer than `crowded` fan out `fanned` from their place. */
/** An arrowhead's half-width and length, and how far past its tip the line it ends runs. */
export interface Arrow {
  half    : number
  length  : number
  overrun : number
}

export interface Chart {
  crowded : number
  fanned  : number
  height  : number
  inset   : number
  margin  : number
  width   : number
}

/**
 * The lengths the chain stacks, where `apart` is how far the dashed sum stands
 * outboard of the two it adds up, and `letter` how far each name sits beside
 * its length.
 */
export interface Chain extends Plate {
  apart  : number
  column : number
  datum  : number
  deck   : number
  letter : number
  orbit  : readonly [x: number, y: number]
  sensor : number
  shore  : number
  swell  : { height: number, length: number }
  water  : number
}

/**
 * Where the section's callouts stand, meaning the height of the rule over the
 * pier's known length, where the satellite's height is taken, how far
 * outboard of the sensor its own height is dimensioned, and the one leader
 * length every numbered pin keeps.
 */
interface Callout {
  lead    : number
  rule    : number
  sample  : number
  witness : number
}

export interface Coast extends Swath {
  apex      : number
  callout   : Callout
  datum     : number
  deck      : number
  offshore  : number
  orbit     : number
  sensor    : number
  shoreline : number
  standoff  : number
  swell     : { level: number, waves: readonly { height: number, lag: number, length: number }[] }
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

/**
 * The shape every framed detail takes, and the closest any of them is cut. One
 * shape across the four reads as four details of one drawing, and the limit
 * keeps a source whose marks cover little ground from magnifying the paper.
 */
export interface Framing {
  closest : number
  margin  : number
  shape   : number
}

/**
 * The pier and the sensor on it, measured from the sensor. The deck runs
 * `overhang` past it, the sensor hangs `hang` below the deck with its face at
 * `face`, a piling stands `post.at` along the deck down to `post.to`, and the
 * cone widens from `neck` at the face to `flare` a little `past` the water.
 */
export interface Gauge {
  cone     : { flare: number, neck: number, past: number }
  face     : number
  hang     : number
  overhang : number
  post     : { at: number, to: number }
  reach    : number
}

export interface Plate {
  height : number
  inset  : number
  ladder : readonly { every: number, mark: Mark, reach: number }[]
  staff  : { top: number, x: number }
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
/** How far a card stands from the window's edge, and from the mark that opened it. */
export interface Seating {
  edge : number
  gap  : number
}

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
  bead   : { lift: number, opacity: number, radius: number }
  beside : number
  bleed  : number
  deck   : number
  face   : number
  halo   : { falloff: number, from: number, grow: number, opacity: number }
  letter : number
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

export const ARROW: Arrow = { half: 2.6, length: 9, overrun: 7 }

export const BEAM: Swath = { nadir: 35, reach: 85 }

// The plate takes the shape the gauges themselves cover, so they fill it rather
// than crowding a band across its middle.
export const CHART: Chart = { crowded: 8, fanned: 10, height: 494, inset: 14, margin: 26, width: 720 }

export const COAST: Coast = {
  apex      : 330,
  callout   : { lead: 40, rule: 290, sample: 470, witness: 96 },
  datum     : 370,
  deck      : 200,
  nadir     : 50,
  offshore  : 40,
  orbit     : 56,
  reach     : 180,
  sensor    : 650,
  shoreline : 760,
  standoff  : 90,
  swell     : {
    level : 122,
    waves : [{ height: 5, lag: 0, length: 140 }, { height: 1.5, lag: 0.8, length: 47 }]
  }
}

export const DEPTHS: Depths = {
  apart   : 30,
  base    : 0.6,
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

export const FRAMING: Framing = { closest: 2.4, margin: 26, shape: 16 / 9 }

export const GAUGE: Gauge = {
  cone     : { flare: 12, neck: 5, past: 10 },
  face     : 21,
  hang     : 5,
  overhang : 12,
  post     : { at: 62, to: 96 },
  reach    : 150
}

export const PLATE: Plate = {
  height : 300,
  inset  : 14,
  ladder : [
    { every: 10,  mark: 'tick',     reach: 4  },
    { every: 50,  mark: 'tick-mid', reach: 7  },
    { every: 100, mark: 'tick-top', reach: 11 }
  ],
  staff  : { top: 40, x: 36 },
  width  : 960
}

export const CHAIN: Chain = {
  ...PLATE,
  apart  : 44,
  column : 506,
  datum  : 600,
  deck   : 240,
  height : 660,
  letter : 24,
  orbit  : [250, 60],
  sensor : 390,
  shore  : 50,
  staff  : { top: 40, x: 28 },
  swell  : { height: 4, length: 110 },
  water  : 380,
  width  : 600
}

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

export const SEATING: Seating = { edge: 12, gap: 8 }

export const SECTION: Plate = { ...PLATE, height: 410 }

export const STRIP: Strip = {
  apex   : -150,
  bead   : { lift: 4, opacity: 0.85, radius: 3.2 },
  beside : 36,
  bleed  : 20,
  deck   : 60,
  get face() { return this.deck + GAUGE.face },
  halo   : { falloff: 1.6, from: 5, grow: 17, opacity: 0.8 },
  letter : 6,
  onset  : 80,
  sample : 4,
  spread : 90,
  steps  : [0, 1 / 3, 2 / 3],
  swath  : { nadir: 30, reach: 132 },
  zero   : 260
}

export const TIMING: Timing = { fade: 2.6, halo: 0.9, hold: 2.3, ripple: 1.5, rise: 0.34, settle: 0.7 }

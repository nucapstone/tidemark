import type { Length, Mark } from './paint.ts'

export type Along = readonly [first: number, each: number]

/**
 * An arrowhead's half-width and length, and how far past its tip the line it
 * ends runs.
 */
export interface Arrow {
  half    : number
  length  : number
  overrun : number
}

/**
 * Where the section's callouts stand, meaning the height of the rule over the
 * pier's known length, where the satellite's height is taken, how far outboard
 * of the sensor its own height is dimensioned, and the one leader length every
 * numbered pin keeps.
 */
interface Callout {
  lead    : number
  rule    : number
  sample  : number
  witness : number
}

/**
 * How long each card stays up once a reader leaves it, in milliseconds.
 */
export interface Cards {
  glossary : number
  station  : number
}

/**
 * The lengths the chain stacks, where `apart` is how far the sum stands
 * outboard of the two it adds up, `letter` how far each name sits beside its
 * length, and `lengths` which of the three the chain dimensions, each beside
 * whether a source measures it, which draws it solid. The satellite flies at
 * `orbit`, which a chain drawn at the gauge alone leaves out, and a survey's
 * `band` stands about the sensor's height on the sum where one holds it.
 */
export interface Chain extends Plate {
  apart   : number
  column  : number
  datum   : number
  deck    : number
  lengths : Readonly<Partial<Record<Length, boolean>>>
  letter  : number
  sensor  : number
  shore   : number
  swell   : Wave
  water   : number
  band?   : { height: number, width: number }
  orbit?  : readonly [x: number, y: number]
}

/**
 * The plate the map is drawn on, which takes the shape the gauges themselves
 * cover, so they fill it rather than crowding a band across its middle. Pins
 * nearer than the width of their seat fan out `fanned` from their place, and
 * `pin` sizes the mark, the seat behind it, the area a reader may reach for,
 * the dot a leader ends on, and the square the key draws a mark in.
 */
export interface Chart {
  fanned : number
  height : number
  inset  : number
  margin : number
  pin    : { dot: number, key: number, mark: number, reach: number, seat: number }
  tick   : number
  width  : number
}

/**
 * The coast in section, where the land's shelf runs `shelf` inland of the foot
 * of the shore at `shoreline`, and the pier's deck comes in onto it.
 */
export interface Coast extends Swath {
  apex      : number
  callout   : Callout
  datum     : number
  deck      : number
  offshore  : number
  orbit     : number
  sensor    : number
  shelf     : number
  shoreline : number
  standoff  : number
  swell     : { level: number, waves: readonly Wave[] }
}

/**
 * The contours behind every page, where a pair is the shallowest line's value
 * beside what each deeper line adds to it. The middle line rests `base` of the
 * way down, the water makes one turn every `period` milliseconds and is redrawn
 * at most `fps` times a second, a cap that falls between whole frames at the
 * common refresh rates so the water is redrawn on a steady beat, the lines open
 * over the first `run` windows a reader scrolls, and each window scrolled
 * carries a line through `carry` turns. No two `ripples` share a rate, and one
 * runs against the others, so the surface never repeats inside a turn.
 */
export interface Depths {
  apart   : number
  base    : number
  carry   : Along
  drift   : { height: number, lean: number, rate: number }
  fps     : number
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
  sway    : { height: number, lean: number }
  swell   : Along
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
}

export interface Ink {
  opacity : number
  width   : number
}

/**
 * A plate's size and its rulings, where the staff stands at `staff.x` from
 * `staff.top` down to `staff.foot` past the datum.
 */
export interface Plate {
  height : number
  inset  : number
  ladder : readonly { every: number, mark: Mark, reach: number }[]
  staff  : { foot: number, top: number, x: number }
  width  : number
}

/**
 * How far a card stands from the window's edge, and from the mark that opened
 * it.
 */
export interface Seating {
  edge : number
  gap  : number
}

export interface Swath {
  nadir : number
  reach : number
}

/**
 * One run of a still drawing's water, standing `height` either side of its
 * level, `length` from crest to crest, and `lag` radians along its cycle.
 */
export interface Wave {
  height : number
  lag    : number
  length : number
}

export const ARROW: Arrow = { half: 2.6, length: 9, overrun: 7 }
export const BEAM: Swath  = { nadir: 35, reach: 85 }
export const CARDS: Cards = { glossary: 250, station: 200 }
export const CHART: Chart = {
  fanned : 10,
  height : 494,
  inset  : 14,
  margin : 26,
  pin    : { dot: 1, key: 18, mark: 4, reach: 13, seat: 7.5 },
  tick   : 7,
  width  : 720
}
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
  shelf     : 44,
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
  fps     : 35,
  height  : 420,
  ink     : { fade: 0.025, lead: { opacity: 0.4, width: 2.4 }, rest: { opacity: 0.26, width: 1.3 } },
  lag     : [0, 0.8],
  lines   : 5,
  opening : 14,
  period  : 24_000,
  rate    : [1, 0.07],
  run     : 1.6,
  span    : 1200,
  step    : 10,
  stretch : [1, 0.03],
  sway    : { height: 6, lean: 0.4 },
  swell   : [30, -1.3],
  ripples : [
    { height: 1, speed: 1, waves: 3.6 },
    { height: 0.45, speed: -0.62, waves: 6.1 },
    { height: 0.2, speed: 1.75, waves: 10.4 }
  ]
}
export const FRAMING: Framing = { closest: 2.4, margin: 26, shape: 16 / 9 }
export const GAUGE: Gauge     = {
  cone     : { flare: 12, neck: 5, past: 10 },
  face     : 21,
  hang     : 5,
  overhang : 12,
  post     : { at: 62, to: 96 }
}
export const PLATE: Plate = {
  height : 300,
  inset  : 14,
  staff  : { foot: 26, top: 40, x: 36 },
  width  : 960,
  ladder : [
    { every: 10,  mark: 'tick',     reach: 4  },
    { every: 50,  mark: 'tick-mid', reach: 7  },
    { every: 100, mark: 'tick-top', reach: 11 }
  ]
}
export const SEATING: Seating = { edge: 12, gap: 8 }
// Each stands after PLATE, which it spreads.
export const CHAIN: Chain = {
  ...PLATE,
  apart   : 44,
  column  : 506,
  datum   : 600,
  deck    : 240,
  height  : 660,
  lengths : { d: true, h: true, z: false },
  letter  : 24,
  orbit   : [250, 60],
  sensor  : 390,
  shore   : 50,
  staff   : { ...PLATE.staff, x: 28 },
  swell   : { height: 4, lag: 0, length: 110 },
  water   : 380,
  width   : 600
}
export const SECTION: Plate = { ...PLATE, height: 410 }

/**
 * Where the sensor's face sits under a deck standing at `deck`.
 */
export const faceOf = (deck: number, { face } = GAUGE): number => deck + face

/**
 * Where the cone a sensor reads down through ends, a little past the water at
 * `water`.
 */
export const footOf = (water: number, { cone } = GAUGE): number => water + cone.past

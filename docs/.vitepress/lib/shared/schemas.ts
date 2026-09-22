import type { Mark } from './paint.ts'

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

export interface Depths {
  height : number
  lines  : number
  span   : number
  step   : number
}

/** The drop from a gauge's deck to the face of the sensor hanging under it. */
interface Gauge {
  face : number
}

/**
 * How the analysis graph is laid out, routed, and painted. A step's `box` sets
 * its identifier in the monospace face the site uses, whose advance is 0.6 em
 * in JetBrains Mono and in every face of the fallback stack, with the slack in
 * `advance` covering the widest of them. The rows stand `gap` apart with `top`
 * above the first and below the last, and `edge` keeps every box and run off
 * the plate's sides. A run leaves and reaches a step `inset` off its box, keeps
 * `apart` from another run sharing its lane, levels off `level` above a step
 * more than one row down, turns its corners at `bend`, and lays a bar `sill`
 * wide at each end. It holds the color of the step it leaves until `blend[0]`
 * of the way along and takes the color of the step it reaches by `blend[1]`. A
 * reached step is ringed `halo` wide, the steps it touches are tinted with
 * corners `tint` round, and the waterline through its row stops `margin` short
 * of the row.
 */
export interface Graph {
  apart  : number
  bend   : number
  blend  : readonly [number, number]
  box    : { advance: number, gutter: number, height: number, pad: number, radius: number, text: number }
  edge   : number
  gap    : number
  halo   : number
  inset  : number
  level  : number
  margin : number
  sill   : number
  tint   : number
  top    : number
}

export interface Plate {
  height : number
  inset  : number
  ladder : readonly { every: number, mark: Mark, reach: number }[]
  width  : number
}

export interface Room {
  clear   : readonly number[]
  closer  : number
  keep    : number
  least   : number
  overlap : number
  reach   : number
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
 * Where the strip lays its marks on the plate. `zero` is the datum, `deck` the
 * dock the gauge stands on, and `face` the sensor face beneath it. The craft
 * flies at `apex` and opens `swath`, and the pass fades in over `onset` at
 * either end. A crossing runs its beads out `spread` either way at each of
 * `steps`, the surface is sampled every `sample`, a ruled line stops `held`
 * short of the end it points at, and the solve column stands `beside` the
 * callout.
 */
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

/**
 * Seconds each mark of a reading takes, where `settle` carries the reading onto
 * the height it was just taken at, `halo` is how long its halo stands, `ripple`
 * is how long a crossing takes to run out, and `rise`, `hold`, and `fade` are
 * the pair at the gauge arriving, standing, and fading.
 */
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

export const DEPTHS: Depths = { height: 420, lines: 5, span: 1200, step: 10 }

export const GAUGE: Gauge = { face: 21 }

export const GRAPH: Graph = {
  apart  : 18,
  bend   : 7,
  blend  : [0.6, 0.9],
  box    : { advance: 0.62, gutter: 18, height: 28, pad: 10, radius: 3, text: 11 },
  edge   : 10,
  gap    : 46,
  halo   : 7,
  inset  : 9,
  level  : 13,
  margin : 11,
  sill   : 9,
  tint   : 8,
  top    : 16
}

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

/**
 * How much room a run is given. The clearances are tried in order, so a crowded
 * plate still yields a column rather than dropping a run onto a step, and only
 * where every one of them fails does a run take the plate's own edge. A column
 * sits `closer` nearer to another column than to a step, since a column is a
 * line rather than a box.
 */
export const ROOM: Room = {
  clear   : [10, 7, 5, 3],
  closer  : 3,
  keep    : 5,
  least   : 9,
  overlap : 3,
  reach   : 4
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

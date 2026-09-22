import * as marks    from './marks.ts'
import * as recorder from './recorder.ts'
import * as svg      from './svg.ts'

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
  swath  : marks.Swath
  zero   : number
}

/**
 * Seconds each mark of a reading takes, where `settle` carries the reading onto
 * the height it was just taken at, `halo` is how long its halo stands, `ripple`
 * is how long a crossing takes to run out, and `rise`, `hold`, and `fade` are
 * the pair at the gauge arriving, standing, and fading.
 */
interface Timing {
  fade   : number
  halo   : number
  hold   : number
  ripple : number
  rise   : number
  settle : number
}

export const STRIP: Strip = {
  apex   : -150,
  beside : 36,
  deck   : 62,
  get face() { return this.deck + 21 },
  held   : 7,
  onset  : 80,
  sample : 4,
  spread : 88,
  steps  : [0, 0.34, 0.68],
  swath  : { nadir: 30, reach: 132 },
  zero   : 262
}

const TIMING: Timing = { fade: 2.6, halo: 0.9, hold: 2.3, ripple: 1.5, rise: 0.34, settle: 0.7 }

export const BEADS = STRIP.steps.length * 2

export interface Reading {
  at   : number
  from : number
  to   : number
}

interface Bead {
  cx    : number
  cy    : number
  r     : number
  shown : number
}

interface Pin {
  beads : readonly Bead[]
  halo  : number
  leg   : string
  shown : number
  y     : number
}

interface Chain {
  above   : string
  aboveAt : string
  below   : string
  belowAt : string
  letters : readonly number[]
  shown   : number
}

export interface Frame {
  body   : string
  chain  : Chain
  cone   : string
  coneTo : number
  lit    : readonly string[]
  pins   : readonly Pin[]
  reach  : number
  shown  : number
  sky    : string
  trace  : string
  track  : string
  wedges : readonly string[]
}

const settle = (reading: Reading, time: number): number => svg.clamp((time - reading.at) / TIMING.settle)

const glide = (u: number): number => u * u * (3 - 2 * u)

const easeOut = (u: number): number => 1 - (1 - svg.clamp(u)) ** 4

const heightOf = (reading: Reading, time: number): number =>
  reading.from + (reading.to - reading.from) * glide(settle(reading, time))

const envelope = (age: number): number =>
  Math.min(easeOut(age / TIMING.rise), 1 - glide(svg.clamp((age - TIMING.rise - TIMING.hold) / TIMING.fade)))

const across = (sea: recorder.Sea): number[] =>
  svg.range(-STRIP.sample * 2, sea.span + STRIP.sample * 2, STRIP.sample)

const profile = (time: number, sea: recorder.Sea): svg.Point[] =>
  across(sea).map(x => [x, recorder.surfaceAt(x, time, sea)] as svg.Point)

const wentOver = (was: number, reach: number, x: number): boolean =>
  was <= reach ? was < x && x <= reach : x > was || x <= reach

/**
 * The beads one crossing has run out along the surface, a pair for each step of
 * it, so a reading being taken reads as something the water carries away.
 */
function beadsOf(x: number, age: number, time: number, sea: recorder.Sea): Bead[] {
  return STRIP.steps.flatMap(step => {
    const run = svg.clamp(svg.clamp(age / TIMING.ripple) - step)
    return [-1, 1].map(side => {
      const cx = svg.clamp(x + side * run * STRIP.spread, 0, sea.span)
      return {
        cx,
        cy    : recorder.surfaceAt(cx, time, sea) - 4,
        r     : 3.2 * (1 - run),
        shown : age >= 0 && age < TIMING.ripple && run > 0 ? 0.85 * (1 - run) : 0
      }
    })
  })
}

/**
 * One place's marks, with its reading replaced where the track has just come
 * over it. The reading is advanced in place, since it holds what it took until
 * the next crossing and no frame works that out from the clock alone. A fresh
 * reading leaves from where the mark already stands rather than from the datum,
 * so nothing rises off the floor.
 */
function pinAt(
  reading : Reading,
  x       : number,
  time    : number,
  taken   : boolean,
  sea     : recorder.Sea
): Pin {
  if (taken) {
    reading.from = heightOf(reading, time)
    reading.at   = time
    reading.to   = recorder.surfaceAt(x, time, sea)
  }

  const y   = heightOf(reading, time)
  const age = time - reading.at

  return {
    beads : beadsOf(x, age, time, sea),
    halo  : 5 + 17 * easeOut(age / TIMING.halo),
    leg   : `M${svg.fmt(x)} ${svg.fmt(STRIP.zero)} V${svg.fmt(y)}`,
    shown : age >= 0 && age < TIMING.halo ? 0.8 * (1 - age / TIMING.halo) ** 1.6 : 0,
    y
  }
}

function chainOf(level: number, age: number, sea: recorder.Sea): Chain {
  const column = columnAt(sea)
  return {
    above   : `M${svg.fmt(column)} ${svg.fmt(STRIP.zero - STRIP.held)} V${svg.fmt(level + STRIP.held)}`,
    aboveAt : arrow(column, level, 1),
    below   : `M${svg.fmt(column)} ${svg.fmt(level - STRIP.held)} V${svg.fmt(STRIP.face + STRIP.held)}`,
    belowAt : arrow(column, level, -1),
    letters : [(STRIP.zero + level) / 2 + 6, (level + STRIP.face) / 2 + 6],
    shown   : envelope(age)
  }
}

export const arrow = (x: number, y: number, side: number): string =>
  `M${svg.fmt(x)} ${svg.fmt(y)} l-2.6 ${svg.fmt(side * 9)} h5.2 Z`

/**
 * Where the two lengths are ruled off, which is one interval on from the gauge,
 * so the callout keeps the spacing the row of places already stands on.
 */
export const columnAt = (sea: recorder.Sea = recorder.SEA): number =>
  sea.sensor + recorder.spacing(sea)

/**
 * The drawing at one moment, with each place the track has just crossed taking
 * a fresh reading. The readings are advanced in place, since a reading holds
 * what it took until the next crossing replaces it.
 *
 * Args:
 *   holding : What each place is holding, which this advances.
 *   time    : The moment to draw, in seconds since the drawing began.
 *   was     : Where the track stood on the frame before, so a crossing is
 *     caught once rather than missed or counted twice.
 *   sea     : The water the strip draws.
 *   spec    : The plate it is drawn on.
 */
export function frameAt(
  holding : Reading[],
  time    : number,
  was     : number,
  sea     : recorder.Sea = recorder.SEA,
  spec    : recorder.Plate = recorder.PLATE
): Frame {
  const at     = recorder.sweptTo(time, sea)
  const level  = (x: number): number => recorder.surfaceAt(x, time, sea)
  const trace  = svg.trail(profile(time, sea))
  const edge   = sea.span + STRIP.sample * 2
  const crown  = STRIP.apex + marks.CROWN
  const pins   = recorder.passesAt(sea).map((x, index) =>
    pinAt(holding[index]!, x, time, wentOver(was, at, x), sea))
  const gauge  = pins.at(-1)!
  const cut    = marks.reaches(at, STRIP.swath).map((span, side) =>
    marks.swathOf(at, crown, span, level, side === 0 ? -1 : 1))
  const coneTo = gauge.y + 10

  return {
    body   : `${trace} L${svg.fmt(edge)} ${svg.fmt(spec.height + 20)} `
           + `L${svg.fmt(-STRIP.sample * 2)} ${svg.fmt(spec.height + 20)} Z`,
    chain  : chainOf(gauge.y, time - holding.at(-1)!.at, sea),
    cone   : `M${svg.fmt(sea.sensor - 5)} ${svg.fmt(STRIP.face)} L${svg.fmt(sea.sensor - 12)} `
           + `${svg.fmt(coneTo)} H${svg.fmt(sea.sensor + 12)} L${svg.fmt(sea.sensor + 5)} ${svg.fmt(STRIP.face)} Z`,
    coneTo,
    lit    : cut.map(({ edge: run }) => svg.trail(run)),
    pins,
    reach  : at,
    shown  : Math.min(1, at / STRIP.onset, (sea.span - at) / STRIP.onset),
    sky    : `${trace} L${svg.fmt(edge)} ${svg.fmt(-20)} L${svg.fmt(-STRIP.sample * 2)} ${svg.fmt(-20)} Z`,
    trace,
    track  : `M${svg.fmt(at)} 0 V${svg.fmt(level(at) - 3)}`,
    wedges : cut.map(({ wedge }) => wedge)
  }
}

export function readings(sea: recorder.Sea = recorder.SEA): Reading[] {
  return recorder.passesAt(sea).map(x => {
    const seat = recorder.surfaceAt(x, 0, sea)
    return { at: -sea.sweep, from: seat, to: seat }
  })
}

export const solveAt = (sea: recorder.Sea = recorder.SEA): number => columnAt(sea) + STRIP.beside

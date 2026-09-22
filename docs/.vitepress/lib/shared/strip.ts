import * as marks    from './marks.ts'
import * as recorder from './recorder.ts'
import * as svg      from './svg.ts'

/** How long a reading takes to settle onto the height it was just taken at. */
const SETTLE = 0.7

/** How long the halo stands after a reading is taken. */
const HALO = 0.9

/** How far a crossing carries along the surface either way, and how long it takes to go. */
const RIPPLE = 1.5
const SPREAD = 88
const STEPS  = [0, 0.34, 0.68] as const

/** How many beads one crossing runs out, which is a pair for each step of it. */
export const BEADS = STEPS.length * 2

/** How the pair at the gauge arrives, how long it stands, and how long it takes to go. */
const RISE = 0.34
const HOLD = 2.3
const FADE = 2.6

/** How far apart two samples of the surface stand, which is under a pixel at this scale. */
const SAMPLE = 4

/** Where the datum runs, the deck the sensor hangs from, and the height it reads from. */
export const ZERO = 262
export const DECK = 62
export const FACE = DECK + 21

/** How far the pair of swaths opens, and how high above the plate the track runs. */
const SWATH = { nadir: 30, reach: 132 }
const APEX  = -150

/** How far the beam takes to come on at one edge of the plate and go off at the other. */
const ONSET = 80

/** How far a ruled line is held off the end it points at, which is the arrowhead's own length. */
const HELD = 7

/** How far the sum stands from the two lengths it is the sum of. */
const BESIDE = 36

/** What one place is holding, and the heights it is easing between. */
export interface Reading {
  at   : number
  from : number
  to   : number
}

/** One bead of a crossing, running out along the surface it sits on. */
interface Bead {
  cx    : number
  cy    : number
  r     : number
  shown : number
}

/** One place's marks at one moment. */
interface Pin {
  beads : readonly Bead[]
  halo  : number
  leg   : string
  shown : number
  y     : number
}

/** The two measured lengths as the pass and the gauge beneath it left them. */
interface Chain {
  above   : string
  aboveAt : string
  below   : string
  belowAt : string
  letters : readonly number[]
  shown   : number
}

/** Everything the drawing shows at one moment, as the values each mark takes. */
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

const held = (u: number): number => Math.min(1, Math.max(0, u))

const settle = (reading: Reading, time: number): number => held((time - reading.at) / SETTLE)

/** A curve that leaves and arrives at rest, which is what keeps a reading from snapping. */
const glide = (u: number): number => u * u * (3 - 2 * u)

/** A quicker curve that leaves at speed, which is the way a ripple runs out. */
const easeOut = (u: number): number => 1 - (1 - held(u)) ** 4

const heightOf = (reading: Reading, time: number): number =>
  reading.from + (reading.to - reading.from) * glide(settle(reading, time))

/** How strongly the pair at the gauge shows, which arrives quickly and then goes slowly. */
function envelope(age: number): number {
  if (age < 0) return 0
  if (age < RISE) return easeOut(age / RISE)
  if (age < RISE + HOLD) return 1
  if (age < RISE + HOLD + FADE) return 1 - glide(held((age - RISE - HOLD) / FADE))
  return 0
}

/** Where the surface is sampled, reaching past both edges so no end shows a seam. */
const across = (sea: recorder.Sea): number[] =>
  svg.range(-SAMPLE * 2, sea.span + SAMPLE * 2, SAMPLE)

/** The surface as a run of points at one moment. */
const profile = (time: number, sea: recorder.Sea): svg.Point[] =>
  across(sea).map(x => [x, recorder.surfaceAt(x, time, sea)] as svg.Point)

/**
 * Where the two lengths are ruled off, which is one interval on from the gauge,
 * so the callout keeps the spacing the row of places already stands on.
 */
export const columnAt = (sea: recorder.Sea = recorder.SEA): number =>
  sea.sensor + recorder.spacing(sea)

/** Where the sum stands, beside the two lengths it adds together. */
export const solveAt = (sea: recorder.Sea = recorder.SEA): number => columnAt(sea) + BESIDE

/** What each place holds before the pass has reached it even once. */
export function readings(sea: recorder.Sea = recorder.SEA): Reading[] {
  return recorder.passesAt(sea).map(x => {
    const seat = recorder.surfaceAt(x, 0, sea)
    return { at: -sea.sweep, from: seat, to: seat }
  })
}

/** Whether the track went over a place between the frame before and this one. */
const wentOver = (was: number, reach: number, x: number): boolean =>
  was <= reach ? was < x && x <= reach : x > was || x <= reach

/** An arrowhead standing at one end of a ruled length, pointing along it. */
export const arrow = (x: number, y: number, side: number): string =>
  `M${svg.fmt(x)} ${svg.fmt(y)} l-2.6 ${svg.fmt(side * 9)} h5.2 Z`

/**
 * The beads one crossing has run out along the surface, a pair for each step of
 * it, so a reading being taken reads as something the water carries away.
 */
function beadsOf(x: number, age: number, time: number, sea: recorder.Sea): Bead[] {
  return STEPS.flatMap(step => {
    const run = held(held(age / RIPPLE) - step)
    return [-1, 1].map(side => {
      // A bead stops at the edge of the plate rather than running off it, since the
      // stretch of coast the strip draws ends there.
      const cx = Math.min(sea.span, Math.max(0, x + side * run * SPREAD))
      return {
        cx,
        cy    : recorder.surfaceAt(cx, time, sea) - 4,
        r     : 3.2 * (1 - run),
        shown : age >= 0 && age < RIPPLE && run > 0 ? 0.85 * (1 - run) : 0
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
    halo  : 5 + 17 * easeOut(age / HALO),
    leg   : `M${svg.fmt(x)} ${svg.fmt(ZERO)} V${svg.fmt(y)}`,
    shown : age >= 0 && age < HALO ? 0.8 * (1 - age / HALO) ** 1.6 : 0,
    y
  }
}

/** The two measured lengths, ruled off beside the dock and meeting at the water. */
function chainOf(level: number, age: number, sea: recorder.Sea): Chain {
  const column = columnAt(sea)
  return {
    above   : `M${svg.fmt(column)} ${svg.fmt(ZERO - HELD)} V${svg.fmt(level + HELD)}`,
    aboveAt : arrow(column, level, 1),
    below   : `M${svg.fmt(column)} ${svg.fmt(level - HELD)} V${svg.fmt(FACE + HELD)}`,
    belowAt : arrow(column, level, -1),
    letters : [(ZERO + level) / 2 + 6, (level + FACE) / 2 + 6],
    shown   : envelope(age)
  }
}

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
  const edge   = sea.span + SAMPLE * 2
  const crown  = APEX + marks.CROWN
  const pins   = recorder.passesAt(sea).map((x, index) =>
    pinAt(holding[index]!, x, time, wentOver(was, at, x), sea))
  const gauge  = pins.at(-1)!
  const cut    = marks.reaches(at, SWATH).map((span, side) =>
    marks.swathOf(at, crown, span, level, side === 0 ? -1 : 1))
  const coneTo = gauge.y + 10

  return {
    body   : `${trace} L${svg.fmt(edge)} ${svg.fmt(spec.height + 20)} `
           + `L${svg.fmt(-SAMPLE * 2)} ${svg.fmt(spec.height + 20)} Z`,
    chain  : chainOf(gauge.y, time - holding.at(-1)!.at, sea),
    cone   : `M${svg.fmt(sea.sensor - 5)} ${svg.fmt(FACE)} L${svg.fmt(sea.sensor - 12)} `
           + `${svg.fmt(coneTo)} H${svg.fmt(sea.sensor + 12)} L${svg.fmt(sea.sensor + 5)} ${svg.fmt(FACE)} Z`,
    coneTo,
    lit    : cut.map(({ edge: run }) => svg.trail(run)),
    pins,
    reach  : at,
    shown  : Math.min(1, at / ONSET, (sea.span - at) / ONSET),
    sky    : `${trace} L${svg.fmt(edge)} ${svg.fmt(-20)} L${svg.fmt(-SAMPLE * 2)} ${svg.fmt(-20)} Z`,
    trace,
    track  : `M${svg.fmt(at)} 0 V${svg.fmt(level(at) - 3)}`,
    wedges : cut.map(({ wedge }) => wedge)
  }
}

import * as marks                                 from './marks.ts'
import * as recorder                              from './recorder.ts'
import * as schemas                               from './schemas.ts'
import { STRIP, type Strip, TIMING, type Timing } from './strip-schemas.ts'
import * as svg                                   from './svg.ts'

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

const settle = (reading: Reading, time: number, { settle: over } = TIMING): number =>
  svg.clamp((time - reading.at) / over)

const glide = (u: number): number => u * u * (3 - 2 * u)

const easeOut = (u: number): number => 1 - (1 - svg.clamp(u)) ** 4

const heightOf = (reading: Reading, time: number): number =>
  reading.from + (reading.to - reading.from) * glide(settle(reading, time))

const envelope = (age: number, { fade, hold, rise } = TIMING): number =>
  Math.min(easeOut(age / rise), 1 - glide(svg.clamp((age - rise - hold) / fade)))

const across = (sea: schemas.Sea, { pad, sample } = STRIP): number[] =>
  svg.range(-pad, sea.span + pad, sample)

const wentOver = (was: number, reach: number, x: number): boolean =>
  was <= reach ? was < x && x <= reach : x > was || x <= reach

/**
 * The beads one crossing has run out along the surface, a pair for each step of
 * it, so a reading being taken reads as something the water carries away.
 */
function beadsOf(
  x                       : number,
  age                     : number,
  time                    : number,
  sea                     : schemas.Sea,
  { bead, spread, steps } : Strip = STRIP,
  { ripple }              : Timing = TIMING
): Bead[] {
  return steps.flatMap(step => {
    const run = svg.clamp(svg.clamp(age / ripple) - step)
    return [-1, 1].map(side => {
      const cx = svg.clamp(x + side * run * spread, 0, sea.span)
      return {
        cx,
        cy    : recorder.surfaceAt(cx, time, sea) - bead.lift,
        r     : bead.radius * (1 - run),
        shown : age >= 0 && age < ripple && run > 0 ? bead.opacity * (1 - run) : 0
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
  reading          : Reading,
  x                : number,
  time             : number,
  taken            : boolean,
  sea              : schemas.Sea,
  strip            : Strip = STRIP,
  { halo: stands } : Timing = TIMING
): Pin {
  if (taken) {
    reading.from = heightOf(reading, time)
    reading.at   = time
    reading.to   = recorder.surfaceAt(x, time, sea)
  }

  const y        = heightOf(reading, time)
  const age      = time - reading.at
  const { halo } = strip

  return {
    beads : beadsOf(x, age, time, sea, strip),
    halo  : halo.from + halo.grow * easeOut(age / stands),
    leg   : svg.plumb(x, strip.zero, y),
    shown : age >= 0 && age < stands ? halo.opacity * (1 - age / stands) ** halo.falloff : 0,
    y
  }
}

function chainOf(
  level                  : number,
  age                    : number,
  sea                    : schemas.Sea,
  { face, letter, zero } : Strip = STRIP,
  { overrun }            : schemas.Arrow = schemas.ARROW
): Chain {
  const column = columnAt(sea)
  return {
    above   : svg.plumb(column, zero - overrun, level + overrun),
    aboveAt : marks.arrowhead([column, level], 1),
    below   : svg.plumb(column, level - overrun, face + overrun),
    belowAt : marks.arrowhead([column, level], -1),
    letters : [(zero + level) / 2 + letter.nudge, (level + face) / 2 + letter.nudge],
    shown   : envelope(age)
  }
}

/**
 * Where the two lengths are ruled off, which is one interval on from the gauge,
 * so the callout keeps the spacing the row of places already stands on.
 */
export const columnAt = (sea: schemas.Sea = schemas.SEA): number =>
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
 *   strip   : Where the strip lays its marks on that plate.
 */
export function frameAt(
  holding : Reading[],
  time    : number,
  was     : number,
  sea     : schemas.Sea = schemas.SEA,
  spec    : schemas.Plate = schemas.PLATE,
  strip   : Strip = STRIP
): Frame {
  const at     = recorder.sweptTo(time, sea)
  const level  = (x: number): number => recorder.surfaceAt(x, time, sea)
  const trace  = svg.trail(across(sea, strip).map(x => [x, level(x)] as const))
  const edge   = sea.span + strip.pad
  const crown  = strip.apex + marks.CROWN
  const pins   = recorder.passesAt(sea).map((x, index) =>
    pinAt(holding[index]!, x, time, wentOver(was, at, x), sea, strip))
  const gauge  = pins.at(-1)!
  const cut    = marks.reaches(at, strip.swath).map((span, side) =>
    marks.swathOf(at, crown, span, level, side === 0 ? -1 : 1))
  const coneTo = gauge.y + schemas.GAUGE.cone.past

  return {
    body   : svg.closedTo(trace, spec.height + strip.bleed, -strip.pad, edge),
    chain  : chainOf(gauge.y, time - holding.at(-1)!.at, sea, strip),
    cone   : marks.cone(sea.sensor, strip.face, gauge.y),
    coneTo,
    lit    : cut.map(({ edge: run }) => svg.trail(run)),
    pins,
    reach  : at,
    shown  : Math.min(1, at / strip.onset, (sea.span - at) / strip.onset),
    sky    : svg.closedTo(trace, -strip.bleed, -strip.pad, edge),
    trace,
    track  : svg.plumb(at, 0, level(at) - 3),
    wedges : cut.map(({ wedge }) => wedge)
  }
}

export function readings(sea: schemas.Sea = schemas.SEA): Reading[] {
  return recorder.passesAt(sea).map(x => {
    const seat = recorder.surfaceAt(x, 0, sea)
    return { at: -sea.sweep, from: seat, to: seat }
  })
}

export const solveAt = (sea: schemas.Sea = schemas.SEA): number => columnAt(sea) + STRIP.beside

/**
 * Draws the strip frame after frame from one set of readings, carrying where
 * the pulse stood on the frame before, since a crossing is caught by comparing
 * the two and nothing else records it.
 *
 * Args:
 *   sea  : The water the strip draws.
 *   spec : The plate it is drawn on.
 */
export function sweeping(
  sea  : schemas.Sea = schemas.SEA,
  spec : schemas.Plate = schemas.PLATE
): (time: number) => Frame {
  const held = readings(sea)
  let was    = 0
  return time => {
    const frame = frameAt(held, time, was, sea, spec)
    was = recorder.sweptTo(time, sea)
    return frame
  }
}

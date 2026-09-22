import * as marks    from './marks.ts'
import * as recorder from './recorder.ts'
import * as schemas  from './schemas.ts'
import * as svg      from './svg.ts'

export const BEADS = schemas.STRIP.steps.length * 2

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

const settle = (reading: Reading, time: number): number => svg.clamp((time - reading.at) / schemas.TIMING.settle)

const glide = (u: number): number => u * u * (3 - 2 * u)

const easeOut = (u: number): number => 1 - (1 - svg.clamp(u)) ** 4

const heightOf = (reading: Reading, time: number): number =>
  reading.from + (reading.to - reading.from) * glide(settle(reading, time))

const envelope = (age: number): number =>
  Math.min(easeOut(age / schemas.TIMING.rise), 1 - glide(svg.clamp((age - schemas.TIMING.rise - schemas.TIMING.hold) / schemas.TIMING.fade)))

const across = (sea: schemas.Sea): number[] =>
  svg.range(-schemas.STRIP.sample * 2, sea.span + schemas.STRIP.sample * 2, schemas.STRIP.sample)

const profile = (time: number, sea: schemas.Sea): svg.Point[] =>
  across(sea).map(x => [x, recorder.surfaceAt(x, time, sea)] as svg.Point)

const wentOver = (was: number, reach: number, x: number): boolean =>
  was <= reach ? was < x && x <= reach : x > was || x <= reach

/**
 * The beads one crossing has run out along the surface, a pair for each step of
 * it, so a reading being taken reads as something the water carries away.
 */
function beadsOf(x: number, age: number, time: number, sea: schemas.Sea): Bead[] {
  return schemas.STRIP.steps.flatMap(step => {
    const run = svg.clamp(svg.clamp(age / schemas.TIMING.ripple) - step)
    return [-1, 1].map(side => {
      const cx = svg.clamp(x + side * run * schemas.STRIP.spread, 0, sea.span)
      return {
        cx,
        cy    : recorder.surfaceAt(cx, time, sea) - 4,
        r     : 3.2 * (1 - run),
        shown : age >= 0 && age < schemas.TIMING.ripple && run > 0 ? 0.85 * (1 - run) : 0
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
  sea     : schemas.Sea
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
    halo  : 5 + 17 * easeOut(age / schemas.TIMING.halo),
    leg   : svg.plumb(x, schemas.STRIP.zero, y),
    shown : age >= 0 && age < schemas.TIMING.halo ? 0.8 * (1 - age / schemas.TIMING.halo) ** 1.6 : 0,
    y
  }
}

function chainOf(level: number, age: number, sea: schemas.Sea): Chain {
  const column = columnAt(sea)
  return {
    above   : svg.plumb(column, schemas.STRIP.zero - schemas.STRIP.held, level + schemas.STRIP.held),
    aboveAt : marks.arrowhead([column, level], 1),
    below   : svg.plumb(column, level - schemas.STRIP.held, schemas.STRIP.face + schemas.STRIP.held),
    belowAt : marks.arrowhead([column, level], -1),
    letters : [(schemas.STRIP.zero + level) / 2 + 6, (level + schemas.STRIP.face) / 2 + 6],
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
 */
export function frameAt(
  holding : Reading[],
  time    : number,
  was     : number,
  sea     : schemas.Sea = schemas.SEA,
  spec    : schemas.Plate = schemas.PLATE
): Frame {
  const at     = recorder.sweptTo(time, sea)
  const level  = (x: number): number => recorder.surfaceAt(x, time, sea)
  const trace  = svg.trail(profile(time, sea))
  const edge   = sea.span + schemas.STRIP.sample * 2
  const crown  = schemas.STRIP.apex + marks.CROWN
  const pins   = recorder.passesAt(sea).map((x, index) =>
    pinAt(holding[index]!, x, time, wentOver(was, at, x), sea))
  const gauge  = pins.at(-1)!
  const cut    = marks.reaches(at, schemas.STRIP.swath).map((span, side) =>
    marks.swathOf(at, crown, span, level, side === 0 ? -1 : 1))
  const coneTo = gauge.y + 10

  return {
    body   : svg.closedTo(trace, spec.height + 20, -schemas.STRIP.sample * 2, edge),
    chain  : chainOf(gauge.y, time - holding.at(-1)!.at, sea),
    cone   : marks.cone(sea.sensor, schemas.STRIP.face, gauge.y),
    coneTo,
    lit    : cut.map(({ edge: run }) => svg.trail(run)),
    pins,
    reach  : at,
    shown  : Math.min(1, at / schemas.STRIP.onset, (sea.span - at) / schemas.STRIP.onset),
    sky    : svg.closedTo(trace, -20, -schemas.STRIP.sample * 2, edge),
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

export const solveAt = (sea: schemas.Sea = schemas.SEA): number => columnAt(sea) + schemas.STRIP.beside

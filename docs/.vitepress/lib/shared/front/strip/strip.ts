import { isLength }            from '../../drawing/letters.ts'
import * as marks              from '../../drawing/marks.ts'
import * as paint              from '../../drawing/paint.ts'
import * as recorder           from '../../drawing/recorder.ts'
import * as schemas            from '../../drawing/schemas.ts'
import { floatsAt }            from './lanterns.ts'
import * as stripSchemas       from './schemas.ts'
import * as svg                from '../../drawing/svg.ts'
import { easeOut, smoothstep } from '../../drawing/timing.ts'

interface Bead {
  cx    : number
  cy    : number
  r     : number
  shown : number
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
  body     : string
  chain    : Chain
  cone     : string
  coneTo   : number
  lanterns : readonly string[]
  lit      : readonly string[]
  pins     : readonly Pin[]
  reach    : number
  shown    : number
  sky      : string
  trace    : string
  track    : string
  wedges   : readonly string[]
}

export type Hook = (typeof HOOKS)[number]

interface Pin {
  beads : readonly Bead[]
  halo  : number
  leg   : string
  shown : number
  y     : number
}

export interface Reading {
  at   : number
  from : number
  to   : number
}

export const BEADS = stripSchemas.STRIP.steps.length * 2
/**
 * The name each mark the strip moves carries beside its own paint, which the
 * drawing writes it under and the page that animates it finds it by.
 */
export const HOOKS = [
  'above', 'above-at', 'bead', 'beam', 'below', 'below-at', 'body', 'chain', 'cone', 'd', 'edge', 'fade',
  'glow', 'h', 'halo', 'lantern', 'leg', 'lit', 'pin', 'shade', 'sky', 'trace', 'track', 'wedge'
] as const
/**
 * Each entry of the strip's key, by the swatch it draws, which the drawing
 * gathers the marks it names under, so the key lights them together.
 */
export const ENTRIES = ['h', 'd', 'z', 'place', 'pass'] as const satisfies readonly marks.Swatch[]

export type KeyEntry = (typeof ENTRIES)[number]

/**
 * The slot the marks an entry names are painted in, a length's own and the
 * water's for the pass's two.
 */
export const paintOf = (entry: KeyEntry): paint.Slot => isLength(entry) ? paint.LENGTHS[entry] : 'trace'

/**
 * The beads one crossing has run out along the surface, a pair leaving at each
 * of its steps and every pair fading out by the time the ripple ends.
 */
function beadsOf(
  x                       : number,
  age                     : number,
  time                    : number,
  sea                     : stripSchemas.Sea,
  { bead, spread, steps } : stripSchemas.Strip  = stripSchemas.STRIP,
  { ripple }              : stripSchemas.Timing = stripSchemas.TIMING
): Bead[] {
  return steps.flatMap(step => {
    const run = svg.clamp(svg.clamp(age / ripple) - step)
    return [-1, 1].map(side => {
      const cx = svg.clamp(x + side * run * spread, 0, sea.span)
      return {
        cx    : cx,
        cy    : recorder.surfaceAt(cx, time, sea) - bead.lift,
        r     : bead.radius * (1 - run),
        shown : run > 0 ? bead.opacity * (1 - run / (1 - step)) * fadeIn(run * ripple) : 0
      }
    })
  })
}

function chainOf(
  level                  : number,
  age                    : number,
  sea                    : stripSchemas.Sea,
  { face, letter, zero } : stripSchemas.Strip = stripSchemas.STRIP,
  { overrun }            : schemas.Arrow      = schemas.ARROW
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

const envelope = (age: number, { fade, hold, rise } = stripSchemas.TIMING): number =>
  Math.min(easeOut(age / rise), 1 - smoothstep((age - rise - hold) / fade))

const fadeIn = (seconds: number, { enter } = stripSchemas.TIMING): number => smoothstep(seconds / enter)

const heightOf = (reading: Reading, time: number): number =>
  reading.from + (reading.to - reading.from) * smoothstep(settle(reading, time))

/**
 * One place's marks, drawn from the reading it holds at that moment.
 */
function pinAt(
  reading    : Reading,
  x          : number,
  time       : number,
  sea        : stripSchemas.Sea,
  strip      : stripSchemas.Strip  = stripSchemas.STRIP,
  { stands } : stripSchemas.Timing = stripSchemas.TIMING
): Pin {
  const y        = heightOf(reading, time)
  const age      = time - reading.at
  const { halo } = strip

  return {
    beads : beadsOf(x, age, time, sea, strip),
    halo  : halo.from + halo.grow * easeOut(age / stands),
    leg   : svg.plumb(x, strip.zero, y),
    shown : age >= 0 && age < stands ? halo.opacity * (1 - age / stands) ** halo.falloff * fadeIn(age) : 0,
    y     : y
  }
}

const settle = (reading: Reading, time: number, { settle: over } = stripSchemas.TIMING): number =>
  svg.clamp((time - reading.at) / over)

const wentOver = (was: number, reach: number, x: number): boolean =>
  was <= reach ? was < x && x <= reach : x > was || x <= reach

/**
 * Retakes the reading at every place the track has just come over, which
 * advances `holding` in place. A fresh reading leaves from where the mark
 * already stands, never from the datum.
 *
 * Args:
 *   time : Seconds since the drawing began.
 *   was  : Where the track stood on the frame before, so a crossing is caught
 *     once.
 *
 * Returns:
 *   Where the track stands at `time`.
 */
export function advance(
  holding : Reading[],
  time    : number,
  was     : number,
  sea     : stripSchemas.Sea = stripSchemas.SEA
): number {
  const at = recorder.sweptTo(time, sea)
  recorder.passesAt(sea).forEach((x, index) => {
    if (!wentOver(was, at, x)) return
    const reading = holding[index]!
    reading.from  = heightOf(reading, time)
    reading.at    = time
    reading.to    = recorder.surfaceAt(x, time, sea)
  })
  return at
}

/**
 * Where the two lengths are ruled off, which is one interval on from the gauge,
 * so the callout keeps the spacing the row of places already stands on.
 */
export const columnAt = (sea: stripSchemas.Sea = stripSchemas.SEA): number =>
  sea.sensor + recorder.spacing(sea)

/**
 * The drawing at one moment, with each place the track has just crossed taking
 * a fresh reading, which advances `holding` in place.
 *
 * Args:
 *   time : Seconds since the drawing began.
 *   was  : Where the track stood on the frame before, so a crossing is caught
 *     once.
 */
export function frameAt(
  holding : Reading[],
  time    : number,
  was     : number,
  sea     : stripSchemas.Sea   = stripSchemas.SEA,
  spec    : schemas.Plate      = schemas.PLATE,
  strip   : stripSchemas.Strip = stripSchemas.STRIP
): Frame {
  const at     = advance(holding, time, was, sea)
  const level  = (x: number): number => recorder.surfaceAt(x, time, sea)
  const curve  = svg.sampled(-strip.pad, sea.span + strip.pad, strip.sample, level)
  const trace  = svg.trail(curve)
  const edge   = sea.span + strip.pad
  const closed = (y: number): string => svg.polygon([...curve, [edge, y], [-strip.pad, y]])
  const crown  = strip.apex + marks.CROWN
  const pins   = recorder.passesAt(sea).map((x, index) => pinAt(holding[index]!, x, time, sea, strip))
  const gauge  = pins.at(-1)!
  const cut    = marks.swaths(at, crown, strip.swath, level)

  return {
    body     : closed(spec.height + strip.bleed),
    chain    : chainOf(gauge.y, time - holding.at(-1)!.at, sea, strip),
    cone     : marks.cone(sea.sensor, strip.face, gauge.y),
    coneTo   : schemas.footOf(gauge.y),
    lanterns : floatsAt(time, sea, strip),
    lit      : cut.map(({ edge: run }) => svg.trail(run)),
    pins     : pins,
    reach    : at,
    shown    : Math.min(1, at / strip.onset, (sea.span - at) / strip.onset),
    sky      : closed(-strip.bleed),
    trace    : trace,
    track    : svg.plumb(at, 0, level(at) - strip.track),
    wedges   : cut.map(({ wedge }) => wedge)
  }
}

export const hook = (name: Hook): string => `tm-${name}`

/**
 * What each place holds before the first crossing, which is the water under it
 * at the start, taken a whole crossing earlier so no halo stands on it yet.
 */
export function readings(sea: stripSchemas.Sea = stripSchemas.SEA): Reading[] {
  return recorder.passesAt(sea).map(x => {
    const seat = recorder.surfaceAt(x, 0, sea)
    return { at: -sea.sweep, from: seat, to: seat }
  })
}

export const solveAt = (sea: stripSchemas.Sea = stripSchemas.SEA, { beside } = stripSchemas.STRIP): number =>
  columnAt(sea) + beside

/**
 * Draws the strip frame after frame from one set of readings, carrying where
 * the pulse stood on the frame before, since a crossing is caught by comparing
 * the two and nothing else records it.
 *
 * Args:
 *   sea   : The water the strip draws.
 *   spec  : The plate it is drawn on.
 *   strip : Where the strip lays its marks on that plate.
 */
export function sweeping(
  sea   : stripSchemas.Sea   = stripSchemas.SEA,
  spec  : schemas.Plate      = schemas.PLATE,
  strip : stripSchemas.Strip = stripSchemas.STRIP
): (time: number) => Frame {
  const held = readings(sea)
  let was    = 0
  return time => {
    const frame = frameAt(held, time, was, sea, spec, strip)
    was         = frame.reach
    return frame
  }
}

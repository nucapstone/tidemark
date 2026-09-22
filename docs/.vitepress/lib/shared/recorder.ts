import { type Swath }    from './marks.ts'
import { type Mark, of } from './paint.ts'
import * as svg          from './svg.ts'

/** The coast in section, from which both the wide scene and each framed detail are cut. */
export interface Coast extends Swath {
  apex      : number
  datum     : number
  deck      : number
  sensor    : number
  shoreline : number
  standoff  : number
}

/** The plate a drawing is laid out on, and the ladder of ticks its rails carry. */
export interface Plate {
  height : number
  inset  : number
  ladder : readonly { every: number, mark: Mark, reach: number }[]
  width  : number
}

/** One run of water, and how far along its own cycle it starts. */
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

export const TAU = Math.PI * 2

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

/** The two plates the wider drawings stand on, each a variation of the one above. */
export const SECTION: Plate = { ...PLATE, height: 410 }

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

/** A cubic run of points, which is how each stretch of the shore is drawn. */
const bend = (a: svg.Point, b: svg.Point, c: svg.Point, d: svg.Point): svg.Point[] =>
  svg.range(0, 1, 0.1).map(t => {
    const u = 1 - t
    return [0, 1].map(axis =>
      u ** 3 * a[axis]! + 3 * u * u * t * b[axis]! + 3 * u * t * t * c[axis]! + t ** 3 * d[axis]!) as unknown as svg.Point
  })

/**
 * One path per rung of the ladder, each value drawn at the coarsest rung it
 * divides, which is what keeps a rail and a staff the same ladder.
 */
function rungs(
  values : readonly number[],
  ladder : Plate['ladder'],
  draw   : (step: Plate['ladder'][number], picked: number[]) => string
): string[] {
  const rung = (value: number) => ladder.findLast(step => value % step.every === 0) ?? ladder[0]!
  return ladder.map(step => svg.el('path', {
    class : of(step.mark),
    d     : draw(step, values.filter(value => rung(value) === step))
  }))
}

/** How quickly a run turns over, which its own length sets against the longest. */
const rateOf = (length: number, sea: Sea): number =>
  TAU * sea.quickest * Math.sqrt(length / sea.runs[0]!.length) / length

/**
 * How far along its own cycle a run stands at a place. A wave keeps its
 * frequency as it runs ashore and gives up its length instead, so the phase is
 * gathered across a wavenumber that grows toward the near end rather than taken
 * from one wavelength throughout.
 */
const reached = (x: number, length: number, sea: Sea): number =>
  TAU * sea.span / (length * sea.shorten) * Math.log(1 / (1 - sea.shorten * x / sea.span))

/** Passes spaced evenly across the span and snapped to tens, so each falls on a tick. */
export function passesAt(sea: Sea = SEA): number[] {
  return svg.range(0, sea.passes - 1, 1).map(index => sea.offset + index * spacing(sea))
}

/** Where the pulse has reached, which begins again every crossing. */
export const sweptTo = (time: number, sea: Sea = SEA): number =>
  (time / sea.sweep - Math.floor(time / sea.sweep)) * sea.span

/**
 * A drawing on its own plate, which every figure here is laid out on. The
 * spec is read for its width and its height alone, so a chart ruled in
 * degrees stands on the same plate as a drawing ruled in ticks.
 *
 * Args:
 *   label    : What the drawing shows, which a reader hears in place of it.
 *   children : The marks laid on the plate.
 *   spec     : How wide and how tall the plate is.
 *   mark     : A further class the plate carries, for a drawing with styling
 *     of its own.
 */
export function plate(
  label    : string,
  children : readonly string[],
  spec     : { height: number, width: number } = PLATE,
  mark     = ''
): string {
  return svg.el('svg', {
    'aria-label' : label,
    class        : mark ? `tr ${mark}` : 'tr',
    role         : 'img',
    viewBox      : `0 0 ${svg.fmt(spec.width)} ${svg.fmt(spec.height)}`,
    xmlns        : 'http://www.w3.org/2000/svg'
  }, [`\n${children.filter(Boolean).join('\n')}\n`])
}

/** The rail at each edge of a plate, which every drawing on one carries. */
export const railPair = (spec: { height: number, inset: number, width: number }): string =>
  svg.el('path', {
    class : of('rail'),
    d     : `M0 ${svg.fmt(spec.inset)} H${svg.fmt(spec.width)} `
          + `M0 ${svg.fmt(spec.height - spec.inset)} H${svg.fmt(spec.width)}`
  })


/** The shore and the sea floor as one profile, so the ground never floats over the water. */
export function shoreline(coast: Coast = COAST): svg.Point[] {
  const [edge, toe] = [coast.shoreline + 44, coast.shoreline]
  return [
    ...bend([960, coast.deck - 14], [900, coast.deck - 10], [850, coast.deck - 4], [edge, coast.deck + 3]),
    ...bend([edge, coast.deck + 3], [790, coast.deck + 8], [776, coast.deck + 28], [toe, coast.deck + 50]),
    ...bend([toe, coast.deck + 50], [744, coast.deck + 82], [716, coast.deck + 106], [676, coast.deck + 122]),
    ...bend([676, coast.deck + 122], [620, coast.deck + 144], [560, coast.deck + 156], [480, coast.deck + 166])
  ]
}

/**
 * How far apart the places stand, which the run from the first of them to the
 * gauge sets, so the gauge is the last of the row and the lengths called out
 * beside it stand one interval on from it.
 */
export const spacing = (sea: Sea = SEA): number => (sea.sensor - sea.offset) / (sea.passes - 1)

/** The same ladder stood on end, which is the only honest axis on a drawing of a coast. */
export function staff(x: number, top: number, zero: number, spec: Plate = PLATE): string[] {
  return [
    svg.el('path', { class: of('rail'), d: `M${svg.fmt(x)} ${svg.fmt(top)} V${svg.fmt(zero + 26)}` }),
    ...rungs(svg.range(0, zero - top, 10), spec.ladder, (step, picked) =>
      svg.ticks(picked.map(rise => zero - rise), x, step.reach, false))
  ]
}

export function swell(x: number, coast: Coast = COAST, lift = 0, phase = 0): number {
  return coast.datum - 122 - lift + 5 * Math.sin(TAU * x / 140 + phase) + 1.5 * Math.sin(TAU * x / 47 + 0.8 + phase)
}

/**
 * Where the water stands at a place and a moment. Every run is summed, each
 * travelling at its own rate and each standing taller the nearer the shore it
 * is, so the surface changes shape as it goes rather than sliding past with one
 * profile.
 */
export function surfaceAt(x: number, time: number, sea: Sea = SEA): number {
  const shallow = 1 + sea.grow * x / sea.span
  return sea.mid + sea.runs.reduce((sum, run) => sum + run.reach * shallow
    * Math.sin(reached(x, run.length, sea) - rateOf(run.length, sea) * time + run.turn), 0)
}

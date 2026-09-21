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

/** The foot of the strip, where the level each pass read is held until the next replaces it. */
export interface Foot {
  base  : number
  floor : number
  reach : number
}

/** The plate a drawing is laid out on, and the ladder of ticks its rails carry. */
export interface Plate {
  height : number
  inset  : number
  ladder : readonly { every: number, mark: Mark, reach: number }[]
  width  : number
}

/**
 * The strip the splash carries. The span is one tile, and the passes and the
 * waves each divide it a whole number of times, so the tile meets itself and a
 * roll of exactly one span never shows a seam. The two counts are coprime, so
 * every pass reads the water at a different point on the wave rather than all
 * of them landing on the same one.
 */
export interface Strip {
  amplitude : number
  gapMean   : number
  gapSpread : number
  mid       : number
  offset    : number
  passes    : number
  span      : number
  waves     : number
}

export const TAU = Math.PI * 2

export const PLATE: Plate = {
  height : 200,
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

export const STRIP: Strip = {
  amplitude : 22,
  gapMean   : 22,
  gapSpread : 5,
  mid       : 84,
  offset    : 40,
  passes    : 8,
  span      : 960,
  waves     : 7
}

export const FOOT: Foot = { base: 168, floor: 0.25, reach: 46 }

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

const period = (strip: Strip = STRIP): number => strip.span / strip.waves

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

/** What each strip's swing worked out to, since reading it samples the whole tile. */
const swings = new WeakMap<Strip, readonly [number, number]>()

/**
 * How far the water runs between its lowest and its highest, which the foot
 * reads against. The answer depends on the strip alone, and the keyframes read
 * it once per step, so it is worked out once per strip and held.
 */
const swing = (strip: Strip): readonly [number, number] => {
  const held = swings.get(strip)
  if (held) return held

  const sampled = svg.range(0, strip.span, 2).map(x => tide(x, strip))
  const found   = [Math.min(...sampled), Math.max(...sampled)] as const
  swings.set(strip, found)
  return found
}

/** The gap at one pass, scattered by the golden angle so no two runs repeat and none is zero. */
export function gapAt(index: number, strip: Strip = STRIP): number {
  return strip.gapMean + strip.gapSpread * Math.sin(index * TAU * 0.618)
}

/**
 * How tall the foot stands for the water at a place, which is the level one
 * pass read and holds until the next pass replaces it.
 */
export function holdAt(x: number, strip: Strip = STRIP, foot: Foot = FOOT): number {
  const [low, high] = swing(strip)
  return foot.reach * (foot.floor + (1 - foot.floor) * (high - tide(x, strip)) / (high - low))
}

/** Passes spaced evenly across the span and snapped to tens, so each falls on a tick. */
export function passesAt(strip: Strip = STRIP): number[] {
  return svg.range(0, strip.passes - 1, 1).map(index => strip.offset + index * spacing(strip))
}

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
 *   held     : Any further attribute the plate carries, for a drawing sized
 *     against something other than the column it sits in.
 */
export function plate(
  label    : string,
  children : readonly string[],
  spec     : { height: number, width: number } = PLATE,
  mark     = '',
  held     : Readonly<Record<string, number | string>> = {}
): string {
  return svg.el('svg', {
    'aria-label' : label,
    class        : mark ? `tr ${mark}` : 'tr',
    role         : 'img',
    ...held,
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

/** A rail at each edge, with the ladder hanging inward from both. */
export function rails(skip: readonly number[] = [], spec: Plate = PLATE): string[] {
  const { height, inset, ladder, width } = spec
  const at                               = svg.range(inset, width - inset, 10).filter(value => !skip.includes(value))
  return [
    railPair(spec),
    ...rungs(at, ladder, (step, picked) =>
      [inset, height - inset].map((edge, side) => svg.ticks(picked, edge, side === 0 ? step.reach : -step.reach)).join(' '))
  ]
}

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

/** How far apart the passes stand, and how long one wave runs, both taken from the tile. */
export const spacing = (strip: Strip = STRIP): number => strip.span / strip.passes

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
 * A semidiurnal tide under a slow spring and neap swell, which one sine never
 * looks like. Both the swell and the chop complete a whole number of turns
 * across the tile, so the wave meets itself where the tile does.
 */
export function tide(x: number, strip: Strip = STRIP): number {
  const envelope = 0.74 + 0.26 * Math.sin(TAU * x / strip.span)
  return strip.mid + strip.amplitude * envelope * Math.sin(TAU * x / period(strip))
    + 0.16 * strip.amplitude * Math.sin(2 * TAU * x / period(strip))
}

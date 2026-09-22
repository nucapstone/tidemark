import { of }                                                  from './paint.ts'
import { COAST, type Coast, PLATE, type Plate, SEA, type Sea } from './schemas.ts'
import * as svg                                                from './svg.ts'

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

const rateOf = (length: number, sea: Sea): number =>
  svg.TAU * sea.quickest * Math.sqrt(length / sea.runs[0]!.length) / length

/**
 * How far along its own cycle a run stands at a place. A wave keeps its
 * frequency as it runs ashore and gives up its length instead, so the phase is
 * gathered across a wavenumber that grows toward the near end rather than taken
 * from one wavelength throughout.
 */
const reached = (x: number, length: number, sea: Sea): number =>
  svg.TAU * sea.span / (length * sea.shorten) * Math.log(1 / (1 - sea.shorten * x / sea.span))

export function passesAt(sea: Sea = SEA): number[] {
  return svg.range(0, sea.passes - 1, 1).map(index => sea.offset + index * spacing(sea))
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
 */
export function plate(
  label    : string,
  children : readonly string[],
  spec     : { height: number, width: number } = PLATE,
  mark     = '',
  window   : svg.Box = [0, 0, spec.width, spec.height]
): string {
  return svg.el('svg', {
    'aria-label' : label,
    class        : mark ? `tr ${mark}` : 'tr',
    role         : 'img',
    viewBox      : window.map(svg.fmt).join(' '),
    xmlns        : 'http://www.w3.org/2000/svg'
  }, [`\n${children.filter(Boolean).join('\n')}\n`])
}

export const railPair = (spec: { height: number, inset: number, width: number }): string =>
  svg.el('path', {
    class : of('rail'),
    d     : [svg.level(spec.inset, 0, spec.width), svg.level(spec.height - spec.inset, 0, spec.width)].join(' ')
  })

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

export function staff(x: number, top: number, zero: number, spec: Plate = PLATE): string[] {
  return [
    svg.el('path', { class: of('rail'), d: svg.plumb(x, top, zero + 26) }),
    ...rungs(svg.range(0, zero - top, 10), spec.ladder, (step, picked) =>
      svg.ticks(picked.map(rise => zero - rise), x, step.reach, false))
  ]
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

export function swell(x: number, coast: Coast = COAST, lift = 0, phase = 0): number {
  return coast.datum - 122 - lift + 5 * Math.sin(svg.TAU * x / 140 + phase) + 1.5 * Math.sin(svg.TAU * x / 47 + 0.8 + phase)
}

export const sweptTo = (time: number, sea: Sea = SEA): number =>
  (time / sea.sweep - Math.floor(time / sea.sweep)) * sea.span

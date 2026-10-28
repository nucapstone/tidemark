import * as svg from '@tidemark/kit/drawing'

import { of }            from './paint.ts'
import * as schemas      from './schemas.ts'
import { SEA, type Sea } from '../front/strip/schemas.ts'

const bend = (...controls: readonly svg.Point[]): svg.Point[] =>
  svg.range(0, 1, 0.1).map(t => {
    const u       = 1 - t
    const weights = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3]
    const along   = (axis: 0 | 1): number =>
      weights.reduce((sum, weight, index) => sum + weight * controls[index]![axis], 0)
    return [along(0), along(1)]
  })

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

/**
 * One path per rung of the ladder, each value drawn at the coarsest rung it
 * divides, which is what keeps a rail and a staff the same ladder.
 */
export function rungs(
  values : readonly number[],
  ladder : schemas.Plate['ladder'],
  draw   : (step: schemas.Plate['ladder'][number], picked: number[]) => string
): string[] {
  const rung = (value: number) => ladder.findLast(step => value % step.every === 0) ?? ladder[0]!
  return ladder.map(step => svg.el('path', {
    class : of(step.mark),
    d     : draw(step, values.filter(value => rung(value) === step))
  }))
}

export const passesAt = (sea: Sea = SEA): number[] => svg.range(sea.offset, sea.sensor, spacing(sea))

/**
 * A drawing on its own plate, which every figure here is laid out on. The spec
 * is read for its width and its height alone, so a chart ruled in degrees
 * stands on the same plate as a drawing ruled in ticks.
 *
 * Args:
 *   label    : What the drawing shows, which a reader hears in place of it.
 *   children : The marks laid on the plate.
 *   mark     : A further class the plate carries, for a drawing with styling of
 *     its own.
 *   role     : What a screen reader takes the plate for, which is a group where
 *     the marks inside it take the focus themselves.
 *   spec     : How wide and how tall the plate is.
 *   window   : The part of the plate the drawing shows, which is all of it
 *     unless a thumbnail cuts it closer.
 */
export function plate(
  label    : string,
  children : readonly string[],
  {
    mark   = '',
    role   = 'img',
    spec   = schemas.PLATE,
    window = [0, 0, spec.width, spec.height]
  }: {
    mark?   : string
    role?   : 'group' | 'img'
    spec?   : { height: number, width: number }
    window? : svg.Box
  } = {}
): string {
  const named = { 'aria-label': label, class: mark ? `tr ${mark}` : 'tr', role }
  return svg.root(window, named, [`\n${children.filter(Boolean).join('\n')}\n`])
}

export const railPair = (spec: { height: number, inset: number, width: number }): string =>
  svg.el('path', {
    class : of('rail'),
    d     : [spec.inset, spec.height - spec.inset].map(y => svg.level(y, 0, spec.width)).join(' ')
  })

/**
 * The land in section, from the plate's far edge down to the foot of the shore.
 * Its shelf runs `shelf` inland of the shoreline, its lip a unit under the
 * pier's deck, which comes in to rest on it, and the sea floor runs out along
 * the datum.
 */
export function shoreline(
  coast : schemas.Coast = schemas.COAST,
  width : number        = schemas.SECTION.width
): svg.Point[] {
  const [edge, toe] = [coast.shoreline + coast.shelf, coast.shoreline]
  const controls    = ([
    [width, -14], [900, -10], [850, -4], [edge, 1], [790, 8], [776, 28], [toe, 50],
    [744, 82], [716, 106], [676, 122], [620, 144], [560, 156], [480, coast.datum - coast.deck]
  ] as const).map(([x, rise]) => [x, coast.deck + rise] as svg.Point)

  return svg.range(0, controls.length - 4, 3).flatMap(start => bend(...controls.slice(start, start + 4)))
}

/**
 * How far apart the places stand, which the run from the first of them to the
 * gauge sets, so the gauge is the last of the row and the lengths called out
 * beside it stand one interval on from it.
 */
export const spacing = (sea: Sea = SEA): number => (sea.sensor - sea.offset) / (sea.passes - 1)

/**
 * The tide staff a drawing's heights are read against, a rail ruled by the
 * plate's ladder from the datum at `zero` up to its top. A plate ruled by no
 * ladder stands no staff.
 */
export function staff(zero: number, spec: schemas.Plate = schemas.PLATE): string[] {
  const { ladder, staff: { foot, top, x } } = spec
  if (ladder.length === 0) return []
  return [
    svg.el('path', { class: of('rail'), d: svg.plumb(x, top, zero + foot) }),
    ...rungs(svg.range(0, zero - top, ladder[0]!.every), ladder, (step, picked) =>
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

export const swell = (x: number, { datum, swell: sea }: schemas.Coast = schemas.COAST): number =>
  datum - sea.level + sea.waves.reduce((sum, one) => sum + wave(x, one), 0)

export const sweptTo = (time: number, sea: Sea = SEA): number => time / sea.sweep % 1 * sea.span

/**
 * Where one run of a still drawing's water stands at a place, above or below
 * its level.
 */
export const wave = (x: number, { height, lag, length }: schemas.Wave): number =>
  height * Math.sin(svg.TAU * x / length + lag)

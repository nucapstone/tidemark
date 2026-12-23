/**
 * The site's coast and passes on the stage: the coast on the cycle's plate, a
 * gauge's rings, a pass's swaths and track, and SWOT flying it, each drawn by
 * the module that draws it on the site.
 */
import { type Box, type Point, distance, inserted, node, polygon } from '@tidemark/kit/drawing'

import { craft as swot } from '../../../.vitepress/lib/shared/drawing/marks.ts'
import { ringAt } from '../../../.vitepress/lib/shared/front/cycle/marks.ts'
import { Plate } from '../../../.vitepress/lib/shared/front/cycle/plate.ts'
import { type Fitting, SETTLING } from '../../../.vitepress/lib/shared/front/cycle/schemas.ts'
import { FILTER } from '../../../.vitepress/lib/shared/schedule/network.ts'
import * as schedule from '../../../.vitepress/lib/shared/schedule/schedule.ts'
import { Charted } from './coast.ts'
import { GAUGES, type Located } from './gauges.ts'
import { bearing, pointed, share } from './svg.ts'

/**
 * What the stage reads of a scene: its own ids and its groups.
 */
interface Drawn {
  g: (attributes?: Record<string, string>, parent?: Element) => SVGGElement
  id: (name: string) => string
  svg: SVGSVGElement
}

/**
 * The coast on a plate fitted inside `box` on the stage: its groups and its
 * definitions, the plate's own fit, where a place stands in the stage's units
 * and in the plate's, and the group a pass's swaths are drawn in, under the
 * land.
 */
export interface Plated {
  P: (place: Located) => Point
  box: Box
  defs: SVGDefsElement
  degrees: (place: Point) => Point
  fit: Plate
  group: SVGGElement
  inner: SVGGElement
  local: (place: Located) => Point
  names: Record<'clip' | 'edge' | 'fade' | 'shore', string>
  steps: () => SVGGElement
  top: SVGGElement
  under: SVGGElement
  world: SVGGElement
}

/**
 * The classroom board's map, for a plate that asks for it: the class its land
 * and thin coast take in place of the site's wash and pen, whether its sea is
 * the page, and the box it shows, which may run past the box its places are
 * fitted to.
 */
export interface Penned {
  land: string
  bare?: boolean
  shown?: Box
}

const MARKS = SETTLING.marks
/**
 * Where each half swath begins and ends off the nadir track, in kilometers, as
 * the schedule declares the swath.
 */
export const SWATH_KM = { inner: schedule.SWATH.inner / 1000, outer: schedule.SWATH.outer / 1000 } as const
/**
 * Each pass's two half swaths as the schedule ships them, which run two to a
 * pass in its passes' order.
 */
export const SWATH_OF: ReadonlyMap<number, readonly (readonly Point[])[]> = new Map(
  [...schedule.PASSES.keys()].map((number, index) => [
    number,
    [schedule.SWATHS[2 * index]!, schedule.SWATHS[2 * index + 1]!]
  ])
)

/**
 * The site's plate and passes, drawn with the site's own coast.
 */
export const { fitOf, plate } = platesOf(Plate)
/**
 * `fitOf` and `plate` drawing the recorded talk's coast.
 */
export const recorded = platesOf(Charted)

/**
 * The sea, the land laid over whatever is drawn under it so swaths show on water
 * alone, the land's wash and the shore's pen line, and a top for marks in the
 * stage's own units, all on the plate `fit` inside `box` on the stage. A
 * `penned` plate draws the board's map instead.
 */
function laid(box: Box, fit: Plate, sc: Drawn, penned?: Penned): Plated {
  const [bx, by, bw, bh] = box
  const [sx, sy, sw, sh] = penned?.shown ?? box
  const id = sc.id('p')
  const names = { clip: `${id}k`, edge: `${id}e`, fade: `${id}f`, shore: `${id}s` }
  const group = sc.g({ class: 'plate' })
  const clip = `<clipPath id="${id}c"><rect x="${sx}" y="${sy}" width="${sw}" height="${sh}"/></clipPath>`
  const defined = fit.defined(names, { height: bh, top: 0 })
  const defs = inserted(`<defs>${clip}${defined}</defs>`, group) as SVGDefsElement
  const inner = sc.g({ 'clip-path': `url(#${id}c)` }, group)
  if (!penned?.bare) node('rect', { class: 'tk-sea', height: bh, width: bw, x: bx, y: by }, inner)
  const world = sc.g({ transform: `translate(${bx} ${by})` }, inner)
  const under = sc.g({}, world)
  if (penned) {
    node('path', { class: penned.land, d: fit.shore, 'fill-rule': 'evenodd' }, world)
  } else {
    node('use', { class: 'tk-land', 'fill-rule': 'evenodd', href: `#${names.shore}` }, world)
    inserted(fit.coast(names), world)
  }
  const top = sc.g({}, inner)
  let swaths: SVGGElement | undefined
  return {
    P: place => {
      const [x, y] = fit.at(place)
      return [bx + x, by + y]
    },
    box: box,
    defs: defs,
    degrees: ([longitude, latitude]) => fit.at({ latitude, longitude }),
    fit: fit,
    group: group,
    inner: inner,
    local: place => fit.at(place),
    names: names,
    steps: () => (swaths ??= sc.g({ filter: `url(#${FILTER})` }, under)),
    top: top,
    under: under,
    world: world
  }
}

/**
 * The stage's plates of the class `Shored`, which draws their coast: `fitOf`
 * fits one to the places `view` frames, `pad` inside a box the size of `box`,
 * and `plate` also lays it on the stage.
 */
function platesOf(Shored: typeof Plate) {
  const fitted = (box: Box, view: readonly Located[] = GAUGES, pad = 26): Plate =>
    new Shored(view, { ...SETTLING.plate, height: box[3], pad, width: box[2] } satisfies Fitting)
  const lay = (sc: Drawn, box: Box, pad: number, view?: readonly Located[], penned?: Penned): Plated =>
    laid(box, fitted(box, view, pad), sc, penned)
  return { fitOf: fitted, plate: lay }
}

/**
 * Where a gauge falls along a pass, from zero where the satellite comes in to
 * one where it leaves.
 */
export const along = (ch: Plated, number: number, gauge: Located): number =>
  share(ch.local(gauge), ...endsOf(ch, number))

/**
 * SWOT as the site draws it, its boom across the track, `scale` of the site's
 * size.
 */
export function craft(parent: Element, scale = 1): SVGGElement {
  const group = node('g', { class: 'craft' }, parent)
  inserted(swot([0, 0]), node('g', { transform: `scale(${scale})` }, group))
  return group
}

/**
 * A pass's ground track on a plate as its two ends, in the plate's own units,
 * where the satellite comes in and where it leaves.
 */
export function endsOf(ch: Plated, number: number): [Point, Point] {
  const { track } = schedule.PASSES.get(number)!
  return [ch.degrees(track[0]!), ch.degrees(track.at(-1)!)]
}

/**
 * One pass's two half swaths on a plate, drawn through the site's steps filter
 * under the land.
 */
export function halves(sc: Drawn, ch: Plated, number: number): SVGGElement {
  const group = sc.g({ class: 'pass' }, ch.steps())
  for (const outline of SWATH_OF.get(number)!)
    node(
      'path',
      {
        class: 'tr-half',
        d: polygon(outline.map(ch.degrees))
      },
      group
    )
  return group
}

/**
 * How many of the plate's units a kilometer north of `place` spans there.
 */
export function kilometer(fit: Plate, place: Located): number {
  const north = fit.at({ latitude: place.latitude + 1 / 111.13, longitude: place.longitude })
  return distance(fit.at(place), north)
}

/**
 * The ring the `order`th pass leaves on a gauge whose dot stands `r` across,
 * spaced as the cycle spaces them.
 */
export const ringOf = (at: Point, r: number, order: number, parent: Element): SVGElement =>
  inserted(ringAt(at, (r * (MARKS.ring + MARKS.step * order)) / MARKS.dot), parent)

/**
 * Reveals a pass's swath along its track as the satellite flies it, a share
 * of the way from zero to one, with the craft at its front on the plate's top.
 * The clip's corners and the craft's place are moved in place each frame, so a
 * flight writes no new string.
 */
export function sweep(
  sc: Drawn,
  ch: Plated,
  number: number,
  group: SVGGElement,
  scale: number = 0.42
): (progress: number) => void {
  const id = sc.id('w')
  const clip = node('polygon', {}, node('clipPath', { id }, sc.svg))
  group.setAttribute('clip-path', `url(#${id})`)
  const [[ax, ay], [bx, by]] = endsOf(ch, number)
  const length = distance([ax, ay], [bx, by])
  const [ux, uy] = [(bx - ax) / length, (by - ay) / length]
  const [nx, ny] = [-uy, ux]
  const wide = 2000
  const [sx, sy] = [ax - ux * 40, ay - uy * 40]
  const corners = pointed(clip, 4)
  const sat = craft(ch.top, scale)
  const [ox, oy] = ch.box
  const pose = sat.transform.baseVal
  const [place, turn] = [sc.svg.createSVGTransform(), sc.svg.createSVGTransform()]
  turn.setRotate(bearing(ux, uy), 0, 0)
  pose.appendItem(place)
  pose.appendItem(turn)
  corners[0]!.x = sx + nx * wide
  corners[0]!.y = sy + ny * wide
  corners[1]!.x = sx - nx * wide
  corners[1]!.y = sy - ny * wide
  return progress => {
    const fx = ax + (bx - ax) * progress
    const fy = ay + (by - ay) * progress
    corners[2]!.x = fx - nx * wide
    corners[2]!.y = fy - ny * wide
    corners[3]!.x = fx + nx * wide
    corners[3]!.y = fy + ny * wide
    place.setTranslate(ox + fx, oy + fy)
    sat.style.opacity = progress > 0 && progress < 1 ? '1' : '0'
  }
}

import * as svg from '@tidemark/kit/drawing'

import { type Drawing, LENGTHS, PAINTED, of } from '../drawing/paint.ts'
import { CHART, HALF }                        from '../drawing/schemas.ts'
import { markAt }                             from '../gauges/map/coast.ts'
import { hued }                               from '../identity/palette.ts'
import { PLATE, type RingPlate }              from './ring.ts'
import * as schedule                          from './schedule.ts'

/**
 * The key the ring map's menu offers the whole network under, which no gauge's
 * key takes.
 */
export const NETWORK      = 'network'
/**
 * The custom properties a part of the ring map standing for a pass takes,
 * in the hue the satellite's height takes, which the whole network's chip and
 * every pass mark share.
 */
export const PASSES_HUED = hued(PAINTED[LENGTHS.h])
/**
 * What the network view shows, which a reader hears in place of it.
 */
export const NETWORK_SAID = 'Every gauge the catalog carries on the Maine coast, beneath the half swaths of '
                          + 'each pass that covers one'

/**
 * Every place's mark as the gauge map draws it in a file `mise draw` writes,
 * an anchor's cross or a target's ring on its seat, where the place stands on
 * the plate.
 */
const placeMarks = (plate: RingPlate): string[] =>
  schedule.PLACES.map(place => markAt(place.kind, plate.place(place), CHART, true))

/**
 * A band for each of `outlines`, every half swath of every pass that covers a
 * gauge where none are named. Each outline is set on the plate point by point
 * and joined there, since d3-geo reads a ring winding counterclockwise as the
 * sphere outside it, and the outline of a half swath on the left of its track
 * winds that way.
 */
export const swathBands = (plate: RingPlate, outlines = schedule.SWATHS): string[] => outlines.map(outline =>
  svg.el('path', {
    class : of('half'),
    d     : svg.polygon(outline.map(plate.project))
  }))

/**
 * How far a pass's track leans from north on the plate, as its run over its
 * rise, the median over every pass the schedule holds.
 */
const LEAN = [...PLATE.tracks.values()]
  .map(track => Math.abs((track.at(-1)![0] - track[0]![0]) / (track.at(-1)![1] - track[0]![1])))
  .toSorted((one, other) => one - other)[Math.floor(PLATE.tracks.size / 2)]!

/**
 * The id the filter the half swaths are drawn through goes under.
 */
export const FILTER = 'tr-steps'
/**
 * The counts of half swaths the water lies under, one to four.
 */
const COUNTS = [1, 2, 3, 4] as const
/**
 * How much of the accent the water takes under one to four half swaths, evenly
 * apart, so each count of passes reads as a step of its own.
 */
export const STEPS = [0.15, 0.32, 0.49, 0.66] as const
/**
 * How much of the water one to four half swaths laid over one another cover.
 */
const COVERS = COUNTS.map(count => 1 - (1 - HALF) ** count)

/**
 * The step the water takes where half swaths cover `cover` of it, meaning the
 * share of the count whose cover lies nearest, or none where the cover falls
 * short of half of one half swath's.
 */
function stepOf(cover: number): number {
  if (cover < COVERS[0]! / 2) return 0
  const apart = COVERS.map(one => Math.abs(one - cover))
  return STEPS[apart.indexOf(Math.min(...apart))]!
}

/**
 * The filter the half swaths are drawn through, which sets the water under any
 * count of them to that count's step. It reads how much of each pixel the half
 * swaths cover in `bands` equal bands, and maps each band to the step whose
 * cover lies nearest the band's middle, leaving the accent's color as it is.
 */
export function stepsFilter(bands = 32): string {
  const steps = Array.from({ length: bands }, (_, band) => svg.fixed(stepOf((band + 0.5) / bands), 2))
  return svg.el('filter', { 'color-interpolation-filters': 'sRGB', 'id': FILTER }, [
    svg.el('feComponentTransfer', {}, [svg.el('feFuncA', { tableValues: steps.join(' '), type: 'discrete' })])
  ])
}

/**
 * The half swaths `bands` draws, every pass's that covers a gauge where none
 * are given, in one group drawn through the steps filter.
 */
export const halves = (plate: RingPlate = PLATE, bands = swathBands(plate)): string =>
  svg.el('g', { filter: `url(#${FILTER})` }, bands)

/**
 * The glyph a key and a menu show for a half swath, two neighboring diamonds of
 * the lattice the half swaths cut on the plate, each as much narrower than it
 * is tall as the passes' tracks lean, the one where a northbound and a
 * southbound half swath overlap washed and the water beside it left open,
 * sized by the classes `sized` the widget setting it gives its root.
 */
export function pairMark(sized = ''): string {
  const wide    = 9.6 * LEAN
  const diamond = (x: number): svg.Point[] => [[x, 1.4], [x + wide, 11], [x, 20.6], [x - wide, 11]]
  const pair    = [diamond(7 - wide), diamond(7 + wide)]
  return svg.root([0, 0, 14, 22], { 'aria-hidden': 'true', 'class': `tr ${sized}`.trim() }, [
    svg.el('path', { class: of('pair-cell'), d: svg.polygon(pair[0]!) }),
    ...pair.map(points => svg.el('path', { class: of('pair-edge'), d: svg.polygon(points) }))
  ])
}

/**
 * One step of the bar the key shows, the water under `count` half swaths.
 */
const segment = (count: number, mark: string): string =>
  svg.el('rect', { class: mark, height: 12, width: 17, x: (count - 1) * 17 })

/**
 * The water under one to four half swaths in four steps side by side, drawn
 * through the steps filter as the map draws it, which the key shows in place
 * of the half swath's name, its root dressed in the classes `dressed` the
 * widget setting it gives.
 */
export function stepsMark(dressed = ''): string {
  const laid = COUNTS.flatMap(count => COUNTS.slice(0, count).map(() => segment(count, of('half'))))
  return svg.root([0, 0, 68, 12], { 'aria-hidden': 'true', 'class': `tr ${dressed}`.trim() }, [
    ...COUNTS.map(count => segment(count, of('coast-sea'))),
    svg.el('g', { filter: `url(#${FILTER})` }, laid),
    ...COUNTS.slice(1).map(count => svg.el('path', { class: of('steps-seam'), d: svg.plumb((count - 1) * 17, 0, 12) }))
  ])
}

/**
 * The whole network at rest on the ring map's plate, which `mise draw` writes
 * as the file the schedule page embeds and the ring map draws in its place. It
 * lays a band for each half swath of every pass that covers a gauge over the
 * sea, stepped by the steps filter, then the land over the bands, so they show
 * only where the swaths reach water, then every place's mark on the shore.
 *
 * Args:
 *   plate  : The plate the network is drawn on.
 *   halved : The half swaths laid over the sea, every pass's through the steps
 *     filter where none are given.
 */
export function networkAtRest(plate: RingPlate = PLATE, halved = halves(plate)): Drawing {
  return {
    box   : [0, 0, plate.width, plate.height],
    label : NETWORK_SAID,
    marks : [
      svg.el('defs', {}, [stepsFilter()]),
      svg.el('rect', { class: of('sea'), height: plate.height, width: plate.width }),
      halved,
      svg.el('path', { 'class': of('paper'), 'd': plate.shore, 'fill-rule': 'evenodd' }),
      ...placeMarks(plate)
    ]
  }
}

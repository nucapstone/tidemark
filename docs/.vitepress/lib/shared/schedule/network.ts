import { type Drawing, of }      from '../drawing/paint.ts'
import { markAt }                from '../gauges/coast.ts'
import { PLATE, type RingPlate } from './ring.ts'
import * as schedule             from './schedule.ts'
import * as svg                  from '../svg.ts'

/**
 * The classes the water and the land take, the drawings' own marks in a file
 * `mise draw` writes and the coast's classes on the site, where the ring map
 * draws them.
 */
interface Ground {
  land : string
  sea  : string
}

/**
 * The key the ring map's menu offers the whole network under, which no gauge's
 * key takes.
 */
export const NETWORK      = 'network'
/**
 * What the network view shows, which a reader hears in place of it.
 */
export const NETWORK_SAID = 'Every gauge the catalog carries on the Maine coast, beneath the half swaths of '
                          + 'each pass that covers one'
/**
 * The water and the land in a file `mise draw` writes, the drawings' own sea
 * and the land left as paper.
 */
const PAPER: Ground       = { land: of('paper'), sea: of('sea') }

/**
 * Every place's mark as the gauge map draws it, an anchor's cross or a target's
 * ring on its seat, where the place stands on the plate.
 */
const placeMarks = (plate: RingPlate): string[] =>
  schedule.PLACES.map(place => markAt(place.kind, plate.place(place)))

/**
 * A band for each half swath of every pass that covers a gauge. Each outline is
 * set on the plate point by point and joined there, since d3-geo reads a ring
 * winding counterclockwise as the sphere outside it, and the outline of a half
 * swath on the left of its track winds that way.
 */
const swathBands = (plate: RingPlate): string[] => schedule.SWATHS.map(outline =>
  svg.el('path', {
    class : of('half'),
    d     : svg.polygon(outline.map(plate.project))
  }))

/**
 * The glyph a key shows for a half swath, two bands overlapping as the half
 * swaths of two passes do on the map, deeper where they overlap.
 */
export const bandMark = (): string =>
  svg.root([0, 0, 18, 18], { 'aria-hidden': 'true', 'class': 'tr' }, [
    svg.el('rect', { class: of('half'), height: 8, width: 16, x: 1, y: 2 }),
    svg.el('rect', { class: of('half'), height: 8, width: 16, x: 1, y: 8 })
  ])

/**
 * The whole network at rest on the ring map's plate, which the ring map draws
 * as its view of the network and `mise draw` writes as the file the schedule
 * page embeds. It lays a band for each half swath of every pass that covers a
 * gauge over the sea, then the land over the bands, so they show only where
 * the swaths reach water, then every place's mark on the shore.
 *
 * Args:
 *   ground : The classes the water and the land take.
 *   plate  : The plate the network is drawn on.
 */
export function networkAtRest(ground: Ground = PAPER, plate: RingPlate = PLATE): Drawing {
  return {
    box   : [0, 0, plate.width, plate.height],
    label : NETWORK_SAID,
    marks : [
      svg.el('rect', { class: ground.sea, height: plate.height, width: plate.width }),
      ...swathBands(plate),
      svg.el('path', { 'class': ground.land, 'd': plate.shore, 'fill-rule': 'evenodd' }),
      ...placeMarks(plate)
    ]
  }
}

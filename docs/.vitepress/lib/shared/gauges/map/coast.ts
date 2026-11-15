import * as svg from '@tidemark/kit/drawing'
import {
  type GeoGeometryObjects,
  type GeoPermissibleObjects,
  type GeoStreamWrapper,
  geoBounds,
  geoMercator,
  geoPath,
  geoTransform
} from 'd3-geo'

import { closure }                     from '../../common/closure.ts'
import { summed }                      from '../../common/columns.ts'
import coastline                       from '../../../data/coastline.json' with { type: 'json' }
import { of }                          from '../../drawing/paint.ts'
import * as recorder                   from '../../drawing/recorder.ts'
import { CHART, type Chart }           from '../../drawing/schemas.ts'
import { kindOf, marked, seat, stand } from './pins.ts'
import * as gauges                     from './stations.ts'

export type Located = Pick<gauges.Station, 'latitude' | 'longitude'>

export interface Mapping {
  locate : (point: svg.Point) => [number, number]
  place  : (station: Located) => svg.Point
  trace  : (shape: GeoPermissibleObjects) => string
}

interface Placed {
  drawn  : svg.Point
  site   : readonly gauges.Station[]
  stands : svg.Point
}

/**
 * The land around the Gulf of Maine, in degrees, as one ring for the mainland
 * and one for each island, merged from the cartographic boundaries the United
 * States Census Bureau publishes at 1:500,000 for Maine, New Hampshire, and
 * Massachusetts and those Statistics Canada publishes for New Brunswick,
 * Quebec, and Nova Scotia, with the lines between them removed and the whole
 * cut to a box around the gulf. The box's edges are no part of the shore, so a
 * drawing that reaches past the box, as the network's cycle does on a tall
 * plate, keeps the shore's pen line inside it. Both agencies' files are clipped
 * to the shoreline, unlike the legal boundary, which runs offshore and would
 * place every gauge inland of it. Points nearer than about sixty meters to the
 * line between their neighbors are dropped, which is under a pixel at the scale
 * the maps are drawn to, and a rock too small to read at that scale is left
 * out. The file writes each ring's longitudes and latitudes in turn as whole
 * ten-thousandths of a degree, each the difference from the point before.
 */
export const COASTLINE: readonly (readonly svg.Point[])[] = coastline.map(ring => {
  const longitudes = summed(ring.filter((_, index) => index % 2 === 0))
  const latitudes  = summed(ring.filter((_, index) => index % 2 === 1))
  return longitudes.map((longitude, index) => [longitude / 1e4, latitudes[index]! / 1e4] as const)
})
const PLATE = 'tm-coast-plate'
/**
 * The shore as one shape the projection can trace or test a gauge against.
 */
export const SHORE: GeoGeometryObjects = {
  coordinates : COASTLINE.map(ring => [ring.map(point => [...point])]),
  type        : 'MultiPolygon'
}

/**
 * A transform passing each ring of the coast on with every point nearer than
 * `gap` to the last one kept left out, and leaving out a ring that keeps fewer
 * than three, `gap` counted in the units of the plane the coast is projected
 * onto.
 */
export function thinning(gap: number): GeoStreamWrapper {
  let kept: svg.Point[] = []
  return geoTransform({
    lineEnd() {
      if (kept.length < 3) return
      this.stream.lineStart()
      for (const [x, y] of kept) this.stream.point(x, y)
      this.stream.lineEnd()
    },
    lineStart() {
      kept = []
    },
    point(x, y) {
      if (kept.length === 0 || svg.distance(kept.at(-1)!, [x, y]) >= gap) kept.push([x, y])
    }
  })
}

/**
 * The sites near enough to cover one another, gathered through every chain of
 * neighbors, each crowd led by its lowest index and then in the order it was
 * reached.
 */
function crowds(at: readonly svg.Point[], spec: Chart): number[][] {
  const near = (one: number): number[] =>
    [...at.keys()].filter(other => svg.distance(at[one]!, at[other]!) <= spec.pin.seat * 2)

  return at
    .map((_, index) => closure(index, near))
    .filter((crowd, index) => Math.min(...crowd) === index)
    .map(crowd => Array.from(crowd))
}

/**
 * The line a pin the map moved off its own position runs back to where the
 * gauge stands, with a dot marking that position. It is drawn beneath every
 * pin rather than inside its own, so the position it marks holds still while
 * the pin grows under a reader's pointer.
 */
function leader({ drawn, stands }: Placed, { pin: sized } = CHART): string {
  return drawn === stands ? '' : [
    svg.el('path', { class: of('leader'), d: svg.trail([stands, drawn]) }),
    svg.circle(stands, sized.dot, { class: of('leader') })
  ].join('')
}

/**
 * A gauge whose vertical reference is established, against one whose is not. A
 * seat behind each one lifts it off the shore, so what a reader can point at
 * reads as the figure and the coast reads as the ground it sits on. Each pin
 * takes the focus under its place's name, so a reader holding it with the
 * keyboard opens its card the way a pointer does.
 */
function pin({ drawn, site }: Placed, { pin: sized } = CHART): string {
  const place = site[0]!
  const kind  = kindOf(site)

  return svg.el('g', {
    'aria-label'   : place.name,
    ...marked(kind),
    'data-station' : place.station,
    role           : 'button',
    tabindex       : 0
  }, [
    seat(drawn, sized),
    svg.circle(drawn, sized.reach, { class: of('reach') }),
    stand(kind, drawn, sized.mark)
  ])
}

/**
 * Where each site's pin is drawn. A site standing on its own is drawn where it
 * is, whereas sites near enough to cover one another are fanned around the
 * point they crowd, each keeping the position it stands for. The pins run from
 * west to east, which is the order a keyboard reaches them in, so tabbing
 * follows the coast rather than the alphabet.
 *
 * Args:
 *   given : The gauges the map draws.
 *   place : Where a gauge falls on the plate.
 *   spec  : The plate they are drawn on, which sets how near two sites crowd
 *     and how far apart they fan.
 */
function placed(
  given : readonly gauges.Station[],
  place : (one: gauges.Station) => svg.Point,
  spec  : Chart
): Placed[] {
  const held = gauges.sites(given)
  const at   = held.map(site => place(site[0]!))
  const laid = crowds(at, spec).flatMap(crowd => crowd.map((index, turn): Placed => {
    const stands = at[index]!
    if (crowd.length === 1) return { drawn: stands, site: held[index]!, stands }
    const angle  = svg.TAU * turn / crowd.length - svg.TAU / 4
    const middle = (axis: 0 | 1): number => crowd.reduce((sum, one) => sum + at[one]![axis], 0) / crowd.length
    return {
      drawn  : [middle(0) + spec.fanned * Math.cos(angle), middle(1) + spec.fanned * Math.sin(angle)],
      site   : held[index]!,
      stands : stands
    }
  }))

  return laid.toSorted((one, other) => one.stands[0] - other.stands[0])
}

/**
 * A whole degree's ticks along two opposite borders, each pointing in toward
 * the map.
 */
const rim = (at: readonly number[], near: number, far: number, spec: Chart, across = true): string =>
  svg.el('path', {
    class : of('tick-top'),
    d     : [svg.ticks(at, near, spec.tick, across), svg.ticks(at, far, -spec.tick, across)].join(' ')
  })

/**
 * Where the gauges spread, in degrees, which is what the map is scaled to
 * rather than any boundary of the state. The coast is whatever the stations
 * themselves trace out.
 */
const spread = (given: readonly gauges.Station[]): GeoGeometryObjects => ({
  coordinates : given.map(lonLat),
  type        : 'MultiPoint'
})

const whole = (from: number, to: number): number[] => svg.range(Math.ceil(from), Math.floor(to), 1)

/**
 * Every gauge the catalog carries, each at its own position, on a plate ruled
 * in whole degrees with the state's own outline behind them. The shore is drawn
 * through the same projection the gauges are placed by, so a gauge that sits on
 * a headland is drawn on that headland.
 *
 * Args:
 *   given  : The gauges to draw, which the catalog supplies.
 *   spec   : The plate they are drawn on.
 *   window : The part of the plate the chart shows, which is all of it unless a
 *     thumbnail cuts it closer.
 */
export function coastChart(
  given  : readonly gauges.Station[] = gauges.STATIONS,
  spec   : Chart                     = CHART,
  window : svg.Box                   = [0, 0, spec.width, spec.height]
): string {
  const { place, trace }               = mapping(given, spec)
  const [[west, south], [east, north]] = geoBounds(spread(given))
  const frame                          = { height: spec.height, width: spec.width, x: 0, y: 0 }
  const pins                           = placed(given, place, spec)
  const shore                          = trace(SHORE)

  const meridians = whole(west, east).map(longitude =>
    place({ latitude: north, longitude })[0])
  const parallels = whole(south, north).map(latitude =>
    place({ latitude, longitude: west })[1])

  return recorder.plate(
      `Every tide gauge the catalog carries, ${given.length} of them, each at its own position `
    + 'along the Maine coast, where gauges too near one another to point at separately are '
    + 'drawn apart and joined back to the place they share',
    [
      svg.el('defs', {}, [svg.el('clipPath', { id: PLATE }, [svg.el('rect', frame)])]),
      svg.el('g', { 'class': of('shore'), 'clip-path': `url(#${PLATE})` }, [
        svg.el('rect', { class: of('coast-sea'), ...frame }),
        svg.el('path', { 'class': of('coast-land'), 'd': shore, 'fill-rule': 'evenodd' }),
        svg.el('path', { class: of('ground'), d: shore })
      ]),
      recorder.railPair(spec),
      rim(meridians, spec.inset, spec.height - spec.inset, spec),
      rim(parallels, 0, spec.width, spec, false),
      ...pins.map(one => leader(one, spec)),
      ...pins.map(one => pin(one, spec))
    ],
    { role: 'group', spec, window }
  )
}

export const lonLat = ({ latitude, longitude }: Located): [number, number] => [longitude, latitude]

/**
 * Places a gauge on the plate, and traces a shape through the same conformal
 * projection, so every bearing between two gauges is the bearing on the coast
 * and scale varies by about two parts in a hundred across it, beside the
 * longitude and latitude a point on the plate stands for.
 *
 * Args:
 *   given : The gauges the map is drawn around, which set its bounds.
 *   spec  : The plate they are drawn on.
 */
export function mapping(
  given : readonly gauges.Station[]                  = gauges.STATIONS,
  spec  : Pick<Chart, 'height' | 'margin' | 'width'> = CHART
): Mapping {
  const fitted = geoMercator().fitExtent(
    [[spec.margin, spec.margin], [spec.width - spec.margin, spec.height - spec.margin]],
    spread(given)
  )
  const traced = geoPath(fitted).digits(2)

  return {
    locate : point => fitted.invert!([...point])!,
    place  : station => fitted(lonLat(station))! as svg.Point,
    trace  : shape => traced(shape) ?? ''
  }
}

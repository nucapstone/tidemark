import { type GeoGeometryObjects, type GeoPermissibleObjects, geoBounds, geoMercator, geoPath } from 'd3-geo'

import { closure }           from './closure.ts'
import coastline             from './coastline.json' with { type: 'json' }
import { of }                from './paint.ts'
import * as recorder         from './recorder.ts'
import { CHART, type Chart } from './schemas.ts'
import * as gauges           from './stations.ts'
import * as svg              from './svg.ts'

export interface Mapping {
  place : (station: Pick<gauges.Station, 'latitude' | 'longitude'>) => svg.Point
  trace : (shape: GeoPermissibleObjects) => string
}

interface Placed {
  drawn  : svg.Point
  site   : readonly gauges.Station[]
  stands : svg.Point
}

/**
 * Maine's shore, in degrees, as one ring for the mainland and one for each
 * island, taken from the cartographic boundary the United States Census Bureau
 * publishes for the state at 1:500,000. That file is clipped to the shoreline,
 * unlike the legal boundary, which runs offshore and would place every gauge
 * inland of it. Points nearer than about sixty meters to the line between their
 * neighbors are dropped, which is under a pixel at the scale this map is drawn
 * to, and a rock too small to read at that scale is left out.
 */
export const COASTLINE: readonly (readonly svg.Point[])[] = coastline as unknown as svg.Point[][]
const PLATE = 'tm-coast-plate'

/**
 * Where the gauges spread, in degrees, which is what the map is scaled to
 * rather than any boundary of the state. The coast is whatever the stations
 * themselves trace out.
 */
const spread = (given: readonly gauges.Station[]): GeoGeometryObjects => ({
  coordinates : given.map(one => [one.longitude, one.latitude]),
  type        : 'MultiPoint'
})

/**
 * The mark one kind of gauge carries, a cross where its vertical reference is
 * established, a ring where it is not, and the same cross turned onto its
 * corner where NOAA has removed the station. The map draws it at a position
 * and the key draws it in a glyph, so the two can never drift apart, and the
 * turn is taken about the mark's own center, which keeps all three inside the
 * one seat and reading apart at the size the key draws them.
 *
 * Args:
 *   kind   : Which of the three marks this gauge takes.
 *   center : Where the mark is drawn.
 *   reach  : How far the mark runs from its own center.
 */
const stand = (kind: gauges.Mark, [x, y]: svg.Point, reach: number): string => kind === 'target'
  ? svg.el('circle', { cx: x, cy: y, r: reach })
  : svg.el('path', {
    d : [svg.ticks([y], x - reach, reach * 2, false), svg.ticks([x], y - reach, reach * 2)].join(' '),
    ...kind === 'retired' ? { transform: `rotate(45 ${svg.xy([x, y])})` } : {}
  })

const seat = ([x, y]: svg.Point, sized: Chart['pin']): string =>
  svg.el('circle', { class: 'tm-pin-seat', cx: x, cy: y, r: sized.seat })

const marked = (kind: gauges.Mark): string =>
  `tm-pin ${of(kind === 'target' ? 'target' : 'anchor')}${kind === 'retired' ? ' tm-pin-retired' : ''}`

const kindOf = (site: readonly gauges.Station[]): gauges.Mark => {
  if (site.some(one => one.retired)) return 'retired'
  return site[0]!.anchor ? 'anchor' : 'target'
}

/**
 * The sites near enough to cover one another, gathered through every chain of
 * neighbors, each crowd led by its lowest index and then in the order it was
 * reached.
 */
function crowds(at: readonly svg.Point[], spec: Chart): number[][] {
  const near = (one: number): number[] =>
    [...at.keys()].filter(other => svg.distance(at[one]!, at[other]!) <= spec.crowded)

  return at
    .map((_, index) => closure(index, near))
    .filter((crowd, index) => Math.min(...crowd) === index)
    .map(crowd => Array.from(crowd))
}

/**
 * Where each site's pin is drawn. A site standing on its own is drawn where it
 * is, whereas sites near enough to cover one another are fanned around the
 * point they crowd, each keeping the position it stands for.
 *
 * Args:
 *   given : The gauges the map draws.
 *   place : Where a gauge falls on the plate.
 */
function placed(
  given : readonly gauges.Station[],
  place : (one: gauges.Station) => svg.Point,
  spec  : Chart
): Placed[] {
  const held = gauges.sites(given)
  const at   = held.map(site => place(site[0]!))

  return crowds(at, spec).flatMap(crowd => crowd.map((index, turn) => {
    const stands = at[index]!
    if (crowd.length === 1) return { drawn: stands, site: held[index]!, stands }
    const angle  = svg.TAU * turn / crowd.length - svg.TAU / 4
    const middle = (axis: 0 | 1): number => crowd.reduce((sum, one) => sum + at[one]![axis], 0) / crowd.length
    return {
      drawn : [middle(0) + spec.fanned * Math.cos(angle), middle(1) + spec.fanned * Math.sin(angle)],
      site  : held[index]!,
      stands
    }
  }))
}

/**
 * A gauge whose vertical reference is established, against one whose is not.
 * A seat behind each one lifts it off the shore, so what a reader can point at
 * reads as the figure and the coast reads as the ground it sits on. A pin the
 * map moved off its own position carries a leader back to where the gauge
 * stands, with a dot marking that position.
 */
function pin({ drawn, site, stands }: Placed, { pin: sized } = CHART): string {
  const kind = kindOf(site)
  const lead = drawn === stands ? [] : [
    svg.el('path', { class: of('leader'), d: svg.trail([stands, drawn]) }),
    svg.el('circle', { class: of('leader'), cx: stands[0], cy: stands[1], r: sized.dot })
  ]

  return svg.el('g', {
    class          : marked(kind),
    'data-station' : site[0]!.station
  }, [
    ...lead,
    seat(drawn, sized),
    svg.el('circle', { class: of('reach'), cx: drawn[0], cy: drawn[1], r: sized.reach }),
    stand(kind, drawn, sized.mark)
  ])
}

const whole = (from: number, to: number): number[] => svg.range(Math.ceil(from), Math.floor(to), 1)

/** A whole degree's ticks along two opposite borders, each pointing in toward the map. */
const rim = (at: readonly number[], near: number, far: number, spec: Chart, across = true): string =>
  svg.el('path', {
    class : of('tick-top'),
    d     : [svg.ticks(at, near, spec.tick, across), svg.ticks(at, far, -spec.tick, across)].join(' ')
  })

/**
 * Every gauge the catalog carries, each at its own position, on a plate ruled
 * in whole degrees with the state's own outline behind them. The shore is
 * drawn through the same projection the gauges are placed by, so a gauge that
 * sits on a headland is drawn on that headland.
 *
 * Args:
 *   given : The gauges to draw, which the catalog supplies.
 *   spec  : The plate they are drawn on.
 */
export function coastChart(
  given : readonly gauges.Station[] = gauges.STATIONS,
  spec  : Chart = CHART
): string {
  const { place, trace }               = mapping(given, spec)
  const [[west, south], [east, north]] = geoBounds(spread(given))
  const frame                          = { height: spec.height, width: spec.width, x: 0, y: 0 }
  const shore                          = trace({
    coordinates : COASTLINE.map(ring => [ring]) as [number, number][][][],
    type        : 'MultiPolygon'
  })

  const meridians = whole(west, east).map(longitude =>
    place({ latitude: north, longitude })[0])
  const parallels = whole(south, north).map(latitude =>
    place({ latitude, longitude: west })[1])

  return recorder.plate(
    `Every tide gauge the catalog carries, ${given.length} of them, each at its own position `
    + 'along the Maine coast, where gauges too near one another to point at separately are '
    + 'drawn apart and joined back to the place they share',
    [
      svg.el('defs', {}, [
        svg.el('clipPath', { id: PLATE }, [svg.el('rect', frame)])
      ]),
      svg.el('g', { class: 'tm-shore', 'clip-path': `url(#${PLATE})` }, [
        svg.el('rect', { class: 'tm-coast-sea', ...frame }),
        svg.el('path', { class: 'tm-coast-land', d: shore, 'fill-rule': 'evenodd' }),
        svg.el('path', { class: of('ground'), d: shore })
      ]),
      recorder.railPair(spec),
      rim(meridians, spec.inset, spec.height - spec.inset, spec),
      rim(parallels, 0, spec.width, spec, false),
      ...placed(given, place, spec).map(one => pin(one, spec))
    ],
    spec,
    'tm-chart'
  )
}

/**
 * The glyph the key shows for one mark, drawn as the map draws the gauge
 * itself. A removed gauge is drawn on the anchor's mark, since the catalog
 * reads a removal date off the CO-OPS record and every station it reads one
 * for is a reference gauge.
 */
export function keyMark(mark: gauges.Mark): string {
  const sized  = CHART.pin
  const middle = [sized.key / 2, sized.key / 2] as const
  return svg.el('svg', {
    'aria-hidden' : 'true',
    class         : `tr ${marked(mark)}`,
    viewBox       : [0, 0, sized.key, sized.key].join(' '),
    xmlns         : 'http://www.w3.org/2000/svg'
  }, [seat(middle, sized), stand(mark, middle, sized.mark)])
}

/**
 * Places a gauge on the plate, and traces a shape through the same
 * projection. The map is conformal, so every bearing between two gauges is the
 * bearing between them on the coast and no stretch of the shore is distorted
 * in shape. Scale cannot also be held exactly, since no
 * flat map of a curved surface holds both, and over this coast it varies by
 * about two parts in a hundred.
 *
 * Args:
 *   given : The gauges the map is drawn around, which set its bounds.
 *   spec  : The plate they are drawn on.
 */
export function mapping(
  given: readonly gauges.Station[] = gauges.STATIONS,
  spec: Chart = CHART
): Mapping {
  const fitted = geoMercator().fitExtent(
    [[spec.margin, spec.margin], [spec.width - spec.margin, spec.height - spec.margin]],
    spread(given)
  )
  const traced = geoPath(fitted).digits(2)

  return {
    place : ({ latitude, longitude }) => fitted([longitude, latitude])! as svg.Point,
    trace : shape => traced(shape) ?? ''
  }
}

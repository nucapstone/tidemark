import { type GeoGeometryObjects, type GeoPermissibleObjects, geoBounds, geoMercator, geoPath } from 'd3-geo'

import { of }        from './paint.ts'
import coastline     from './coastline.json' with { type: 'json' }
import * as recorder from './recorder.ts'
import * as gauges   from './stations.ts'
import * as svg      from './svg.ts'

/** The plate the map is drawn on, and how much room a pin needs outside the outermost gauge. */
export interface Chart {
  height : number
  inset  : number
  margin : number
  width  : number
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

// The plate takes the shape the gauges themselves cover, so they fill it rather
// than crowding a band across its middle.
export const CHART: Chart = { height: 494, inset: 14, margin: 26, width: 720 }

/** The clip the shore is drawn inside, so the state runs to the plate's edge and no further. */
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
const stand = (kind: gauges.Mark, [x, y]: svg.Point, reach = 4): string => kind === 'target'
  ? svg.el('circle', { cx: svg.fmt(x), cy: svg.fmt(y), r: svg.fmt(reach) })
  : svg.el('path', {
    d : [svg.ticks([y], x - reach, reach * 2, false), svg.ticks([x], y - reach, reach * 2)].join(' '),
    ...kind === 'retired' ? { transform: `rotate(45 ${svg.fmt(x)} ${svg.fmt(y)})` } : {}
  })

/** The classes one mark is drawn under, which the map and the key both take from here. */
const marked = (kind: gauges.Mark): string =>
  `tm-pin ${of(kind === 'target' ? 'target' : 'anchor')}${kind === 'retired' ? ' tm-pin-retired' : ''}`

/** Which mark a place takes, a removal standing ahead of the kind of gauge it was. */
const kindOf = (site: readonly gauges.Station[]): gauges.Mark => {
  if (site.some(one => one.retired)) return 'retired'
  return site[0]!.anchor ? 'anchor' : 'target'
}

/**
 * How near two pins may fall before the map draws them apart, which is the
 * width of the mark a pin carries, since below it one mark covers the other.
 */
const CROWDED = 8

/** How far a crowded pin moves off its own position, which its leader then runs back along. */
const FANNED = 10

/** One site's pin, at the point the map draws it beside the point it stands for. */
interface Placed {
  drawn  : svg.Point
  site   : readonly gauges.Station[]
  stands : svg.Point
}

/** The sites whose seats would cover one another, gathered so the map can fan them apart. */
function crowds(at: readonly svg.Point[]): number[][] {
  const near  = (one: number, other: number): boolean =>
    Math.hypot(at[one]![0] - at[other]![0], at[one]![1] - at[other]![1]) <= CROWDED
  const taken = new Set<number>()

  return at.flatMap((_, index) => {
    if (taken.has(index)) return []
    const crowd = [index]
    taken.add(index)
    for (let read = 0; read < crowd.length; read += 1) {
      for (const [other] of at.entries()) {
        if (taken.has(other) || !near(crowd[read]!, other)) continue
        crowd.push(other)
        taken.add(other)
      }
    }
    return [crowd]
  })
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
function placed(given: readonly gauges.Station[], place: (one: gauges.Station) => svg.Point): Placed[] {
  const held = gauges.sites(given)
  const at   = held.map(site => place(site[0]!))

  return crowds(at).flatMap(crowd => crowd.map((index, turn) => {
    const stands = at[index]!
    if (crowd.length === 1) return { drawn: stands, site: held[index]!, stands }
    const middle = [0, 1].map(axis =>
      crowd.reduce((sum, one) => sum + at[one]![axis]!, 0) / crowd.length)
    const angle  = recorder.TAU * turn / crowd.length - recorder.TAU / 4
    return {
      drawn  : [middle[0]! + FANNED * Math.cos(angle), middle[1]! + FANNED * Math.sin(angle)] as svg.Point,
      site   : held[index]!,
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
function pin({ drawn, site, stands }: Placed): string {
  const [x, y]   = drawn
  const [at, on] = stands
  const kind     = kindOf(site)
  const lead     = drawn === stands ? [] : [
    svg.el('path', { class: of('leader'), d: `M${svg.fmt(at)} ${svg.fmt(on)} L${svg.fmt(x)} ${svg.fmt(y)}` }),
    svg.el('circle', { class: of('leader'), cx: svg.fmt(at), cy: svg.fmt(on), r: 1 })
  ]

  return svg.el('g', {
    class          : marked(kind),
    'data-station' : site[0]!.station
  }, [
    ...lead,
    svg.el('circle', { class: 'tm-pin-seat', cx: svg.fmt(x), cy: svg.fmt(y), r: 7.5 }),
    svg.el('circle', { class: of('reach'), cx: svg.fmt(x), cy: svg.fmt(y), r: 13 }),
    stand(kind, [x, y])
  ])
}

/** Every whole degree between two bounds, which is what the plate is ruled in. */
const whole = (from: number, to: number): number[] => svg.range(Math.ceil(from), Math.floor(to), 1)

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
export function coastChart(given: readonly gauges.Station[] = gauges.STATIONS, spec: Chart = CHART): string {
  const { place, trace }               = mapping(given, spec)
  const [[west, south], [east, north]] = geoBounds(spread(given))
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
        svg.el('clipPath', { id: PLATE }, [svg.el('rect', { height: spec.height, width: spec.width, x: 0, y: 0 })])
      ]),
      // A chart tones the water and leaves the land as paper, which is the way round
      // that puts the gauges on the edge a reader is looking for.
      svg.el('g', { class: 'tm-shore', 'clip-path': `url(#${PLATE})` }, [
        svg.el('rect', { class: 'tm-coast-sea', height: spec.height, width: spec.width, x: 0, y: 0 }),
        svg.el('path', { class: 'tm-coast-land', d: shore, 'fill-rule': 'evenodd' }),
        svg.el('path', { class: of('ground'), d: shore })
      ]),
      recorder.railPair(spec),
      svg.el('path', { class: of('tick-top'), d: [
        svg.ticks(meridians, spec.inset, 7),
        svg.ticks(meridians, spec.height - spec.inset, -7)
      ].join(' ') }),
      svg.el('path', { class: of('tick-top'), d: [
        svg.ticks(parallels, 0, 7, false),
        svg.ticks(parallels, spec.width, -7, false)
      ].join(' ') }),
      ...placed(given, place).map(pin)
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
export const keyMark = (mark: gauges.Mark): string => svg.el('svg', {
  'aria-hidden' : 'true',
  class         : `tr ${marked(mark)}`,
  viewBox       : '0 0 18 18',
  xmlns         : 'http://www.w3.org/2000/svg'
}, [
  svg.el('circle', { class: 'tm-pin-seat', cx: 9, cy: 9, r: 7.5 }),
  stand(mark, [9, 9])
])

/** What the map gives a caller, which is where one gauge sits and how a shape is traced. */
export interface Mapping {
  place : (station: Pick<gauges.Station, 'latitude' | 'longitude'>) => svg.Point
  trace : (shape: GeoPermissibleObjects) => string
}

/**
 * Places a gauge on the plate, and traces a shape through the same projection. The map is conformal, so every bearing between
 * two gauges is the bearing between them on the coast and no stretch of the
 * shore is distorted in shape. Scale cannot also be held exactly, since no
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

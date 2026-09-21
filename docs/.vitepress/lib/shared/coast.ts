import { of }        from './paint.ts'
import coastline     from './coastline.json' with { type: 'json' }
import * as recorder from './recorder.ts'
import stations      from './stations.json' with { type: 'json' }
import * as svg      from './svg.ts'

/** The plate the map is drawn on, and how much room a pin needs outside the outermost gauge. */
export interface Chart {
  height : number
  inset  : number
  margin : number
  width  : number
}

/** One gauge as the catalog publishes it, which the render task writes from the package. */
export interface Station {
  anchor    : boolean
  datum     : string | null
  latitude  : number
  longitude : number
  name      : string
  operator  : string
  retired   : string | null
  station   : string
  vendor    : string | null
}

// No cast, so a column the render task stops writing fails to compile here.
export const STATIONS: readonly Station[] = stations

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

/** What the catalog says about one kind of gauge's own vertical reference. */
export const STANDING: Readonly<Record<'anchor' | 'target', string>> = {
  anchor : 'Its vertical reference is already established, so the comparison '
         + 'holds it as an anchor.',
  target : 'Its sensor elevation is not yet surveyed, which is the number this project is after.'
}

/** The two marks the key names, each with the sentence a station card already states. */
export const KEY = [
  { anchor: true, name: 'Anchor', said: STANDING.anchor },
  { anchor: false, name: 'Target', said: STANDING.target }
] as const

/**
 * Where the gauges reach, in degrees, which is what the map is scaled to
 * rather than any boundary of the state. The coast is whatever the stations
 * themselves trace out.
 */
const bounds = (given: readonly Station[]) => ({
  east  : Math.max(...given.map(one => one.longitude)),
  north : Math.max(...given.map(one => one.latitude)),
  south : Math.min(...given.map(one => one.latitude)),
  west  : Math.min(...given.map(one => one.longitude))
})

/**
 * How far up the map a latitude falls under Mercator's projection, which
 * stretches the spacing between parallels by exactly as much as the meridians
 * converge, so a shape on the plate keeps the shape it has on the ground.
 */
const rise = (latitude: number): number =>
  Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360))

/**
 * The mark one kind of gauge carries, a cross where its vertical reference is
 * established and a ring where it is not. The map draws it at a position and
 * the key draws it in a glyph, so the two can never drift apart.
 *
 * Args:
 *   anchor : Whether this gauge's vertical reference is established.
 *   center : Where the mark is drawn.
 *   reach  : How far the mark runs from its own center.
 */
const stand = (anchor: boolean, [x, y]: svg.Point, reach = 4): string => anchor
  ? svg.el('path', { d: `M${svg.fmt(x - reach)} ${svg.fmt(y)} h${svg.fmt(reach * 2)} M${svg.fmt(x)} ${svg.fmt(y - reach)} v${svg.fmt(reach * 2)}` })
  : svg.el('circle', { cx: svg.fmt(x), cy: svg.fmt(y), r: svg.fmt(reach) })

/**
 * A gauge whose vertical reference is established, against one whose is not.
 * A seat behind each one lifts it off the shore, so what a reader can point at
 * reads as the figure and the coast reads as the ground it sits on.
 */
const pin = (station: Station, [x, y]: svg.Point): string =>
  svg.el('g', { class: `tm-pin ${of(station.anchor ? 'anchor' : 'target')}`, 'data-station': station.station }, [
    svg.el('circle', { class: 'tm-pin-seat', cx: svg.fmt(x), cy: svg.fmt(y), r: 7.5 }),
    svg.el('circle', { class: of('reach'), cx: svg.fmt(x), cy: svg.fmt(y), r: 13 }),
    stand(station.anchor, [x, y])
  ])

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
export function coastChart(given: readonly Station[] = STATIONS, spec: Chart = CHART): string {
  const place                        = projection(given, spec)
  const { east, north, south, west } = bounds(given)
  const shore                        = COASTLINE
    .map(ring => `${svg.trail(ring.map(([longitude, latitude]) => place({ latitude, longitude })))} Z`)
    .join(' ')

  const meridians = whole(west, east).map(longitude =>
    place({ latitude: north, longitude })[0])
  const parallels = whole(south, north).map(latitude =>
    place({ latitude, longitude: west })[1])

  return recorder.plate(
    `Every tide gauge the catalog carries, ${given.length} of them, each drawn at its own `
    + 'position along the Maine coast',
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
      ...given.map(station => pin(station, place(station)))
    ],
    spec,
    'tm-chart'
  )
}

/** The glyph the key shows for one kind of gauge, drawn as the map draws the gauge itself. */
export const keyMark = (anchor: boolean): string => svg.el('svg', {
  'aria-hidden' : 'true',
  class         : `tr tm-pin ${of(anchor ? 'anchor' : 'target')}`,
  viewBox       : '0 0 18 18',
  xmlns         : 'http://www.w3.org/2000/svg'
}, [
  svg.el('circle', { class: 'tm-pin-seat', cx: 9, cy: 9, r: 7.5 }),
  stand(anchor, [9, 9])
])

/**
 * Places a gauge on the plate. The map is conformal, so every bearing between
 * two gauges is the bearing between them on the coast and no stretch of the
 * shore is distorted in shape. Scale cannot also be held exactly, since no
 * flat map of a curved surface holds both, and over this coast it varies by
 * about two parts in a hundred.
 *
 * Args:
 *   given : The gauges the map is drawn around, which set its bounds.
 *   spec  : The plate they are drawn on.
 */
export function projection(
  given: readonly Station[] = STATIONS,
  spec: Chart = CHART
): (station: Pick<Station, 'latitude' | 'longitude'>) => svg.Point {
  const { east, north, south, west } = bounds(given)
  const [tall, wide]                 = [rise(north) - rise(south), (east - west) * Math.PI / 180]
  const room                         = [spec.width - 2 * spec.margin, spec.height - 2 * spec.margin]
  const scale                        = Math.min(room[0]! / wide, room[1]! / tall)

  return ({ latitude, longitude }) => [
    (spec.width - wide * scale) / 2 + (longitude - west) * Math.PI / 180 * scale,
    (spec.height - tall * scale) / 2 + (rise(north) - rise(latitude)) * scale
  ]
}

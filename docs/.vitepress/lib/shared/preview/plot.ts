import * as svg            from '@tidemark/kit/drawing'
import type { JSXElement } from 'satori/jsx'

import * as coast                     from '../gauges/map/coast.ts'
import { kindOf }                     from '../gauges/map/pins.ts'
import { STATIONS, sites }            from '../gauges/map/stations.ts'
import { PALETTE }                    from '../identity/palette.ts'
import { at, box, mix, mono, ruled }  from './elements.ts'
import { type Chart, PREVIEW, TONES } from './schemas.ts'

/**
 * A meridian or a parallel at a degree, beside how far along the neatline's
 * side it crosses.
 */
type Crossing = readonly [degree: number, along: number]

/**
 * A whole degree the neatline ticks, `along` its side, under the label the
 * margin gives it.
 */
export interface Degree {
  along : number
  label : string
}

/**
 * The checks of the neatline's scale along one side, one every other `checks`
 * degrees from `low` to `high`, each running between the places `spot` gives
 * its two ends, clipped to the card between the two `edges` and dropped where
 * nothing is left.
 */
function checked(
  low    : number,
  high   : number,
  checks : number,
  spot   : (degree: number) => number,
  edges  : readonly [number, number]
): (readonly [number, number])[] {
  const [least, most] = edges
  return svg.range(low, high, checks * 2)
    .map(degree => [spot(degree), spot(degree + checks)].toSorted((one, other) => one - other))
    .map(([from, to]) => [Math.max(least, from!), Math.min(most, to!)] as const)
    .filter(([from, to]) => to > from)
}

/**
 * The surveyor's cross a gauge stands as, its arms `arm` from the middle about
 * a ring three eighths of that.
 */
const cross = ([x, y]: svg.Point, arm: number, attributes: svg.Attributes): string =>
  svg.el('g', { fill: 'none', ...attributes }, [
    svg.el('path', { d: `${svg.level(y, x - arm, x + arm)} ${svg.plumb(x, y - arm, y + arm)}` }),
    svg.circle([x, y], arm * 0.375)
  ])

/**
 * A whole degree's label in the margin outside the neatline, centered on its
 * tick and turned to run along a side.
 */
const degree = (content: string, [x, y]: svg.Point, turn: number, size: number): JSXElement =>
  box(at(x - size * 3, y - size / 2, {
    alignItems     : 'center',
    height         : size,
    justifyContent : 'center',
    opacity        : 0.85,
    transform      : `rotate(${turn}deg)`,
    width          : size * 6
  }), mono(content, TONES.sand, size, 0.1))

/**
 * The base card's chart, the whole coast fitted to the plate `spec.frame` and
 * moved `spec.shift` across the card, less every ring of Nova Scotia's shore,
 * which the coastline cuts with a straight edge at the box around the gulf.
 * Its `frame` is the neatline's inner edge, `shore` traces the coast on the
 * plate before it is moved onto the card, and `spans` holds the whole degrees
 * of longitude and latitude the card reaches.
 */
export class Plot {
  readonly frame : svg.Box
  /**
   * How far across the card the meridian at `longitude` stands.
   */
  readonly meridian = (longitude: number): number => this.#place({ latitude: 0, longitude })[0]
  /**
   * How far down the card the parallel at `latitude` stands.
   */
  readonly parallel = (latitude: number): number => this.#place({ latitude, longitude: 0 })[1]
  readonly shore  : string
  readonly spans  : readonly [longitude: readonly [number, number], latitude: readonly [number, number]]
  readonly #moved : string
  readonly #place : (station: coast.Located) => svg.Point
  readonly #spec  : Chart

  constructor(spec: Chart = PREVIEW.chart) {
    const { locate, place, trace } = coast.mapping(STATIONS, { ...spec.frame, margin: 0 })
    const [dx, dy]                 = spec.shift
    const inner                    = spec.inset + spec.band
    const [west, north]            = locate([-dx, -dy])
    const [east, south]            = locate([PREVIEW.width - dx, PREVIEW.height - dy])
    const kept                     = coast.COASTLINE.filter(ring =>
      Math.min(...ring.map(([longitude]) => longitude)) < spec.cut.longitude
      || Math.max(...ring.map(([, latitude]) => latitude)) > spec.cut.latitude)
    const rings = kept.map(ring => [ring.map(point => [...point])])

    this.frame  = [inner, inner, PREVIEW.width - inner * 2, PREVIEW.height - inner * 2]
    this.#moved = `translate(${svg.xy(spec.shift)})`
    this.#place = station => {
      const [x, y] = place(station)
      return [x + dx, y + dy]
    }
    this.shore  = trace({ coordinates: rings, type: 'MultiPolygon' })
    this.spans  = [[Math.floor(west), Math.ceil(east)], [Math.floor(south), Math.ceil(north)]]
    this.#spec  = spec
  }

  /**
   * Every gauge the catalog carries as a surveyor's cross at its own position,
   * lifted off the coast on a stroke of the land's own color, and the gauge
   * NOAA has removed dashed and faint.
   */
  get crosses(): string[] {
    const { arm }        = this.#spec
    const { land, pale } = TONES
    return sites().map(site => {
      const stands = this.#place(site[0]!)
      return kindOf(site) === 'retired'
        ? cross(stands, arm, { opacity: 0.55, stroke: pale, 'stroke-dasharray': '2 2', 'stroke-width': 1.4 })
        : cross(stands, arm, { stroke: land, 'stroke-width': 4.4 })
        + cross(stands, arm, { stroke: pale, 'stroke-width': 1.6 })
    })
  }

  /**
   * The whole degrees of longitude and of latitude the neatline ticks, clear
   * of its corners.
   */
  get degrees(): readonly [Degree[], Degree[]] {
    const [meridians, parallels] = this.#crossing(1, this.#spec.corner)
    return [
      meridians.map(([longitude, along]) => ({ along, label: `${-longitude}°W` })),
      parallels.map(([latitude, along]) => ({ along, label: `${latitude}°N` }))
    ]
  }

  /**
   * Each whole degree the neatline ticks, labeled in the margin on either side
   * of the card, a latitude's label turned to run up the side it stands on.
   */
  get labels(): JSXElement[] {
    const [longitudes, latitudes] = this.degrees
    const spec                    = this.#spec
    const margin                  = spec.inset / 2
    const { height, width }       = PREVIEW

    return [
      ...longitudes.flatMap(({ along: x, label }) =>
        [margin, height - margin].map(y => degree(label, [x, y], 0, spec.label))),
      ...latitudes.flatMap(({ along: y, label }) => ([[margin, -90], [width - margin, 90]] as const)
        .map(([x, turn]) => degree(label, [x, y], turn, spec.label)))
    ]
  }

  /**
   * The neatline, its margin in the land's color, its scale of minutes checked
   * between two rules, and a tick across the scale at every whole degree.
   */
  get neatline(): string {
    const [left, top, across, down]     = this.frame
    const [longitudes, latitudes]       = this.degrees
    const { height, width }             = PREVIEW
    const { band, inset, tick, weight } = this.#spec
    const reach                         = band + tick
    const xs                            = longitudes.map(({ along }) => along)
    const ys                            = latitudes.map(({ along }) => along)
    const ticks                         = [
      svg.ticks(xs, inset, reach), svg.ticks(xs, height - inset, -reach),
      svg.ticks(ys, inset, reach, false), svg.ticks(ys, width - inset, -reach, false)
    ]
    const margin = `M0 0H${width}V${height}H0Z${svg.polygon([
      [left, top], [left + across, top], [left + across, top + down], [left, top + down]
    ])}`

    return [
      svg.el('path', { d: margin, fill: TONES.land, 'fill-rule': 'evenodd' }),
      svg.el('g', { fill: TONES.sand, 'fill-opacity': 0.32 }, this.#minutes),
      ruled([0, 0, width, height], inset, { 'stroke-opacity': 0.6 }),
      ruled(this.frame, 0, { 'stroke-width': weight }),
      svg.el('path', { d: ticks.join(' '), stroke: TONES.sand, 'stroke-width': weight })
    ].join('')
  }

  /**
   * The deep water, its bands stepping out from the shore, the land on the
   * darkest ground, and the shore drawn in Cashmere.
   */
  get water(): string {
    const { shore }            = this
    const { deep, land, sand } = TONES
    const banded               = this.#spec.bands.map(({ share, width }) =>
      svg.el('path', { d: shore, stroke: mix(PALETTE['toronto-mid'], deep, share), 'stroke-width': width }))

    return svg.el('rect', { fill: deep, height: PREVIEW.height, width: PREVIEW.width })
         + svg.el('g', { 'stroke-linejoin': 'round', transform: this.#moved }, [
           svg.el('g', { fill: 'none' }, banded),
           svg.el('path', { d: shore, fill: land, 'fill-rule': 'evenodd' }),
           svg.el('path', { d: shore, fill: 'none', stroke: sand, 'stroke-width': 1.8 })
         ])
  }

  /**
   * The water ruled every `spec.graticule` degrees, kept off the land and out
   * of each box in `clear`, where the lettering stands.
   */
  graticule(clear: readonly svg.Box[]): string {
    const [left, top, across, down] = this.frame
    const [meridians, parallels]    = this.#crossing(this.#spec.graticule)
    const lines                     = [
      ...meridians.map(([, x]) => svg.plumb(x, top, top + down)),
      ...parallels.map(([, y]) => svg.level(y, left, left + across))
    ]

    return svg.el('mask', { id: 'water', maskUnits: 'userSpaceOnUse' }, [
      svg.el('rect', { fill: '#fff', height: PREVIEW.height, width: PREVIEW.width }),
      svg.el('path', { d: this.shore, fill: '#000', transform: this.#moved }),
      ...clear.map(([x, y, width, height]) => svg.el('rect', { fill: '#000', height, rx: 6, width, x, y }))
    ]) + svg.el('path', {
      d                : lines.join(' '),
      mask             : 'url(#water)',
      stroke           : TONES.sand,
      'stroke-opacity' : 0.14
    })
  }

  /**
   * The meridians and the parallels every `step` degrees that cross the
   * neatline's inner edge more than `clear` from its corners, each beside how
   * far along its side it crosses.
   */
  #crossing(step: number, clear = 0): readonly [Crossing[], Crossing[]] {
    const [left, top, across, down]      = this.frame
    const [[west, east], [south, north]] = this.spans
    const within                         = (from: number, length: number) => ([, along]: Crossing): boolean =>
      along > from + clear && along < from + length - clear

    return [
      svg.range(west, east, step)
        .map((longitude): Crossing => [longitude, this.meridian(longitude)])
        .filter(within(left, across)),
      svg.range(south, north, step)
        .map((latitude): Crossing => [latitude, this.parallel(latitude)])
        .filter(within(top, down))
    ]
  }

  /**
   * The neatline's scale of minutes, a check every other `spec.checks` degrees
   * along each side, filling the band between its two rules.
   */
  get #minutes(): string[] {
    const [left, top, across, down] = this.frame
    const [longitudes, latitudes]   = this.spans
    const { band, checks, inset }   = this.#spec
    const { height, width }         = PREVIEW
    const level                     = checked(...longitudes, checks, this.meridian, [inset, width - inset])
    const upright                   = checked(...latitudes, checks, this.parallel, [inset, height - inset])

    return [
      ...level.flatMap(([from, to]) =>
        [inset, top + down].map(y => svg.el('rect', { height: band, width: to - from, x: from, y }))),
      ...upright.flatMap(([from, to]) =>
        [inset, left + across].map(x => svg.el('rect', { height: to - from, width: band, x, y: from })))
    ]
  }
}

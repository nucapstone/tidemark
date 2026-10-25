import { type GeoPermissibleObjects, geoCircle, geoMercator, geoPath } from 'd3-geo'

import { SHORE, lonLat }       from '../gauges/map/coast.ts'
import { type Ring, SCHEDULE } from './schemas.ts'
import * as svg                from '../drawing/svg.ts'
import * as schedule           from './schedule.ts'

/**
 * The plate the ring map draws the coast on, fitted to the frame the ring
 * map's record names around every place. `place` sets a position on the plate,
 * `project` sets a longitude and latitude pair there, `trace` runs a shape
 * through the same projection, and `reach` turns a distance in meters
 * at a latitude into one on the plate, which the projection stretches by the
 * secant of the latitude. `shore` is the coast's outline and `tracks` each
 * pass's ground track run on to the edge of `ground`, all already on the
 * plate, where `ground` is the box the coast's outline covers, which reaches
 * past the plate on every side.
 */
export interface RingPlate {
  ground  : svg.Box
  height  : number
  place   : (at: Located) => svg.Point
  project : (point: svg.Point) => svg.Point
  reach   : (latitude: number, meters: number) => number
  shore   : string
  trace   : (shape: GeoPermissibleObjects) => string
  tracks  : ReadonlyMap<number, readonly svg.Point[]>
  width   : number
}

type Located = Pick<schedule.Place, 'latitude' | 'longitude'>

/**
 * The circle `meters` around a place, on the sphere the schedule measures
 * every distance on.
 */
const circled = (meters: number, place: Located): GeoJSON.Polygon =>
  geoCircle().center(lonLat(place)).radius(meters / schedule.RADIUS / svg.DEGREE)()
/**
 * The plate every view of the ring map draws on.
 */
export const PLATE = ringPlate()


/**
 * The point on a track nearest `at`, measured on the plate, beside how far
 * along the track from its first point that point lies.
 */
function nearestOn(at: svg.Point, track: readonly svg.Point[]): { along: number, foot: svg.Point } {
  let nearest = { along: 0, foot: track[0]! }
  let run     = 0
  for (const [index, to] of track.slice(1).entries()) {
    const from  = track[index]!
    const along = [to[0] - from[0], to[1] - from[1]] as const
    const span  = along[0] ** 2 + along[1] ** 2
    const share = svg.clamp(((at[0] - from[0]) * along[0] + (at[1] - from[1]) * along[1]) / (span || 1))
    const foot  = [from[0] + share * along[0], from[1] + share * along[1]] as const
    const reach = Math.sqrt(span)
    const near  = svg.distance(foot, at) < svg.distance(nearest.foot, at)
    if (near) nearest = { along: run + share * reach, foot }
    run += reach
  }
  return nearest
}

/**
 * How far along a track, from its first point and measured on the plate, the
 * point nearest `at` lies, which orders the places a pass reaches.
 */
export const alongOf = (at: svg.Point, track: readonly svg.Point[]): number => nearestOn(at, track).along

/**
 * The point on a track nearest `at`, measured on the plate, which is where the
 * line of the swath crossing a gauge meets the track.
 */
export const footOf = (at: svg.Point, track: readonly svg.Point[]): svg.Point => nearestOn(at, track).foot

/**
 * The point a track reaches once run on straight from its last point, along
 * the way its last `spec.steady` across the plate runs, to the edge of `box`,
 * or its last point where that point already lies past the edge.
 */
export function runOn(track: readonly svg.Point[], [left, top, across, down]: svg.Box, spec: Ring = SCHEDULE.ring): svg.Point {
  const end   = track.at(-1)!
  const back  = track.findLast(point => svg.distance(point, end) >= spec.steady) ?? track[0]!
  const apart = svg.distance(back, end)
  const way   = [(end[0] - back[0]) / apart, (end[1] - back[1]) / apart] as const
  const exits = [
    (way[0] > 0 ? left + across - end[0] : left - end[0]) / way[0],
    (way[1] > 0 ? top + down - end[1] : top - end[1]) / way[1]
  ]
  const along = Math.max(0, Math.min(...exits))
  return [end[0] + way[0] * along, end[1] + way[1] * along]
}

/**
 * The plate the ring map draws on, `spec.width` wide and as tall as the
 * circle `spec.frame` around every place needs, with `spec.margin` left clear
 * on each side, so the ring around a place near the edge runs off the plate.
 */
export function ringPlate(spec: Ring = SCHEDULE.ring): RingPlate {
  const framed: GeoJSON.GeometryCollection = {
    geometries : schedule.PLACES.map(place => circled(spec.frame, place)),
    type       : 'GeometryCollection'
  }
  const fitted                = geoMercator().fitWidth(spec.width - 2 * spec.margin, framed)
  const [[, top], [, bottom]] = geoPath(fitted).bounds(framed)
  const [across, down]        = fitted.translate()
  fitted.translate([across + spec.margin, down + spec.margin - top])
  const traced = geoPath(fitted).digits(2)
  const trace  = (shape: GeoPermissibleObjects): string => traced(shape) ?? ''
  const project = (point: svg.Point): svg.Point => fitted([...point])! as svg.Point
  const place   = (at: Located): svg.Point => project(lonLat(at))
  const reach   = (latitude: number, meters: number): number =>
    fitted.scale() * meters / (schedule.RADIUS * Math.cos(latitude * svg.DEGREE))
  const [[left, high], [right, low]] = geoPath(fitted).bounds(SHORE)
  const ground: svg.Box              = [left, high, right - left, low - high]
  const tracks = new Map([...schedule.PASSES].map(([number, pass]) => {
    const flown = pass.track.map(project)
    return [number, [runOn(flown.toReversed(), ground, spec), ...flown, runOn(flown, ground, spec)]]
  }))
  return {
    ground  : ground,
    height  : Math.ceil(bottom - top + 2 * spec.margin),
    place   : place,
    project : project,
    reach   : reach,
    shore   : trace(SHORE),
    trace   : trace,
    tracks  : tracks,
    width   : spec.width
  }
}

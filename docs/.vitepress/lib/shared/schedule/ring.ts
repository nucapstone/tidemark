import { type GeoPermissibleObjects, geoCircle, geoMercator, geoPath } from 'd3-geo'

import { SHORE, lonLat }       from '../gauges/coast.ts'
import { type Ring, SCHEDULE } from './schemas.ts'
import * as svg                from '../svg.ts'
import * as schedule           from './schedule.ts'

/**
 * The plate the ring map draws the coast on, fitted to the frame the ring
 * map's record names around every place. `place` sets a position on the plate,
 * `project` sets a longitude and latitude pair there, `trace` runs a shape
 * through the same projection, and `reach` turns a distance in meters
 * at a latitude into one on the plate, which the projection stretches by the
 * secant of the latitude. `shore` is the coast's outline and `tracks` each
 * pass's ground track, both already on the plate.
 */
export interface RingPlate {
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
 * The point on a track nearest `at`, measured on the plate, which is where the
 * line of the swath crossing a gauge meets the track.
 */
export function footOf(at: svg.Point, track: readonly svg.Point[]): svg.Point {
  let nearest: svg.Point = track[0]!
  for (const [index, to] of track.slice(1).entries()) {
    const from  = track[index]!
    const along = [to[0] - from[0], to[1] - from[1]] as const
    const span  = along[0] ** 2 + along[1] ** 2
    const share = svg.clamp(((at[0] - from[0]) * along[0] + (at[1] - from[1]) * along[1]) / (span || 1))
    const foot  = [from[0] + share * along[0], from[1] + share * along[1]] as const
    if (svg.distance(foot, at) < svg.distance(nearest, at)) nearest = foot
  }
  return nearest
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
  const tracks = new Map([...schedule.PASSES].map(([number, pass]) => [number, pass.track.map(project)]))
  return {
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

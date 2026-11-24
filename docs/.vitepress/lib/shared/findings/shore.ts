import * as svg           from '@tidemark/kit/drawing'
import { greatest, sort } from 'd3-array'

import { COASTLINE }           from '../gauges/map/coast.ts'
import { STATIONS as CATALOG } from '../gauges/map/stations.ts'
import * as tides              from './tides.ts'

/**
 * The shore and the stations along it, turned about the coast's own plane.
 */
interface Coast {
  readonly shore : readonly svg.Point[]
  readonly stops : readonly Stop[]
}

/**
 * A NOAA station and where its stop stands.
 */
export interface Stop {
  readonly at   : svg.Point
  readonly name : string
}

/**
 * The degrees the mainland's shore is read inside, from New Brunswick to Cape
 * Ann, past the stations at either end.
 */
const BOX = { east: -66.5, north: 45.3, south: 42.6, west: -71.3 } as const
/**
 * How far a degree of longitude runs against one of latitude at 44° north, the
 * middle of the coast the stations stand on.
 */
const EAST = Math.cos(44 * svg.DEGREE)
/**
 * Each station where the catalog places it, down the coast from the north.
 */
const PLACES = sort(tides.STATIONS.map(placeOf), ({ at: [x] }) => -x)
/**
 * The mainland's shore from New Brunswick to Cape Ann, the longest run of the
 * coastline's longest ring that stays inside the box.
 */
const SHORE = shoreOf()
/**
 * The bearing the coast runs on from its last station to its first, in the
 * drawing's degrees.
 */
const BEARING = bearingOf(PLACES.at(-1)!.at, PLACES[0]!.at)
/**
 * The coast turned to run down from its first station to its last.
 */
export const FALLING = turned(-90 - BEARING)
/**
 * The coast turned to run level, its last station at the left and its first at
 * the right.
 */
export const LEVEL = turned(-BEARING)

function bearingOf([fromX, fromY]: svg.Point, [toX, toY]: svg.Point): number {
  return Math.atan2(toY - fromY, toX - fromX) / svg.DEGREE
}

/**
 * A longitude and a latitude on a plane true to scale along the coast, in
 * degrees of latitude, south running down.
 */
function flat([longitude, latitude]: svg.Point): svg.Point {
  return [longitude * EAST, -latitude]
}

function placeOf(name: string): Stop {
  const { station }             = tides.CHECKED.find(check => check.label === name)!
  const { latitude, longitude } = CATALOG.find(each => each.station === station)!
  return { at: flat([longitude, latitude]), name }
}

function shoreOf(): svg.Point[] {
  const runs: svg.Point[][] = [[]]
  for (const point of greatest(COASTLINE, ring => ring.length)!) {
    const [longitude, latitude] = point

    const inside = longitude >= BOX.west && longitude <= BOX.east
      && latitude >= BOX.south && latitude <= BOX.north
    if (inside) runs.at(-1)!.push(flat(point))
    else if (runs.at(-1)!.length > 0) runs.push([])
  }
  return greatest(runs, run => run.length)!
}

/**
 * The coast turned by `degrees` about its own plane.
 */
function turned(degrees: number): Coast {
  const [cos, sin] = [Math.cos(degrees * svg.DEGREE), Math.sin(degrees * svg.DEGREE)]
  const turn       = ([x, y]: svg.Point): svg.Point => [x * cos - y * sin, x * sin + y * cos]
  return { shore: SHORE.map(turn), stops: PLACES.map(({ at, name }) => ({ at: turn(at), name })) }
}

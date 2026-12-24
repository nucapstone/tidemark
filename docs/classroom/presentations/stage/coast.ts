/**
 * The coast as the recorded talk draws it: the rings of the site's coastline at
 * least `SPAN` units across on the recording's own map, each thinned there by
 * the Douglas-Peucker rule to within `SLACK` of its line and rounded to a tenth,
 * and the site's plate drawing that outline.
 */
import type { Point } from '@tidemark/kit/drawing'
import type { GeoGeometryObjects } from 'd3-geo'

import { fixed } from '@tidemark/kit/drawing'
import { geoMercator } from 'd3-geo'

import { Plate } from '../../../.vitepress/lib/shared/front/cycle/plate.ts'
import { COASTLINE } from '../../../.vitepress/lib/shared/gauges/map/coast.ts'

const SLACK = 0.55
const SPAN = 2.5
/**
 * The recording's map, a Mercator plane 1600 units across from 71.1° to 66.5°
 * west, with 44° north at 450 down it.
 */
const map = geoMercator()
  .scale((1600 / 4.6) * (180 / Math.PI))
  .center([-71.1, 44])
  .translate([0, 450])
/**
 * The recorded coast's rings as longitudes and latitudes, none repeating its
 * first point at its end.
 */
const rings: readonly (readonly Point[])[] = COASTLINE.map(ring => ring.map(point => map([...point])!))
  .filter(ring => across(ring) >= SPAN)
  .map(ring =>
    thinned(ring)
      .slice(0, -1)
      .map(([x, y]) => map.invert!([tenth(x), tenth(y)])!)
  )
/**
 * The recorded coast as one shape a projection can trace.
 */
export const recordedShore: GeoGeometryObjects = {
  coordinates: rings.map(ring => [ring.concat(ring.slice(0, 1)).map(point => point.slice())]),
  type: 'MultiPolygon'
}

function across(ring: readonly Point[]): number {
  const sides = ([0, 1] as const).map(axis => {
    const values = ring.map(point => point[axis])
    return Math.max(...values) - Math.min(...values)
  })
  return Math.max(...sides)
}

/**
 * How far a point stands off the line through `a` and `b`, or from `a` where
 * the two are one point, as at the ends of a closed ring.
 */
function off([x, y]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const length = Math.hypot(bx - ax, by - ay)
  return length ? Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / length : Math.hypot(x - ax, y - ay)
}

function tenth(value: number): number {
  return Math.round(value * 10) / 10
}

/**
 * A ring's two ends, and between each two points kept the one farthest off
 * their line, wherever it stands more than `SLACK` off.
 */
function thinned(ring: readonly Point[]): Point[] {
  const kept = new Set([0, ring.length - 1])
  const spans: [number, number][] = [[0, ring.length - 1]]
  for (const [from, to] of spans) {
    let [far, at] = [SLACK, 0]
    for (let index = from + 1; index < to; index++) {
      const distance = off(ring[index]!, ring[from]!, ring[to]!)
      if (distance > far) [far, at] = [distance, index]
    }
    if (!at) continue
    kept.add(at)
    spans.push([from, at], [at, to])
  }
  return ring.filter((_, index) => kept.has(index))
}

/**
 * The site's plate with the recorded coast for its shore, written to hundredths
 * of the plate's units.
 */
export class Charted extends Plate {
  override readonly shore: string = rings
    .map(ring => {
      const points = ring.map(point => {
        const [x, y] = this.project(point)
        return `${fixed(x, 2)},${fixed(y, 2)}`
      })
      return `M${points.join('L')}Z`
    })
    .join('')
}

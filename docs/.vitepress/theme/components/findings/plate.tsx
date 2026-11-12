import * as svg       from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import * as gauges            from '../../../lib/shared/findings/gauges.ts'
import { COASTLINE, mapping } from '../../../lib/shared/gauges/map/coast.ts'
import * as stations          from '../../../lib/shared/gauges/map/stations.ts'

/**
 * How far a plate's coast reaches: every gauge holding a pass, or a stretch
 * about one gauge wide enough to hold both of a pass's half swaths.
 */
type Reach = 'coast' | 'wide'

/**
 * A projection from a place on the globe to a point on a plate, in pixels.
 */
export type Place = (point: { latitude: number, longitude: number }) => svg.Point

/**
 * Finds the catalog entry of the gauge `station`, which places it and names
 * its standing, falling back to the gauge the figures open on where
 * `station` holds no pass.
 */
export const stationOf = (station: string): stations.Station => gauges.tracedOf(station).where

/**
 * Reads the hue of a gauge's standing, as the gauge map and its key set it.
 */
export const hueOf = (station: string): string =>
  stations.huedOf(stations.standingOf(stationOf(station)))['--tm-hue']

/**
 * Finds the gauges a plate's projection is fitted to, every gauge holding a
 * pass, or two corners about one gauge three quarters of a degree across.
 */
function boxOf(reach: Reach, station: string): stations.Station[] {
  if (reach === 'coast') return gauges.TRACED.map(one => one.where)
  const { latitude, longitude } = stationOf(station)
  return [-1, 1].map(
    side => ({ latitude: latitude + side * 0.4, longitude: longitude + side * 0.75 }) as stations.Station
  )
}

/**
 * Traces the shore through `place`, leaving out each point nearer than a
 * pixel to the last one kept, each ring under two pixels across, and each
 * ring lying wholly off a plate `width` by `height`.
 */
function shoreOf(place: Place, width: number, height: number): string {
  return COASTLINE.flatMap(ring => {
    const kept: svg.Point[] = []
    for (const [longitude, latitude] of ring) {
      const point = place({ latitude: latitude!, longitude: longitude! })
      const last  = kept.at(-1)
      if (!last || Math.abs(point[0] - last[0]) + Math.abs(point[1] - last[1]) >= 1) kept.push(point)
    }
    const [xs, ys] = [kept.map(point => point[0]), kept.map(point => point[1])]
    const off      = Math.max(...xs) < -20 || Math.min(...xs) > width + 20
      || Math.max(...ys) < -20 || Math.min(...ys) > height + 20
    const small    = Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) < 2
    return kept.length < 3 || off || small ? [] : [`${svg.trail(kept)}Z`]
  }).join('')
}

/**
 * Every plate drawn so far, by its size, reach, and gauge.
 */
const PLATES = new Map<string, { place: Place, shore: string }>()

/**
 * Projects a plate `width` by `height` reaching as far as `reach` about the
 * gauge `station` and traces its shore, once for each size, reach, and gauge.
 */
export function plateOf(
  width   : number,
  height  : number,
  reach   : Reach,
  station : string
): { place: Place, shore: string } {
  const key  = `${width}x${height}:${reach}:${reach === 'coast' ? '' : station}`
  const kept = PLATES.get(key)
  if (kept) return kept
  const { place } = mapping(boxOf(reach, station), { height, margin: reach === 'coast' ? 7 : 0, width })
  const made  = { place, shore: shoreOf(place, width, height) }
  PLATES.set(key, made)
  return made
}

/**
 * Draws a gauge's mark, a square for an anchor and a disc for a target, in
 * its standing's hue, ringed in the page's ground.
 */
export const gaugeMark = (station: string, size: number): VNode => stationOf(station).anchor
  ? (
    <rect class='fill-hue stroke-page stroke-1.5' height={size * 2} rx={1}
      style={{ '--tm-hue': hueOf(station) }} width={size * 2} x={-size} y={-size} />
  )
  : <circle class='fill-hue stroke-page stroke-1.5' r={size} style={{ '--tm-hue': hueOf(station) }} />

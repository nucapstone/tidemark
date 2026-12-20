/**
 * The globe slide 4 turns: the land's rings, the orthographic projection, and
 * SWOT's orbit over it.
 */
import type { Point } from '@tidemark/kit/drawing'

import land from './land.json' with { type: 'json' }
import { RADIANS, fx } from './motion.ts'
import { GLOBE, INCLINATION, type View } from './studies.ts'

/**
 * A point's place on the screen and how far it faces the viewer, which is
 * negative on the far side.
 */
export type Spot = readonly [number, number, number]

/**
 * A projection of a longitude and latitude onto the screen.
 */
export type Projector = (lon: number, lat: number) => Spot

/**
 * The land's rings in longitude and latitude, decoded from the fifths of a
 * degree the data holds, each step from the point before it.
 */
const RINGS: readonly (readonly Point[])[] = land.map(ring => {
  let x = 0
  let y = 0
  return ring.split(' ').map((step, index) => {
    const [dx, dy] = step.split(',').map(Number) as [number, number]
    x = index ? x + dx : dx
    y = index ? y + dy : dy
    return [x / 5, y / 5] as const
  })
})

/**
 * The orthographic view centered on `lon0` and `lat0`: a point's place on the
 * unit sphere across, up, and toward the viewer.
 */
export function toView(lon0: number, lat0: number): Projector {
  const s0 = Math.sin(lat0 * RADIANS)
  const c0 = Math.cos(lat0 * RADIANS)
  return (lon, lat) => {
    const f = lat * RADIANS
    const l = (lon - lon0) * RADIANS
    return [
      Math.cos(f) * Math.sin(l),
      c0 * Math.sin(f) - s0 * Math.cos(f) * Math.cos(l),
      s0 * Math.sin(f) + c0 * Math.cos(f) * Math.cos(l)
    ]
  }
}

/**
 * The globe's projection on the screen at radius `radius`, a point past the
 * limb pressed onto it, which clips a filled outline.
 */
export function globe(view: View, radius: number): Projector {
  const look = toView(view.lon, view.lat)
  return (lon, lat) => {
    const [x, y, z] = look(lon, lat)
    if (z >= 0) return [GLOBE.cx + radius * x, GLOBE.cy - radius * y, z]
    const edge = Math.hypot(x, y) || 1
    return [GLOBE.cx + (radius * x) / edge, GLOBE.cy - (radius * y) / edge, z]
  }
}

/**
 * The point under SWOT at argument `u` on the orbit whose ascending node is at
 * longitude `node`.
 */
export function sub(node: number, u: number): Point {
  const x = Math.cos(u)
  const y = Math.sin(u) * Math.cos(INCLINATION)
  const n = node * RADIANS
  return [
    Math.atan2(x * Math.sin(n) + y * Math.cos(n), x * Math.cos(n) - y * Math.sin(n)) / RADIANS,
    Math.asin(Math.sin(u) * Math.sin(INCLINATION)) / RADIANS
  ]
}

/**
 * The orbit whose ascending half passes over `at`: its node and the argument
 * of the pass.
 */
export function through([lon, lat]: Point): { node: number; u0: number } {
  const u0 = Math.asin(Math.sin(lat * RADIANS) / Math.sin(INCLINATION))
  return { node: lon - Math.atan2(Math.sin(u0) * Math.cos(INCLINATION), Math.cos(u0)) / RADIANS, u0 }
}

/**
 * The stretches of `points` that face the viewer, as a path.
 */
export function facing(points: readonly Spot[]): string {
  let d = ''
  let pen = false
  for (const [x, y, z] of points) {
    if (z < 0) pen = false
    else {
      d += `${pen ? 'L' : 'M'}${fx(x)} ${fx(y)}`
      pen = true
    }
  }
  return d
}

/**
 * The graticule under `P`: a meridian every 30 degrees and a parallel every 30
 * between 60 south and 60 north.
 */
export function graticule(P: Projector): string {
  let d = ''
  for (let lon = -180; lon < 180; lon += 30) d += facing(Array.from({ length: 43 }, (_, k) => P(lon, -84 + 4 * k)))
  for (let lat = -60; lat <= 60; lat += 30) d += facing(Array.from({ length: 91 }, (_, k) => P(-180 + 4 * k, lat)))
  return d
}

/**
 * The land under `P`, each ring with a point on the near side as a closed path.
 */
export const coastline = (P: Projector): string =>
  RINGS.map(ring => ring.map(([lon, lat]) => P(lon, lat)))
    .filter(ring => ring.some(p => p[2] > 0))
    .map(ring => `M${ring.map(p => `${fx(p[0])} ${fx(p[1])}`).join('L')}Z`)
    .join('')

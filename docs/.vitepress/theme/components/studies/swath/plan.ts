import { type Point, clamp, polygon, range, trail } from '@tidemark/kit/drawing'

import { markAt } from '../../../../lib/shared/gauges/map/pins.ts'
import { PLATE as RING } from '../../../../lib/shared/schedule/ring.ts'
import { BY_NUMBER, COVERED, INNER, OUTER } from '../../../../lib/shared/schedule/swath.ts'

/**
 * The latitude the plate reads a distance at, in the middle of the gulf.
 */
const MIDDLE = 44

/**
 * The room the plan leaves on each side of the gauges a pass covers, in
 * kilometers, the half swath's outer edge and 12 km past it.
 */
const AROUND = OUTER + 12

/**
 * The width of each strip of tint across the swath, in kilometers.
 */
const STRIP = 5

/**
 * The line `km` off a pass's track on the ring map's plate, running beside its
 * track from one edge of the coast to the other. A track's points run the way
 * the satellite flies, so its right lies a quarter turn clockwise.
 */
const beside = (number: number, km: number): Point[] => {
  const track = RING.tracks.get(number)!
  const step  = Math.max(1, Math.floor(track.length / 14))
  const kept  = track.filter((_, at) => at % step === 0 || at === track.length - 1)
  const reach = RING.reach(MIDDLE, Math.abs(km) * 1000) * Math.sign(km)
  return kept.map((point, at) => {
    const before = kept[Math.max(at - 1, 0)]!
    const after  = kept[Math.min(at + 1, kept.length - 1)]!
    const [dx, dy] = [after[0] - before[0], after[1] - before[1]]
    const length = Math.hypot(dx, dy) || 1
    return [point[0] - dy / length * reach, point[1] + dx / length * reach] as const
  })
}

/**
 * The strips across both half swaths of pass `number`, each `STRIP` kilometers
 * wide, beside how far the middle of each stands from the track.
 */
function stripsOf(number: number): { d: string, km: number }[] {
  return [-1, 1].flatMap(sign => range(INNER, OUTER - STRIP, STRIP).map(km => {
    const [near, far] = [sign * km, sign * (km + STRIP)]
    return { d: polygon([...beside(number, near), ...beside(number, far).toReversed()]), km: (near + far) / 2 }
  }))
}

/**
 * The strips of each pass on the plate.
 */
export const STRIPS = new Map(COVERED.map(({ number }) => [number, stripsOf(number)]))

/**
 * Each pass's track as a path on the plate.
 */
export const TRACKS = new Map(COVERED.map(({ number }) => [number, trail(RING.tracks.get(number)!)]))

/**
 * The box the plan frames a pass in, around the gauges it covers, as wide as the
 * frame's shape asks.
 */
export function boxOf(number: number, shape: number): [number, number, number, number] {
  const points = BY_NUMBER.get(number)!.seats.map(({ place }) => RING.place(place))
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2]
  const margin = RING.reach(MIDDLE, AROUND * 1000)
  const [left, top, across, tall] = RING.ground
  const down = Math.min(Math.max(y1 - y0 + 2 * margin, (x1 - x0 + 2 * margin) / shape), tall, across / shape)
  const wide = down * shape
  return [clamp(cx - wide / 2, left, left + across - wide), clamp(cy - down / 2, top, top + tall - down), wide, down]
}

/**
 * Each gauge's mark as the map draws it, by the station it stands at.
 */
export const PINS = new Map(COVERED.flatMap(({ seats }) => seats).map(({ place }) => [place.station, markAt(place.kind, [0, 0])]))

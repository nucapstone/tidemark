/**
 * The camera's path from slide 6 to Bar Harbor: the coast run through slide 6's
 * gauges at an even share of its length, and the point of slide 6 the camera
 * holds at the frame's center on the way.
 */
import { type Point, clamp, distance, lerp } from '@tidemark/kit/drawing'
import { bisectRight, cumsum, greatestIndex, least, range } from 'd3-array'

import { ACTIVE } from '../../stage/gauges.ts'
import * as schemas from '../../stage/schemas.ts'
import { rest } from '../slides/motion.ts'
import { LENS, onLens } from '../slides/residual-lens.ts'

/**
 * The camera over slide 6: the coast point it follows at `u` of its way, the
 * point of slide 6 it holds at the frame's center, and how large it draws
 * slide 6 there.
 */
export interface Camera {
  follow : (u: number) => Point
  view   : (u: number) => Point
  zoomAt : (u: number) => number
}

/**
 * The frame's center, which the camera's view starts on.
 */
const CENTER: Point = [schemas.W / 2, schemas.H / 2]
/**
 * The millisecond at which the view joins the coast run.
 */
const JOINED = 1300
/**
 * How many samples of the coast its length is read from.
 */
const SAMPLES = 512

/**
 * The point a share of the way along the spline through `knots`, by length.
 */
function along(knots: readonly Point[]): (share: number) => Point {
  const chord = [...cumsum(knots, (knot, i) => (i ? distance(knots[i - 1]!, knot) : 0))]
  const path = natural(chord, knots)
  const at = range(SAMPLES + 1).map(j => (chord.at(-1)! * j) / SAMPLES)
  const points = at.map(u => path(u) as [number, number])
  const lengths = [...cumsum(points, (point, i) => (i ? distance(points[i - 1]!, point) : 0))]
  const reach = natural(
    lengths,
    at.map(u => [u])
  )
  return share => path(reach(clamp(share) * lengths.at(-1)!)[0]!) as [number, number]
}

/**
 * The coast's knots: the southernmost gauge of `gauges`, up to three of those
 * between it and `end`, and `end`.
 */
function knotsOf(end: Point, gauges: readonly Point[]): { knots: Point[]; start: Point } {
  const start = gauges.toSorted((a, b) => b[1] - a[1] || a[0] - b[0])[0]!
  const between = gauges.filter(([x]) => x > start[0] && x < end[0]).toSorted((a, b) => a[0] - b[0])
  const middle = [1, 2, 3].map(i => between[Math.floor((i * between.length) / 4)]).filter(point => point !== undefined)
  return { knots: [...new Set([start, ...middle, end])], start }
}

/**
 * The natural cubic spline through the rows `ys` at the rising `xs`, whose
 * curvature runs on unbroken through every knot.
 */
function natural(xs: readonly number[], ys: readonly (readonly number[])[]): (x: number) => number[] {
  const n = xs.length - 1
  const h = xs.slice(1).map((x, i) => x - xs[i]!)
  const bend = ys.map(row => row.map(() => 0))
  const diagonal: number[] = []
  const right: number[][] = []
  for (let i = 1; i < n; i++) {
    diagonal[i] = 2 * (h[i - 1]! + h[i]!)
    right[i] = ys[i]!.map((y, c) => 6 * ((ys[i + 1]![c]! - y) / h[i]! - (y - ys[i - 1]![c]!) / h[i - 1]!))
  }
  for (let i = 2; i < n; i++) {
    const factor = h[i - 1]! / diagonal[i - 1]!
    diagonal[i]! -= factor * h[i - 1]!
    right[i] = right[i]!.map((value, c) => value - factor * right[i - 1]![c]!)
  }
  for (let i = n - 1; i >= 1; i--) {
    bend[i] = right[i]!.map((value, c) => (value - (i < n - 1 ? h[i]! * bend[i + 1]![c]! : 0)) / diagonal[i]!)
  }
  return x => {
    const lo = clamp(bisectRight(xs, x) - 1, 0, n - 1)
    const span = h[lo]!
    const [a, b] = [(xs[lo + 1]! - x) / span, (x - xs[lo]!) / span]
    return ys[lo]!.map(
      (y, c) =>
        a * y +
        b * ys[lo + 1]![c]! +
        (((a * a * a - a) * bend[lo]![c]! + (b * b * b - b) * bend[lo + 1]![c]!) * span * span) / 6
    )
  }
}

/**
 * The camera over slide 6, whose gauges stand at `gauges` and whose Bar Harbor
 * stands at `bay`, drawing in until slide 6 is `full` times its size with `bay`
 * at the lens's center. The coast run ends on the gauge nearest the one point
 * of the frame that the zoom leaves in place, and the zoom gathers late, so the
 * camera first runs along the shore. The view starts at the frame's center and
 * eases, on a quintic Hermite, onto that run.
 */
export function camera(bay: Point, full: number, gauges: readonly Point[]): Camera {
  const landed = ([x, y]: Point): Point => [LENS.cx + full * (x - bay[0]), LENS.cy + full * (y - bay[1])]
  const fixed = landed([0, 0]).map(at => at / (1 - full)) as [number, number]
  const end = least(gauges, gauge => distance(gauge, fixed))!
  const [endX, endY] = landed(end)
  const { knots, start } = knotsOf(end, gauges)
  const follow = along(knots)
  const zoomAt = (u: number): number => full ** (u ** 1.6)
  const run = (u: number): Point => {
    const zoom = zoomAt(u)
    const [x, y] = follow(u)
    const f = clamp(u)
    return [x + (CENTER[0] - lerp(start[0], endX, f)) / zoom, y + (CENTER[1] - lerp(start[1], endY, f)) / zoom]
  }
  const joined = way(JOINED)
  const h = 0.001
  const [before, at, after] = [joined - h, joined, joined + h].map(run) as [Point, Point, Point]
  const speed = [0, 1].map(i => ((after[i]! - before[i]!) / (2 * h)) * joined)
  const turn = [0, 1].map(i => ((after[i]! - 2 * at[i]! + before[i]!) / (h * h)) * joined * joined)
  const view = (u: number): Point => {
    if (u >= joined) return run(u)
    const x = u / joined
    const [x3, x4, x5] = [x ** 3, x ** 4, x ** 5]
    const reached = 10 * x3 - 15 * x4 + 6 * x5
    const [fast, bent] = [-4 * x3 + 7 * x4 - 3 * x5, (x3 - 2 * x4 + x5) / 2]
    return [0, 1].map(i => (1 - reached) * CENTER[i]! + reached * at[i]! + fast * speed[i]! + bent * turn[i]!) as [
      number,
      number
    ]
  }
  return { follow, view, zoomAt }
}

/**
 * How many times its size on slide 6 slide 7 draws the coast, read between the
 * gauge at `bay` and the one of `sites` farthest from it.
 */
export function closeness(bay: Point, sites: readonly Point[]): number {
  const far = greatestIndex(sites, site => distance(site, bay))!
  return distance([LENS.cx, LENS.cy], onLens(ACTIVE[far]!)) / distance(bay, sites[far]!)
}

/**
 * How far the camera has come `ms` into the take: still until 44 ms, and at
 * rest from 1.98 s.
 */
export const way = (ms: number): number => rest(clamp((ms - 44) / 1936))

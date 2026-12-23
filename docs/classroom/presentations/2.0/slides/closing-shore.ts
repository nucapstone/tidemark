/**
 * The shore slide 13's chart is drawn from, and the mainland line the move
 * from slide 12 ends on.
 */
import { type Point, between, distance, pairsOf } from '@tidemark/kit/drawing'

import { SETTLING } from '../../../../.vitepress/lib/shared/front/cycle/schemas.ts'
import type { Scene } from '../../beats/scene.ts'
import { Charted } from '../../stage/coast.ts'
import { H, W } from '../../stage/schemas.ts'
import * as geometry from '../../transition/geometry.ts'
import { contours } from './closing-iso.ts'

// Past the frame by more than the farthest line stands off the shore, 212 units.
const LATTICE = { height: H + 520, step: 4, width: W + 520, x: -260, y: -260 } as const

// The mainland's shore breaks where two readings of the chart stand farther apart, in stage units.
const JUMP = 24

/**
 * `count` points at equal lengths along the `runs`, both ends included, the
 * move from one run to the next adding no length.
 */
function spaced(runs: Point[][], count: number): Point[] {
  const legs = runs.flatMap(run => run.slice(1).map((to, i) => [run[i]!, to, distance(run[i]!, to)] as const))
  const total = legs.reduce((sum, [, , length]) => sum + length, 0)
  let [leg, walked] = [0, 0]
  return Array.from({ length: count }, (_, i) => {
    const at = (total * i) / (count - 1)
    while (leg < legs.length - 1 && walked + legs[leg]![2] < at) walked += legs[leg++]![2]
    const [from, to, length] = legs[leg]!
    return between(from, to, length > 0 ? (at - walked) / length : 0)
  })
}

/**
 * `count` points at equal lengths along the path `d` of straight stretches,
 * as `getPointAtLength` reads them, with each `Z` closing its stretch.
 */
export function alongPath(d: string, count: number): Point[] {
  const runs = d.split(/(?=M)/u).map(run => {
    const points = pairsOf(geometry.numbers(run))
    if (run.endsWith('Z')) points.push(points[0]!)
    return points
  })
  return spaced(runs, count)
}

/**
 * The shore continues far enough beyond both edges that no contour ends
 * inside the frame.
 */
export function chart(sc: Scene) {
  const view = [
    { latitude: 44, longitude: -71.1 },
    { latitude: 44, longitude: -66.5 }
  ]
  const d = new Charted(view, { ...SETTLING.plate, height: H, pad: 0, reach: 250, width: W }).shore
  const path = sc.el('path', { d, id: sc.id('shore') }, sc.defs)
  return { d, offshore: contours(d, LATTICE), shore: `#${path.id}` }
}

/**
 * The longest stretch of the mainland inside the frame, as 600 points evenly
 * spaced along it, west to east. The chart is read at 6000 points along its
 * whole length, and a stretch ends where a reading jumps to another part of
 * the chart or leaves the frame.
 */
export function mainland(d: string): Point[] {
  const stretches: Point[][] = []
  let last: Point | undefined
  let stretch: Point[] | undefined
  for (const point of alongPath(d, 6000)) {
    const [x, y] = point
    if (last && distance(point, last) > JUMP) stretch = undefined
    last = point
    if (x < 0 || y < 0 || x > W || y > H) {
      stretch = undefined
      continue
    }
    if (!stretch) {
      stretch = []
      stretches.push(stretch)
    }
    stretch.push(point)
  }
  const first = stretches.toSorted((a, b) => b.length - a.length)[0]!
  return spaced([first[0]![0] > first.at(-1)![0] ? first.toReversed() : first], 600)
}

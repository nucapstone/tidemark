/**
 * The shore slide 13's chart is drawn from, and the mainland line the move
 * from slide 12 ends on.
 */
import { type Point, distance, lerp } from '@tidemark/kit/drawing'

import { Plate } from '../../../../.vitepress/lib/shared/front/cycle/plate.ts'
import { SETTLING } from '../../../../.vitepress/lib/shared/front/cycle/schemas.ts'
import { SHORE } from '../../../../.vitepress/lib/shared/gauges/map/coast.ts'
import type { Scene } from '../../beats/scene.ts'
import { H, W } from '../../stage/schemas.ts'
import * as geometry from '../../transition/geometry.ts'
import { contours } from './closing-iso.ts'

// Past the frame by more than the farthest line stands off the shore, 212 units.
const LATTICE = { height: H + 520, step: 4, width: W + 520, x: -260, y: -260 } as const

/**
 * The shore continues far enough beyond both edges that no contour ends
 * inside the frame.
 */
export function chart(sc: Scene) {
  const view = [
    { latitude: 44, longitude: -71.1 },
    { latitude: 44, longitude: -66.5 }
  ]
  const fit = new Plate(view, { ...SETTLING.plate, height: H, pad: 0, reach: 250, width: W })
  // Stroked whole on every frame of the swell, so thinned to what the 1.2 line shows.
  const d = fit.traced(SHORE, 2.5)
  const path = sc.el('path', { d, id: sc.id('shore') }, sc.defs)
  return { d, offshore: contours(d, LATTICE), shore: `#${path.id}` }
}

/**
 * Follow the longest stretch of the mainland inside the frame. Splitting
 * the chart at each move keeps islands separate. The 600 samples are evenly
 * spaced along the shore, west to east.
 */
export function mainland(d: string): Point[] {
  const stretches: Point[][] = []
  for (const path of geometry.thinned(d, 0)) {
    let stretch: Point[] | undefined
    for (const point of path) {
      const [x, y] = point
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
  }
  const first = stretches.toSorted((a, b) => b.length - a.length)[0]!
  const shore = first[0]![0] < first.at(-1)![0] ? first : first.toReversed()
  const at = [0]
  for (let i = 1; i < shore.length; i++) at.push(at[i - 1]! + distance(shore[i]!, shore[i - 1]!))
  let j = 1
  return Array.from({ length: 600 }, (_, i) => {
    const d0 = (at.at(-1)! * i) / 599
    while (j < shore.length - 1 && at[j]! < d0) j++
    const f = (d0 - at[j - 1]!) / (at[j]! - at[j - 1]! || 1)
    const a = shore[j - 1]!
    const b = shore[j]!
    return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)]
  })
}

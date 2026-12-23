/**
 * The mainland's shore inside the frame, which the move from slide 12 ends on.
 */
import { type Point, distance, lerp } from '@tidemark/kit/drawing'

import { H, W } from '../../stage/schemas.ts'
import * as geometry from '../../transition/geometry.ts'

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

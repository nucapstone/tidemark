/**
 * The outline of the ground slide 6's passes never reach, worked out from their
 * swaths' corners.
 */
import { type Box, type Point, polygon } from '@tidemark/kit/drawing'

/**
 * A straight side from its upper end to its lower one.
 */
type Side = readonly [top: Point, bottom: Point]

/**
 * A trapezoid between two sides, from one height to another.
 */
interface Run {
  bottom: number
  left: Side
  right: Side
  top: number
}

/**
 * Where `side` stands across at height `y`.
 */
const across = ([[ax, ay], [bx, by]]: Side, y: number): number => ax + ((bx - ax) * (y - ay)) / (by - ay)

/**
 * The height two sides cross at, or nothing where they do not.
 */
function crossing([[ax, ay], [bx, by]]: Side, [[cx, cy], [dx, dy]]: Side): number | undefined {
  const turn = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx)
  if (!turn) return undefined
  const s = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / turn
  const t = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / turn
  return s > 0 && s < 1 && t > 0 && t < 1 ? ay + s * (by - ay) : undefined
}

/**
 * The sides of a polygon that rise or fall, a level one bounding no height.
 */
const sidesOf = (corners: readonly Point[]): Side[] =>
  corners.flatMap((from, k): Side[] => {
    const to = corners[(k + 1) % corners.length]!
    if (from[1] === to[1]) return []
    return [from[1] < to[1] ? [from, to] : [to, from]]
  })

/**
 * The path of what `quads`, each convex, leave of `box`, as trapezoids between
 * the heights where a corner stands or two sides cross.
 */
export function uncovered([x, y, width, height]: Box, quads: readonly (readonly Point[])[]): string {
  const [low, high] = [y, y + height]
  const west: Side = [
    [x, low],
    [x, high]
  ]
  const east: Side = [
    [x + width, low],
    [x + width, high]
  ]
  const shapes = quads.map(sidesOf)
  const sides = [west, east, ...shapes.flat()]
  const heights = [low, high, ...quads.flat().map(corner => corner[1])]
  for (const [k, side] of sides.entries())
    for (const other of sides.slice(k + 1)) {
      const at = crossing(side, other)
      if (at !== undefined) heights.push(at)
    }
  const levels = [...new Set(heights)].filter(at => at >= low && at <= high).toSorted((a, b) => a - b)
  const runs: Run[] = []
  let open = new Map<string, Run>()
  for (const [k, top] of levels.slice(0, -1).entries()) {
    const bottom = levels[k + 1]!
    const middle = (top + bottom) / 2
    const spans = shapes
      .map(shape => shape.filter(([from, to]) => from[1] < middle && to[1] > middle))
      .filter(span => span.length === 2)
      .map(span => span.toSorted((a, b) => across(a, middle) - across(b, middle)) as [Side, Side])
      .toSorted(([a], [b]) => across(a, middle) - across(b, middle))
    const next = new Map<string, Run>()
    let wall = west
    const gap = (to: Side): void => {
      const right = across(to, middle) < across(east, middle) ? to : east
      if (across(right, middle) <= across(wall, middle)) return
      const key = `${sides.indexOf(wall)}:${sides.indexOf(right)}`
      let run = open.get(key)
      if (!run) runs.push((run = { bottom, left: wall, right, top }))
      run.bottom = bottom
      next.set(key, run)
    }
    for (const [left, right] of spans) {
      gap(left)
      if (across(right, middle) > across(wall, middle)) wall = right
    }
    gap(east)
    open = next
  }
  return runs
    .map(({ bottom, left, right, top }) =>
      polygon([
        [across(left, top), top],
        [across(right, top), top],
        [across(right, bottom), bottom],
        [across(left, bottom), bottom]
      ])
    )
    .join('')
}

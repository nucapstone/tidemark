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
 * The pairs of sides, from left to right, that bound what `shapes` leave open
 * between `west` and `east` at height `y`.
 */
function gapsAt(east: Side, shapes: readonly (readonly Side[])[], west: Side, y: number): [Side, Side][] {
  const spans = shapes
    .map(shape => shape.filter(([from, to]) => from[1] < y && to[1] > y))
    .filter(span => span.length === 2)
    .map(span => span.toSorted((a, b) => across(a, y) - across(b, y)) as [Side, Side])
    .toSorted(([a], [b]) => across(a, y) - across(b, y))
  const gaps: [Side, Side][] = []
  let wall = west
  for (const [left, right] of [...spans, [east, east] as const]) {
    const end = across(left, y) < across(east, y) ? left : east
    if (across(end, y) > across(wall, y)) gaps.push([wall, end])
    if (across(right, y) > across(wall, y)) wall = right
  }
  return gaps
}

/**
 * The heights from `low` to `high` where a corner of `quads` stands or two of
 * `sides` cross, from the top down.
 */
function levelsOf(high: number, low: number, quads: readonly (readonly Point[])[], sides: Side[]): number[] {
  const heights = [low, high, ...quads.flat().map(corner => corner[1])]
  for (const [k, side] of sides.entries())
    for (const other of sides.slice(k + 1)) {
      const at = crossing(side, other)
      if (at !== undefined) heights.push(at)
    }
  return [...new Set(heights)].filter(at => at >= low && at <= high).toSorted((a, b) => a - b)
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
  const levels = levelsOf(high, low, quads, sides)
  const runs: Run[] = []
  let open = new Map<string, Run>()
  for (const [k, top] of levels.slice(0, -1).entries()) {
    const bottom = levels[k + 1]!
    const next = new Map<string, Run>()
    for (const [left, right] of gapsAt(east, shapes, west, (top + bottom) / 2)) {
      const key = `${sides.indexOf(left)}:${sides.indexOf(right)}`
      let run = open.get(key)
      if (!run) runs.push((run = { bottom, left, right, top }))
      run.bottom = bottom
      next.set(key, run)
    }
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

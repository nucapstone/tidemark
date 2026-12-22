/**
 * The pencil's strokes: center lines with a hand's unevenness, and a stroke
 * drawn on along its line, thinning at each end.
 */
import { type Point, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { fx } from './motion.ts'
import type { Pencil } from './pencil.ts'
import { EASE, run } from './timeline.ts'

/**
 * The pencil's stroke width, and how far a stroke's ends thin.
 */
export const PEN = { taper: 9, width: 2.6 } as const

/**
 * A fixed jitter in -1 to 1 for index `i`, the same on every frame and seek.
 */
export const jit = (i: number): number => {
  const raw = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return (raw - Math.floor(raw)) * 2 - 1
}

/**
 * `count + 1` points, `at(share, index)` for share from 0 to 1.
 */
export const along = (count: number, at: (share: number, index: number) => Point): Point[] =>
  Array.from({ length: count + 1 }, (_, index) => at(index / count, index))

/**
 * The center lines the pencil's marks follow, each with a hand's small
 * unevenness fixed by `seed`.
 */
export const SHAPE = {
  caret: (x: number, y: number): Point[] => [
    [x - 10, y + 12],
    [x - 5, y + 6],
    [x, y],
    [x + 5, y + 6],
    [x + 10, y + 12]
  ],
  head: (x: number, y: number, dir = -1): Point[] => [
    [x - dir * 13, y - 8],
    [x, y],
    [x - dir * 13, y + 7]
  ],
  line: (from: number, to: number, y: number, seed = 0): Point[] =>
    along(Math.max(3, Math.ceil((to - from + 14) / 8)), (share, index) => [
      lerp(from - 7, to + 7, share),
      y - 3 * share - 1.6 * Math.sin(Math.PI * share) + 0.7 * jit(seed + index)
    ]),
  shaft: (x0: number, y0: number, x1: number, y1: number): Point[] =>
    along(16, share => [lerp(x0, x1, share), lerp(y0, y1, share) + 6 * Math.sin(Math.PI * share)]),
  swoosh: (from: number, to: number, y: number, rise = 4): Point[] =>
    along(12, share => [lerp(from - 4, to + 8, share), y + 1.5 * Math.sin(Math.PI * share) - rise * share ** 3])
} as const

/**
 * The distance along a run of points at each of them.
 */
function lengths(points: readonly Point[]): number[] {
  const sums = [0]
  for (let index = 1; index < points.length; index++) {
    const [x, y] = points[index]!
    const [px, py] = points[index - 1]!
    sums.push(sums[index - 1]! + Math.hypot(x - px, y - py))
  }
  return sums
}

/**
 * The outline of a stroke drawn to `limit` along its length: a band around its
 * center line, full width in its body and thinning over the taper at each end.
 * Returns the outline and where the point of the stroke stands.
 */
function outline(points: readonly Point[], sums: readonly number[], limit: number, width: number) {
  const left: string[] = []
  const right: string[] = []
  const total = sums.at(-1)!
  let head: Point = points[0]!
  for (const [index, point] of points.entries()) {
    let [x, y] = point
    let reached = sums[index]!
    if (reached > limit) {
      const share = (limit - sums[index - 1]!) / (reached - sums[index - 1]! || 1)
      x = lerp(points[index - 1]![0], x, share)
      y = lerp(points[index - 1]![1], y, share)
      reached = limit
    }
    const [ax, ay] = points[Math.max(0, index - 1)]!
    const [bx, by] = points[Math.min(points.length - 1, index + 1)]!
    const dx = bx - ax
    const dy = by - ay
    const norm = Math.hypot(dx, dy) || 1
    const half = (width * (0.32 + 0.68 * Math.min(1, (reached + 1) / PEN.taper, (total - reached + 1) / PEN.taper))) / 2
    left.push(`${fx(x - (dy / norm) * half)} ${fx(y + (dx / norm) * half)}`)
    right.push(`${fx(x + (dy / norm) * half)} ${fx(y - (dx / norm) * half)}`)
    head = [x, y]
    if (reached >= limit) break
  }
  return { d: `M${left.join('L')}L${right.toReversed().join('L')}Z`, head }
}

/**
 * One pen stroke, drawn on from its start as its progress runs from 0 to 1.
 */
export class Stroke {
  readonly path: SVGPathElement
  #head: Point = [0, 0]
  #last = -1
  #lengths: number[] = [0]
  #points: readonly Point[] = [[0, 0]]
  readonly #pencil: Pencil
  readonly #width: number

  constructor(pencil: Pencil, sc: Scene, parent: Element, width: number) {
    this.#pencil = pencil
    this.#width = width
    this.path = sc.el('path', { class: 'tk-stroke', opacity: 0 }, parent)
  }

  /**
   * Sets the stroke's center line, drawn at once as far as the stroke has come.
   */
  shape(points: readonly Point[]): this {
    this.#points = points
    this.#lengths = lengths(points)
    if (this.#last >= 0) this.#draw()
    return this
  }

  /**
   * Draws the stroke to its progress at `now`, once it began at `from` and ran
   * `length` seconds, and returns that progress.
   */
  run(now: number, from: number, length: number, ease = EASE.pen): number {
    const share = run(now, from, length, ease)
    if (share !== this.#last) {
      this.#last = share
      this.#draw()
    }
    if (share > 0 && share < 1) this.#pencil.reach(this.#head[0], this.#head[1], from)
    return share
  }

  #draw(): void {
    const total = this.#lengths.at(-1)!
    if (this.#last <= 0 || total <= 0) this.path.setAttribute('opacity', '0')
    else {
      const { d, head } = outline(this.#points, this.#lengths, this.#last * total, this.#width)
      this.#head = head
      this.path.setAttribute('d', d)
      this.path.setAttribute('opacity', '1')
    }
  }
}

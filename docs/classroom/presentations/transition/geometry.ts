/**
 * Where a slide's parts stand, in the stage's units: boxes, middles, extents,
 * lengths, and stroke widths read off the page, a path's points and corners, a
 * curve through them, a swath's strip, the fit between two sets of points, a
 * card cut out of the frame.
 */
import { type Point, lerp } from '../../../.vitepress/lib/shared/svg.ts'
import { CARD, H, W }       from '../stage/schemas.ts'
import { pairsOf, pixels }  from '../stage/svg.ts'


/**
 * A box in the stage's units, beside its middle.
 */
export interface Boxed {
  cx : number
  cy : number
  h  : number
  w  : number
  x  : number
  y  : number
}

/**
 * A part's box in the stage's units from its own geometry, beside the scale it
 * is drawn at.
 */
export interface Extent {
  scale : number
  x0    : number
  x1    : number
  y0    : number
  y1    : number
}

/**
 * A swath's outline as one long strip: its middle, its direction along the
 * track and that direction's angle, and its half length and half width.
 */
export interface Strip {
  a     : number
  angle : number
  b     : number
  c     : Point
  u     : Point
}

/**
 * A rectangle's outline with rounded corners, as path data.
 */
const roundRect = (x: number, y: number, w: number, h: number, r: number): string =>
    `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}`
  + `V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}`
  + `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}`
  + `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`

/**
 * A closed outline as `n` points spaced evenly along it, every corner kept
 * among them.
 */
export function around(points: readonly Point[], n: number): Point[] {
  const edges = points
    .map((point, index): [Point, Point, number] => {
      const next = points[(index + 1) % points.length]!
      return [point, next, Math.hypot(next[0] - point[0], next[1] - point[1])]
    })
    .filter(([, , length]) => length > 1e-6)
  const total  = edges.reduce((sum, [, , length]) => sum + length, 0)
  const counts = edges.map(([, , length]) => Math.max(1, Math.round(n * length / total)))
  const sum    = (): number => counts.reduce((all, count) => all + count, 0)
  while (sum() > n) counts[counts.indexOf(Math.max(...counts))]! -= 1
  while (sum() < n) counts[counts.indexOf(Math.max(...counts))]! += 1
  return edges.flatMap(([from, to], index) => Array.from({ length: counts[index]! }, (_, k): Point => [
    lerp(from[0], to[0], k / counts[index]!),
    lerp(from[1], to[1], k / counts[index]!)
  ]))
}

/**
 * A cubic Bézier's value at `s` through its four controls.
 */
export const bezier = (s: number, a: number, b: number, c: number, e: number): number =>
  (1 - s) ** 3 * a + 3 * (1 - s) ** 2 * s * b + 3 * (1 - s) * s * s * c + s ** 3 * e

/**
 * Where `part` stands on `layer`, in the stage's units, as the page lays it
 * out.
 */
export function boxOf(part: Element, layer: Element): Boxed {
  const frame        = layer.getBoundingClientRect()
  const k            = frame.width / W
  const box          = part.getBoundingClientRect()
  const [x, y, w, h] = [(box.left - frame.left) / k, (box.top - frame.top) / k, box.width / k, box.height / k]
  return { cx: x + w / 2, cy: y + h / 2, h, w, x, y }
}

/**
 * A part's middle from its own geometry, so a beat that has not yet shown it
 * does not move it.
 */
export function centerOf(part: SVGGraphicsElement, svg: SVGSVGElement): Point {
  const box   = part.getBBox()
  const point = matrixOf(part.parentNode as SVGGraphicsElement, svg).transformPoint({
    x : box.x + box.width / 2,
    y : box.y + box.height / 2
  })
  return [point.x, point.y]
}

/**
 * Sets `target` to `first` followed by `then`, field by field, so a moment that
 * composes two matrices makes no new one.
 */
export function composed(target: DOMMatrix, first: DOMMatrixReadOnly, then: DOMMatrixReadOnly): void {
  const { a, b, c, d, e, f } = first
  target.a                   = a * then.a + c * then.b
  target.b                   = b * then.a + d * then.b
  target.c                   = a * then.c + c * then.d
  target.d                   = b * then.c + d * then.d
  target.e                   = a * then.e + c * then.f + e
  target.f                   = b * then.e + d * then.f + f
}

/**
 * A path's corners, for the plain outlines the slides draw with M, L, H, V,
 * and Z, absolute or relative.
 */
export function cornersIn(d: string): Point[] {
  const points: Point[] = []
  let [x, y]            = [0, 0]
  for (const [, op = '', args = ''] of d.matchAll(/([MLHVZmlhvz])([^MLHVZmlhvz]*)/gu)) {
    const values   = numbers(args)
    const relative = op === op.toLowerCase()
    const kind     = op.toUpperCase()
    if (kind === 'H') {
      for (const value of values) points.push([x = relative ? x + value : value, y])
    } else if (kind === 'V') {
      for (const value of values) points.push([x, y = relative ? y + value : value])
    } else {
      for (let index = 0; index + 1 < values.length; index += 2) {
        const [dx, dy] = [values[index]!, values[index + 1]!]
        ;[x, y] = relative ? [x + dx, y + dy] : [dx, dy]
        points.push([x, y])
      }
    }
  }
  return points
}

/**
 * The whole frame and a little past it with a card at (`x`, `y`), `w` by
 * `h`, cut out of it, as path data a clip reads even-odd, so whatever it clips
 * passes under the card.
 */
export const cutOut = (x: number, y: number, w: number, h: number): string =>
  `M-10 -10H${W + 10}V${H + 10}H-10Z${roundRect(x, y, w, h, CARD.r)}`

/**
 * A part's box in the stage's units from its own geometry, beside the scale it
 * is drawn at.
 */
export function extentOf(part: SVGGraphicsElement, svg: SVGSVGElement): Extent {
  const box    = part.getBBox()
  const matrix = matrixOf(part, svg)
  const near   = matrix.transformPoint({ x: box.x, y: box.y })
  const far    = matrix.transformPoint({ x: box.x + box.width, y: box.y + box.height })
  return { scale: Math.hypot(matrix.a, matrix.b), x0: near.x, x1: far.x, y0: near.y, y1: far.y }
}

/**
 * The values of `lengths`, each a length a part's geometry holds, in that
 * part's own units.
 */
export const lengthsOf = <Lengths extends readonly SVGAnimatedLength[]>(
  ...lengths: Lengths
): { -readonly [K in keyof Lengths]: number } =>
  lengths.map(length => length.baseVal.value) as { -readonly [K in keyof Lengths]: number }

/**
 * The matrix that carries a part's own units onto the stage's, as a
 * `DOMMatrix` where the browser hands back its older `SVGMatrix`.
 */
export const matrixOf = (part: SVGGraphicsElement, svg: SVGSVGElement): DOMMatrix =>
  DOMMatrix.fromMatrix(svg.getScreenCTM()!.inverse().multiply(part.getScreenCTM()!))

/**
 * Every number a path's data writes, in order.
 */
export const numbers = (d: string): number[] => (d.match(/-?\d*\.?\d+(?:e-?\d+)?/gu) ?? []).map(Number)

/**
 * A path's runs of points in the stage's units, one run for each move in its
 * data.
 */
export function runsOf(part: SVGPathElement, svg: SVGSVGElement): Point[][] {
  const matrix = matrixOf(part, svg)
  return part.getAttribute('d')!.split(/(?=M)/u)
    .map(run => pairsOf(numbers(run)).map(([x, y]): Point => {
      const point = matrix.transformPoint({ x, y })
      return [point.x, point.y]
    }))
    .filter(points => points.length > 1)
}

/**
 * The scale and shift that carry one set of points onto another, fitted
 * through every pair.
 */
export function similarity(pairs: readonly (readonly [Point, Point])[]): {
  s  : number,
  tx : number,
  ty : number
} {
  const n                = pairs.length
  const [ax, ay, bx, by] = pairs.reduce(
    ([sx, sy, tx, ty], [[x1, y1], [x2, y2]]) => [sx + x1 / n, sy + y1 / n, tx + x2 / n, ty + y2 / n],
    [0, 0, 0, 0]
  )
  let [num, den] = [0, 0]
  for (const [[x1, y1], [x2, y2]] of pairs) {
    num += (x1 - ax) * (x2 - bx) + (y1 - ay) * (y2 - by)
    den += (x1 - ax) ** 2 + (y1 - ay) ** 2
  }
  const s = num / den
  return { s, tx: bx - s * ax, ty: by - s * ay }
}

/**
 * `count` points evenly along the Catmull-Rom curve through `points`, so a
 * line drawn through them stays round however far it is stretched.
 */
export function spline(points: readonly Point[], count: number): Point[] {
  return Array.from({ length: count }, (_, j): Point => {
    const u        = j / (count - 1) * (points.length - 1)
    const i        = Math.min(points.length - 2, Math.floor(u))
    const s        = u - i
    const [p1, p2] = [points[i]!, points[i + 1]!]
    const p0       = points[Math.max(0, i - 1)]!
    const p3       = points[Math.min(points.length - 1, i + 2)]!
    const along    = (k: 0 | 1): number =>
      0.5 * (2 * p1[k] + (p2[k] - p0[k]) * s + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * s * s
      + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * s ** 3)
    return [along(0), along(1)]
  })
}

/**
 * A swath's outline as one long strip, read by its points' second moments.
 */
export function stripOf(part: SVGPathElement, svg: SVGSVGElement): Strip {
  const points     = runsOf(part, svg).flat()
  const n          = points.length
  const c: Point   = points.reduce(([sx, sy], [x, y]) => [sx + x / n, sy + y / n], [0, 0])
  let [xx, yy, xy] = [0, 0, 0]
  for (const [x, y] of points) {
    xx += (x - c[0]) ** 2
    yy += (y - c[1]) ** 2
    xy += (x - c[0]) * (y - c[1])
  }
  const angle    = Math.atan2(2 * xy, xx - yy) / 2
  const u: Point = [Math.cos(angle), Math.sin(angle)]
  let [a, b]     = [0, 0]
  for (const [x, y] of points) {
    a = Math.max(a, Math.abs((x - c[0]) * u[0] + (y - c[1]) * u[1]))
    b = Math.max(b, Math.abs((y - c[1]) * u[0] - (x - c[0]) * u[1]))
  }
  return { a, angle, b, c, u }
}

/**
 * A part's stroke width in the stage's units.
 */
export const strokeOf = (part: SVGGraphicsElement, svg: SVGSVGElement): number =>
  widthOf(part) * extentOf(part, svg).scale

/**
 * A path's runs of points thinned to one every `step` of its own units, for a
 * drawing that needs only its shape.
 */
export const thinned = (d: string, step: number): Point[][] => d.split(/(?=M)/u)
  .map(run => pairsOf(numbers(run)).reduce<Point[]>((kept, [x, y]) => {
    const last = kept.at(-1)
    if (!last || Math.hypot(x - last[0], y - last[1]) >= step) kept.push([x, y])
    return kept
  }, []))
  .filter(points => points.length > 3)

/**
 * A part's stroke width in its own units, as the page computes it.
 */
export const widthOf = (part: Element): number => pixels(getComputedStyle(part).strokeWidth)

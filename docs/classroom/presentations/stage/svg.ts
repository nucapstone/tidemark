/**
 * The stage's own arithmetic beside what the kit's `docs/kit/drawing/svg.ts`
 * provides through `@tidemark/kit/drawing`: the stage's units as shares of a
 * layer, how far a point stands along a line, the bearing a mark turns to, the
 * ramp of stops a gradient runs through, the frame of a filter in the stage's
 * units, an opacity and a style in hundredths as text and on a part, a flat run
 * of coordinates as points, a shape's points moved in place, a computed length
 * as a number, and an id the page has not yet given.
 */
import * as svg from '@tidemark/kit/drawing'

import { H, W } from './schemas.ts'


/**
 * One stop of a gradient a ramp runs through, as its offset, its opacity, and
 * the class its color takes from the sheet where it departs from the ramp's.
 */
export type Faded = readonly [offset: number, opacity: number, cls?: string]

/**
 * Every value from none to ten in hundredths, as the text a style takes, made
 * once so a frame writes no new string.
 */
const HUNDREDTHS = Array.from({ length: 1001 }, (_, k) => (k / 100).toFixed(2))
/**
 * Every share from none to whole in thousandths, as the text an opacity takes,
 * made once so a frame writes no new string.
 */
const SHARES = Array.from({ length: 1001 }, (_, k) => String(k / 1000))

let given = 0

/**
 * Stage units across as a share of a layer's box, so a drawing set on a held
 * frame stays true however the window is sized.
 */
export const across = (x: number): string => `${(x / W * 100).toFixed(3)}%`

/**
 * The degrees a mark turns to head along (`x`, `y`), where a mark drawn heading
 * up turns none.
 */
export const bearing = (x: number, y: number): number => Math.atan2(y, x) / svg.DEGREE + 90

/**
 * Stage units down as a share of a layer's box.
 */
export const down = (y: number): string => `${(y / H * 100).toFixed(3)}%`

/**
 * `amount` as the text an opacity takes, to the thousandth.
 */
export const opacityOf = (amount: number): string => SHARES[Math.round(svg.clamp(amount) * 1000)]!

/**
 * Sets `part`'s opacity to `amount`, leaving a whole one to the sheet.
 */
export function opacityTo(part: ElementCSSInlineStyle, amount: number): void {
  part.style.opacity = amount < 1 ? opacityOf(amount) : ''
}

/**
 * A flat run of coordinates, `x` then `y`, as its points.
 */
export const pairsOf = (values: readonly number[]): svg.Point[] => Array.from(
  { length: Math.floor(values.length / 2) },
  (_, index) => [values[2 * index]!, values[2 * index + 1]!]
)

/**
 * A length the page computed, such as `2.5px`, as its number of pixels, or
 * zero where it computed none.
 */
export const pixels = (length: string): number => Number(length.replace('px', ''))

/**
 * `count` points appended to `shape`, each one a frame moves in place.
 */
export const pointed = (shape: SVGPolygonElement | SVGPolylineElement, count: number): DOMPoint[] =>
  Array.from({ length: count }, () => shape.points.appendItem(shape.ownerSVGElement!.createSVGPoint()))

/**
 * A gradient in the stage's own units, unless `attributes` sets its units,
 * whose stops run through the opacities `faded` gives, each stop's color left
 * to the sheet through the class it names or, where it names none, `stop`,
 * which fades the ground.
 */
export function ramp<Tag extends 'linearGradient' | 'radialGradient'>(
  tag        : Tag,
  attributes : svg.Live,
  faded      : readonly Faded[],
  parent     : Element,
  stop       : string = 'tk-fade-stop'
): SVGElementTagNameMap[Tag] {
  const made = svg.node(tag, { gradientUnits: 'userSpaceOnUse', ...attributes }, parent)
  for (const [offset, opacity, cls = stop] of faded) {
    svg.node('stop', { 'class': cls, 'offset': offset, 'stop-opacity': opacity }, made)
  }
  return made
}

/**
 * Writes `value` as the style `name` on `part`, held between none and ten,
 * only when its hundredths change, keeping the last written in `last[slot]`.
 */
export function setHundredths(
  part  : SVGElement,
  name  : string,
  value : number,
  last  : Int16Array,
  slot  : number
): void {
  const index = Math.round(svg.clamp(value, 0, 10) * 100)
  if (last[slot] === index) return
  last[slot] = index
  part.style.setProperty(name, HUNDREDTHS[index]!)
}

/**
 * How far `point` stands along the line from `from` to `to`, zero at `from`
 * and one at `to`.
 */
export const share = ([x, y]: svg.Point, [ax, ay]: svg.Point, [bx, by]: svg.Point): number =>
  ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)

/**
 * A filter in the stage's own units across `box`, from the frame's left edge
 * unless `box` sets its `x`, its colors worked in `colors`.
 */
export const staged = (
  parent : Element,
  name   : string,
  box    : { height: number, width: number, x?: number, y: number },
  colors : string | null = 'sRGB'
): SVGFilterElement => svg.node('filter', {
  'color-interpolation-filters' : colors,
  'filterUnits'                 : 'userSpaceOnUse',
  'id'                          : uid(name),
  'primitiveUnits'              : 'userSpaceOnUse',
  'x'                           : 0,
  ...box
}, parent)

/**
 * An id the page has not yet given, named for `name`.
 */
export const uid = (name: string): string => `tk${name}${++given}`

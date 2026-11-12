export type Attributes = Readonly<Record<string, Value>>

export type Box = readonly [left: number, top: number, across: number, down: number]

/**
 * What a live element is made with, where a value that is null, undefined, or
 * false leaves its attribute unset, and `text` sets its words.
 */
export type Live = Readonly<Record<string, Value | boolean | null | undefined>>

export type Point = readonly [x: number, y: number]

type Value = number | string

/**
 * What an SVG file draws, meaning its own box, how wide and how tall that box
 * is, and every element inside it but the sheet that colors them.
 */
export interface Drawn {
  across  : number
  box     : Box
  down    : number
  inked   : string
  viewBox : string
}

export const DEGREE                   = Math.PI / 180
const ESCAPES: Record<string, string> = { '"': '&quot;', '&': '&amp;', '<': '&lt;', '>': '&gt;' }
/**
 * A file's own box and everything it draws, where its opening tag ends at the
 * first `>`.
 */
const FILED = /^<svg[^>]*\bviewBox="([^"]+)"[^>]*>(.*)<\/svg>\s*$/su
/**
 * An id a drawing declares, or a reference to one, split into what leads it
 * and the id itself.
 */
const REFERENCED = /(\bid="|url\(#|href="#)([^")]+)/gu
/**
 * How near two places along a span sit before they count as one, which
 * absorbs the drift of adding a step many times over.
 */
const SAME                            = 1e-9
const SHEET                           = /<style>.*?<\/style>/su
export const TAU                      = Math.PI * 2
const XMLNS                           = 'http://www.w3.org/2000/svg'

/**
 * What an element takes to mark a state it is in, an attribute with no value
 * that a variant of its classes or a rule of the drawings' sheet reads, or
 * nothing where it is not in it.
 */
export const flag = (on: boolean): '' | undefined => on ? '' : undefined

/**
 * Writes each of `attributes` onto `element` as written, unrounded, since a
 * live element's fractions, such as a stop's offset or a mark's opacity, keep
 * every place, and leaves unset each whose value is null, undefined, or false.
 */
export function assign(element: Element, attributes: Live): void {
  for (const [key, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue
    if (key === 'text') element.textContent = String(value)
    else element.setAttribute(key, String(value))
  }
}

/**
 * The point `share` of the way from `from` to `to`.
 */
export const between = ([fromX, fromY]: Point, [toX, toY]: Point, share: number): Point =>
  [lerp(fromX, toX, share), lerp(fromY, toY, share)]

export const circle = ([cx, cy]: Point, r: number, attributes: Attributes = {}): string =>
  el('circle', { ...attributes, cx, cy, r })

export function clamp(value: number, low = 0, high = 1): number {
  return Math.min(Math.max(value, low), high)
}

/**
 * A cross of two strokes through `[x, y]`, each reaching `r` along both
 * diagonals, the mark a figure draws for a value it sets aside.
 */
export const cross = ([x, y]: Point, r: number): string =>
  `M${xy([x - r, y - r])} L${xy([x + r, y + r])} M${xy([x + r, y - r])} L${xy([x - r, y + r])}`

export const distance = ([ax, ay]: Point, [bx, by]: Point): number => Math.hypot(ax - bx, ay - by)

/**
 * Reads an SVG file's box, how wide and how tall that box is, and what the file
 * draws, leaving its sheet behind, so a page setting the drawing inline colors
 * it from its own classes and nothing the file declares reaches the rest of the
 * page.
 */
export function drawnIn(file: string): Drawn {
  const [, viewBox, inked] = FILED.exec(file) ?? []
  if (!viewBox?.trim()) throw new Error('the file carries no viewBox')
  if (!inked?.trim()) throw new Error('the file draws nothing')
  const [x = 0, y = 0, across = 0, down = 0] = viewBox.split(' ').map(Number)
  return { across, box: [x, y, across, down], down, inked: inked.replace(SHEET, ''), viewBox }
}

/**
 * Turns the corners of a path with a small arc, so an angle reads as one taken
 * deliberately. A corner with no room for an arc on either leg stays sharp.
 *
 * Args:
 *   points : The corners the path turns, in order.
 *   radius : How wide an arc a corner takes where both its legs allow one.
 */
export function eased(points: readonly Point[], radius: number): string {
  const corners = points.slice(1, -1).map((turn, index) => {
    const from  = points[index]!
    const onto  = points[index + 2]!
    const into  = distance(turn, from)
    const away  = distance(onto, turn)
    const reach = Math.min(radius, into / 2, away / 2)

    if (reach < 1.5) return `L${xy(turn)}`

    const back = [(turn[0] - from[0]) / into * reach, (turn[1] - from[1]) / into * reach] as const
    const on   = [(onto[0] - turn[0]) / away * reach, (onto[1] - turn[1]) / away * reach] as const
    return `L${xy([turn[0] - back[0], turn[1] - back[1]])}`
         + `Q${xy(turn)} ${xy([turn[0] + on[0], turn[1] + on[1]])}`
  })

  return [`M${xy(points[0]!)}`, ...corners, `L${xy(points.at(-1)!)}`].join('')
}

export function el(name: string, attributes: Attributes = {}, children: readonly string[] = []): string {
  const pairs = Object.entries(attributes)
    .map(([key, value]) => ` ${key}="${escape(value)}"`)
    .join('')
  return children.length > 0 ? `<${name}${pairs}>${children.join('')}</${name}>` : `<${name}${pairs}/>`
}

export function escape(value: Value): string {
  return fmt(value).replaceAll(/["&<>]/gu, character => ESCAPES[character]!)
}

/**
 * Rounds to `places` decimal places, for a value that needs finer steps than
 * the tenths a drawing is written in.
 */
export function fixed(value: Value, places: number): string {
  if (typeof value === 'string') return value
  const scale   = 10 ** places
  const rounded = Math.round(value * scale) / scale
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

/**
 * Rounds to a tenth, so a drawing renders the same byte for byte wherever it is
 * built.
 */
export const fmt = (value: Value): string => fixed(value, 1)

/**
 * Rounds every value of an element's attributes to a tenth, as `fmt` rounds
 * one, so a widget's element renders the same byte for byte wherever it is
 * built.
 */
export const formatted = (attributes: Attributes): Record<string, string> =>
  Object.fromEntries(Object.entries(attributes).map(([key, value]) => [key, fmt(value)]))

/**
 * Sets `markup`, as the functions here write it, into `parent` as live
 * elements, handing back the first of them.
 */
export function inserted(markup: string, parent: Element): SVGElement {
  const holder     = node('g')
  holder.innerHTML = markup
  const first      = holder.firstElementChild as SVGElement
  parent.append(...holder.childNodes)
  return first
}

/**
 * The number `share` of the way from `from` to `to`.
 */
export const lerp = (from: number, to: number, share: number): number => from + (to - from) * share

export const level = (y: number, from: number, to: number): string => `M${xy([from, y])} H${fmt(to)}`

/**
 * Makes a live element of `name`, for a drawing that moves its parts after it
 * is drawn rather than one written out whole as markup, appended to `parent`
 * where one is given.
 */
export function node<Name extends keyof SVGElementTagNameMap>(
  name       : Name,
  attributes : Live     = {},
  parent?    : Element
): SVGElementTagNameMap[Name] {
  const made = document.createElementNS(XMLNS, name)
  assign(made, attributes)
  parent?.append(made)
  return made
}

/**
 * A flat run of coordinates, `x` then `y`, as its points.
 */
export const pairsOf = (values: readonly number[]): Point[] => Array.from(
  { length: Math.floor(values.length / 2) },
  (_, index) => [values[2 * index]!, values[2 * index + 1]!]
)

/**
 * Writes `share` as a percentage to thousandths, as a style places a part by a
 * share of the box it stands in.
 */
export const percent = (share: number): string => `${fixed(share * 100, 3)}%`

export const plumb = (x: number, from: number, to: number): string => `M${xy([x, from])} V${fmt(to)}`

/**
 * The point standing `radius` from `middle` at `degrees`, clockwise from three
 * o'clock as a drawing's downward y turns them.
 */
export const polar = ([x, y]: Point, radius: number, degrees: number): Point =>
  [x + radius * Math.cos(degrees * DEGREE), y + radius * Math.sin(degrees * DEGREE)]

export const polygon = (points: readonly Point[]): string => `${trail(points)} Z`

export function range(from: number, to: number, step: number): number[] {
  const count = Math.floor((to - from) / step + SAME) + 1
  return Array.from({ length: Math.max(count, 0) }, (_, index) => from + index * step)
}

/**
 * How far each of `centers` reaches toward the one before it and the one
 * after it along their axis, halfway to that neighbor and never past `half`,
 * in the order `centers` takes. Two neighbors' spans meet without overlapping.
 */
export function reaches(centers: readonly number[], half: number): [before: number, after: number][] {
  const order = centers.map((_, at) => at).toSorted((one, other) => centers[one]! - centers[other]!)
  const spans = centers.map((): [number, number] => [half, half])
  for (const [from, to] of order.slice(0, -1).map((at, index) => [at, order[index + 1]!] as const)) {
    const gap = Math.min(half, (centers[to]! - centers[from]!) / 2)
    spans[from]![1] = gap
    spans[to]![0]   = gap
  }
  return spans
}

/**
 * Builds a document's root, writing `box` as its viewBox beside the SVG
 * namespace.
 */
export const root = (box: Box, attributes: Attributes, children: readonly string[]): string =>
  el('svg', { ...attributes, viewBox: box.map(fmt).join(' '), xmlns: XMLNS }, children)

/**
 * Samples a curve every `step` from `from` to `to`, at the height `at` gives
 * each place. A span `step` does not divide takes `to` as a last, shorter
 * step, so the curve always reaches the end it was drawn to.
 */
export function sampled(from: number, to: number, step: number, at: (x: number) => number): Point[] {
  const places = range(from, to, step)
  const short  = to - places.at(-1)! > SAME ? [to] : []
  return [...places, ...short].map(x => [x, at(x)])
}

/**
 * Gives every id a drawing declares, and every reference to one, the suffix
 * `scope`, so two drawings on one page each fill from their own gradient and
 * trim to their own paper, since a reference resolves to the first element in
 * the page that carries its id.
 */
export const scoped = (markup: string, scope: string): string =>
  markup.replaceAll(REFERENCED, (_, lead: string, id: string) => `${lead}${id}-${scope}`)

export function ticks(at: readonly number[], from: number, reach: number, across = true): string {
  return at.map(value => across
    ? `M${xy([value, from])} v${fmt(reach)}`
    : `M${xy([from, value])} h${fmt(reach)}`).join(' ')
}

export function trail(points: readonly Point[], lead: 'L' | 'M' = 'M'): string {
  return points.map((point, index) => `${index === 0 ? lead : 'L'}${xy(point)}`).join(' ')
}

export function words(content: string, attributes: Attributes = {}): string {
  return el('text', attributes, [escape(content)])
}

export const xy = ([x, y]: Point): string => `${fmt(x)} ${fmt(y)}`

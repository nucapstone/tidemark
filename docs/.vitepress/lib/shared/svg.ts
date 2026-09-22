export type Box = readonly [left: number, top: number, across: number, down: number]

export type Point = readonly [x: number, y: number]

type Value = number | string

export const TAU = Math.PI * 2

const ESCAPES: Record<string, string> = { '"': '&quot;', '&': '&amp;', '<': '&lt;', '>': '&gt;' }

export function clamp(value: number, low = 0, high = 1): number {
  return Math.min(Math.max(value, low), high)
}

export const closedTo = (path: string, y: number, left: number, right: number): string =>
  `${path} L${xy([right, y])} L${xy([left, y])} Z`

export const distance = ([ax, ay]: Point, [bx, by]: Point): number => Math.hypot(ax - bx, ay - by)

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
    const [fromX, fromY] = points[index]!
    const [ontoX, ontoY] = points[index + 2]!
    const into           = distance(turn, [fromX, fromY])
    const away           = distance([ontoX, ontoY], turn)
    const reach          = Math.min(radius, into / 2, away / 2)

    if (reach < 1.5) return `L${xy(turn)}`

    const back = [(turn[0] - fromX) / into * reach, (turn[1] - fromY) / into * reach] as const
    const on   = [(ontoX - turn[0]) / away * reach, (ontoY - turn[1]) / away * reach] as const
    return `L${xy([turn[0] - back[0], turn[1] - back[1]])}`
         + `Q${xy(turn)} ${xy([turn[0] + on[0], turn[1] + on[1]])}`
  })

  return [`M${xy(points[0]!)}`, ...corners, `L${xy(points.at(-1)!)}`].join('')
}

export function el(
  name       : string,
  attributes : Readonly<Record<string, Value>> = {},
  children   : readonly string[] = []
): string {
  const pairs = Object.entries(attributes).map(([key, value]) => ` ${key}="${escape(value)}"`).join('')
  return children.length > 0 ? `<${name}${pairs}>${children.join('')}</${name}>` : `<${name}${pairs}/>`
}

export function escape(value: Value): string {
  return fmt(value).replaceAll(/["&<>]/gu, character => ESCAPES[character]!)
}

/** Rounds to a tenth, so a drawing renders the same byte for byte wherever it is built. */
export function fmt(value: Value): string {
  if (typeof value === 'string') return value
  const rounded = Math.round(value * 10) / 10
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

export const level = (y: number, from: number, to: number): string => `M${xy([from, y])} H${fmt(to)}`

export const plumb = (x: number, from: number, to: number): string => `M${xy([x, from])} V${fmt(to)}`

export const polygon = (points: readonly Point[]): string => `${trail(points)} Z`

export function range(from: number, to: number, step: number): number[] {
  const count = Math.floor((to - from) / step + 1e-9) + 1
  return Array.from({ length: Math.max(count, 0) }, (_, index) => from + index * step)
}

export function ticks(at: readonly number[], from: number, reach: number, across = true): string {
  return at.map(value => across
    ? `M${xy([value, from])} v${fmt(reach)}`
    : `M${xy([from, value])} h${fmt(reach)}`).join(' ')
}

export function trail(points: readonly Point[], lead: 'L' | 'M' = 'M'): string {
  return points.map((point, index) => `${index === 0 ? lead : 'L'}${xy(point)}`).join(' ')
}

export function viewBox(source: string): Box {
  const box = /viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/u.exec(source)
  if (!box) throw new Error('an SVG carries no viewBox to read its origin and span from')
  const [, left, top, across, down] = box
  return [Number(left), Number(top), Number(across), Number(down)]
}

export function words(content: string, attributes: Readonly<Record<string, Value>> = {}): string {
  return el('text', attributes, [escape(content)])
}

export const xy = ([x, y]: Point): string => `${fmt(x)} ${fmt(y)}`

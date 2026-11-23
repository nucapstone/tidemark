import * as svg                                                 from '@tidemark/kit/drawing'
import { bisector, extent, greatest, least, mean, pairs, sort } from 'd3-array'

import * as shore from './shore.ts'

/**
 * How a route running across the coast is laid out, its height and the room
 * it keeps at each edge, with the least a corner of its shore stands off the
 * line between its neighbors, in pixels.
 */
interface Across {
  readonly pad  : number
  readonly tall : number
  readonly turn : number
}

/**
 * How a route running down the coast is laid out, the width its line turns
 * inside and where the middle of that width stands, the room it keeps above
 * its first stop and below its last, and the least a corner of its shore
 * stands off the line between its neighbors, in pixels, beside how many steps
 * the shore is averaged over on the way down.
 */
interface Down {
  readonly band   : number
  readonly middle : number
  readonly pad    : number
  readonly steps  : number
  readonly turn   : number
}

/**
 * A box on the drawing, its left, top, right, and bottom edges.
 */
type Edges = readonly [left: number, top: number, right: number, bottom: number]

/**
 * A route along the coast, the corners its line turns and each station's stop
 * on it, the first station up the coast at its start.
 */
export interface Route {
  readonly line  : readonly svg.Point[]
  readonly stops : readonly shore.Stop[]
}

/**
 * How the route a narrow column sets across its width is laid out.
 */
export const ACROSS: Across = { pad: 30, tall: 92, turn: 7 }
/**
 * How the route a wide column sets down its height is laid out.
 */
const DOWN: Down = { band: 34, middle: 31, pad: 16, steps: 26, turn: 3 }
/**
 * How far a name's letters run and how far its box reaches from its stop, in
 * pixels, as the mono face sets them at 11 pixels.
 */
const NAMED = { gap: 2, letter: 6.6, radius: 12, tall: 14 } as const
/**
 * The name a stop takes where a station's own name runs too long beside it.
 */
const TOWNS: Readonly<Record<string, string>> = { 'Cutler Farris Wharf': 'Cutler', 'Seavey Island': 'Seavey' }

/**
 * How far along `line` the point of it nearest `at` stands, in corners and
 * the share of the way to the next.
 */
function along(line: readonly svg.Point[], at: svg.Point): number {
  const feet = pairs(line).map((leg, index) => [index + shareOf(at, leg), footOf(at, leg)] as const)
  return least(feet, ([, foot]) => svg.distance(foot, at))![0]
}

/**
 * The box the mark of a stop takes.
 */
function edgesOf([x, y]: svg.Point): Edges {
  return [x - NAMED.radius, y - NAMED.radius, x + NAMED.radius, y + NAMED.radius]
}

/**
 * The point of a leg nearest `at`.
 */
const footOf = (at: svg.Point, leg: readonly [svg.Point, svg.Point]): svg.Point =>
  svg.between(...leg, shareOf(at, leg))

const meets = (one: Edges, other: Edges): boolean =>
  one[0] < other[2] && other[0] < one[2] && one[1] < other[3] && other[1] < one[3]

/**
 * The route through `points` in legs at whole eighths of a turn, each a
 * diagonal and then a straight run, as a transit map draws its lines.
 */
function octilinear(points: readonly svg.Point[]): svg.Point[] {
  const out = [points[0]!]
  for (const [x, y] of points.slice(1)) {
    const [fromX, fromY] = out.at(-1)!
    const [right, down]  = [x - fromX, y - fromY]
    const diagonal       = Math.min(Math.abs(right), Math.abs(down))
    out.push([fromX + Math.sign(right) * diagonal, fromY + Math.sign(down) * diagonal], [x, y])
  }
  return out.filter((point, index) => index === 0 || svg.distance(point, out[index - 1]!) > 0.5)
}

/**
 * The point of `line` as far along it as `place` gives, in corners and the
 * share of the way to the next.
 */
function pointAt(line: readonly svg.Point[], place: number): svg.Point {
  const from = Math.min(Math.floor(place), line.length - 2)
  return svg.between(line[from]!, line[from + 1]!, place - from)
}

/**
 * The share of a leg the point of it nearest `at` stands at.
 */
function shareOf([x, y]: svg.Point, [[fromX, fromY], [toX, toY]]: readonly [svg.Point, svg.Point]): number {
  const [right, down] = [toX - fromX, toY - fromY]
  return svg.clamp(((x - fromX) * right + (y - fromY) * down) / (right ** 2 + down ** 2))
}

/**
 * The shore from the first station down to the last, averaged over `steps`
 * steps so it keeps the coast's turns and never doubles back, each step the
 * shore runs near none of left out.
 */
function spine(steps: number): svg.Point[] {
  const [top, bottom] = extent(shore.FALLING.stops, stop => stop.at[1]) as [number, number]
  const step          = (bottom - top) / steps
  return svg.range(0, steps, 1).flatMap(index => {
    const y = top + index * step
    const x = mean(shore.FALLING.shore.filter(point => Math.abs(point[1] - y) <= step * 0.75), point => point[0])
    return x === undefined ? [] : [[x, y] as const]
  })
}

/**
 * `points` with every corner nearer than `turn` to the line between the
 * corners kept either side of it left out, as Douglas and Peucker do.
 */
function simplified(points: readonly svg.Point[], turn: number): svg.Point[] {
  const [first, last] = [points[0]!, points.at(-1)!]
  const span          = svg.distance(first, last)
  const off           = ([x, y]: svg.Point): number =>
    Math.abs((last[0] - first[0]) * (first[1] - y) - (first[0] - x) * (last[1] - first[1])) / span
  const far           = greatest(svg.range(1, points.length - 2, 1), index => off(points[index]!))
  if (far === undefined || off(points[far]!) <= turn) return [first, last]
  return [...simplified(points.slice(0, far + 1), turn).slice(0, -1), ...simplified(points.slice(far), turn)]
}

/**
 * The spots the name of a stop tries, over it and under it, then beside it,
 * then at each of its corners.
 */
function spotsOf({ at: [x, y], name }: shore.Stop): Edges[] {
  const { gap, letter, tall } = NAMED
  const wide = townOf(name).length * letter + gap
  const box  = (left: number, top: number): Edges => [left, top, left + wide, top + tall]
  const [left, top, right, bottom] = edgesOf([x, y])
  return [
    box(x - wide / 2, top - gap - tall), box(x - wide / 2, bottom + gap),
    box(right + 4, y - tall / 2), box(left - 4 - wide, y - tall / 2),
    box(right - gap, top - tall), box(left + gap - wide, top - tall),
    box(right - gap, bottom), box(left + gap - wide, bottom)
  ]
}

/**
 * The route across a column `width` pixels wide, its line ending at its first
 * and last stops.
 */
export function acrossRoute(width: number, { pad, tall, turn }: Across = ACROSS): Route {
  const [left, right] = extent(shore.LEVEL.stops, stop => stop.at[0]) as [number, number]
  const [top, bottom] = extent(shore.LEVEL.stops, stop => stop.at[1]) as [number, number]
  const scale         = Math.min((width - 2 * pad) / (right - left), (tall - 2 * pad) / (bottom - top))
  const place         = ([x, y]: svg.Point): svg.Point => [
    width / 2 + (x - (left + right) / 2) * scale,
    tall / 2 + (y - (top + bottom) / 2) * scale
  ]
  const coast        = shore.LEVEL.shore.map(place)
  const reach        = 2 * (width + tall)
  const [east, west] = [coast[0]!, coast.at(-1)!]
  const whole        = octilinear(simplified(
    [[east[0] + reach, east[1]], ...coast, [west[0] - reach, west[1]]],
    turn
  ))
  const stops      = shore.LEVEL.stops.map(({ at, name }) => ({ name, place: along(whole, place(at)) }))
  const [from, to] = extent(stops, stop => stop.place) as [number, number]
  return {
    line  : [pointAt(whole, from), ...whole.slice(Math.floor(from) + 1, Math.ceil(to)), pointAt(whole, to)],
    stops : stops.map(stop => ({ at: pointAt(whole, stop.place), name: stop.name }))
  }
}

/**
 * The route down a column `tall` pixels high, each stop as far down it as its
 * station stands down the coast.
 */
export function downRoute(tall: number, { band, middle, pad, steps, turn }: Down = DOWN): Route {
  const coast         = spine(steps)
  const [top, bottom] = extent(shore.FALLING.stops, stop => stop.at[1]) as [number, number]
  const [left, right] = extent(coast, point => point[0]) as [number, number]
  const down          = (y: number): number => svg.lerp(pad, tall - pad, (y - top) / (bottom - top))
  const line          = octilinear(simplified(
    coast.map(([x, y]) => [middle + ((x - left) / (right - left) - 0.5) * band, down(y)] as const),
    turn
  ))
  const below         = bisector((point: svg.Point) => point[1])
  return {
    line  : line,
    stops : shore.FALLING.stops.map(({ at: [, y], name }) => {
      const next         = svg.clamp(below.left(line, down(y)), 1, line.length - 1)
      const [from, onto] = [line[next - 1]!, line[next]!]
      return { at: [svg.lerp(from[0], onto[0], svg.clamp((down(y) - from[1]) / (onto[1] - from[1]))), down(y)], name }
    })
  }
}

/**
 * Where the name of each stop starts on its baseline inside a box `width` by
 * `tall` pixels, the one `picked` placed first and the rest by name, each at
 * the first spot that meets no stop and no name placed before it, and a name
 * with no such spot left out.
 */
export function labelled(
  picked : string,
  stops  : readonly shore.Stop[],
  width  : number,
  tall   : number = ACROSS.tall
): Map<string, svg.Point> {
  const taken = stops.map(stop => edgesOf(stop.at))
  const order = sort(stops, stop => stop.name === picked ? 0 : 1, stop => stop.name)
  return new Map(order.flatMap(stop => {
    const spot = spotsOf(stop).find(each =>
      each[0] >= 0 && each[1] >= 0 && each[2] <= width && each[3] <= tall && !taken.some(box => meets(box, each)))
    if (!spot) return []
    taken.push(spot)
    return [[stop.name, [spot[0] + 1, spot[3] - 3]] as const]
  }))
}

/**
 * The name a stop takes beside its line, the station's own or the town it
 * stands in.
 */
export const townOf = (name: string): string => TOWNS[name] ?? name

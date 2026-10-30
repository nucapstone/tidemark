import * as svg                       from '@tidemark/kit/drawing'
import { bisectRight, cumsum, pairs } from 'd3-array'

import { alongOf }     from '../../schedule/ring.ts'
import * as schedule   from '../../schedule/schedule.ts'
import type { Flight } from '../cycle/flight.ts'
import { between }     from '../cycle/frame.ts'
import type { Plate }  from '../cycle/plate.ts'

type Place = schedule.Place

/**
 * One half swath on the plate, its inner edge 10 km off the nadir track and its
 * outer edge 60 km off it, each running point for point beside the track.
 */
interface Half {
  inner : readonly svg.Point[]
  outer : readonly svg.Point[]
}

/**
 * The part of the plate a drawing shows, from `top` down `height` in the
 * plate's units.
 */
interface Shown {
  height : number
  top    : number
}

/**
 * A line across a half swath, from its inner edge to its outer edge.
 */
type Across = readonly [inner: svg.Point, outer: svg.Point]

/**
 * Each pass's ground on the plate its network draws, projected once for each.
 */
const GROUNDS = new WeakMap<Flight, Ground>()

/**
 * A pass's ground on a plate: its nadir track in the order it flew it, how far
 * along the track each point lies, measured on the plate, and its two half
 * swaths, the left first as seen facing the way it flies, each edge's points
 * standing beside the track's own. JPL's `SWOT Science Data Products User
 * Handbook` sets each half swath 10 to 60 km off the track, which the schedule
 * outlines carry.
 */
export class Ground {
  readonly along    : readonly number[]
  /**
   * How far along the track it enters and leaves the plate's own height, in
   * the order it flies.
   */
  readonly crossing : readonly [enter: number, leave: number]
  readonly halves   : readonly Half[]
  readonly track    : readonly svg.Point[]

  readonly #feet  = new Map<string, number>()
  readonly #plate : Plate
  #shown?         : Shown & { span: [enter: number, leave: number] }

  constructor(flight: Flight, plate: Plate) {
    const project = (points: readonly svg.Point[]): svg.Point[] => points.map(point => plate.project(point))
    this.#plate   = plate
    this.track    = project(schedule.PASSES.get(flight.number)!.track)
    this.along    = [0, ...cumsum(pairs(this.track, svg.distance))]
    this.halves   = schedule.HALVES.get(flight.number)!.map(outline => ({
      inner : project(outline.slice(0, this.track.length)),
      outer : project(outline.slice(this.track.length).toReversed())
    }))
    this.crossing = this.shown({ height: plate.height, top: 0 })
  }

  /**
   * `flight`'s ground on `plate`, projected once for each pass.
   */
  static of(flight: Flight, plate: Plate): Ground {
    const known = GROUNDS.get(flight)
    if (known) return known
    const ground = new Ground(flight, plate)
    GROUNDS.set(flight, ground)
    return ground
  }

  /**
   * How wide a half swath stands on the plate, across the track at its middle.
   */
  get width(): number {
    const [[inner, outer]] = this.across(this.length / 2)
    return svg.distance(inner, outer)
  }

  /**
   * How far along the track the whole of it runs.
   */
  get length(): number {
    return this.along.at(-1)!
  }

  /**
   * Each half swath's line across the track `at` along it, from its inner edge
   * to its outer edge.
   */
  across(at: number): [left: Across, right: Across] {
    const [left, right] = this.halves.map(({ inner, outer }): Across =>
      [this.#on(inner, at), this.#on(outer, at)])
    return [left!, right!]
  }

  /**
   * How far along the track the point nearest `place` lies, where a line across
   * the swath from the place meets the track, measured once for each place.
   */
  foot(place: Place): number {
    const known = this.#feet.get(place.station)
    if (known !== undefined) return known
    const along = alongOf(this.#plate.at(place), this.track)
    this.#feet.set(place.station, along)
    return along
  }

  /**
   * The point on the nadir track `at` along it.
   */
  nadir(at: number): svg.Point {
    return this.#on(this.track, at)
  }

  /**
   * How far along the track it crosses the level `y` down the plate, held to
   * whichever of its ends lies nearer that level where it never reaches it.
   */
  level(y: number): number {
    const downs         = this.track.map(([, down]) => down - y)
    const [first, last] = [this.track[0]![1], this.track.at(-1)![1]]
    const index         = pairs(downs).findIndex(([from, to]) => from * to <= 0) + 1
    if (index === 0) return Math.abs(first - y) < Math.abs(last - y) ? 0 : this.length
    const [from, to] = [this.track[index - 1]![1], this.track[index]![1]]
    return svg.lerp(this.along[index - 1]!, this.along[index]!, (y - from) / (to - from))
  }

  /**
   * The stretch of the track inside the part of the plate a drawing shows,
   * from `top` down `height`, as how far along the track it enters and leaves
   * that part, in the order it flies, measured once for each part a drawing
   * shows in turn.
   */
  shown({ height, top }: Shown): [enter: number, leave: number] {
    if (this.#shown?.height !== height || this.#shown.top !== top) {
      const ends   = [this.level(top), this.level(top + height)]
      this.#shown = { height, span: [Math.min(...ends), Math.max(...ends)], top }
    }
    return this.#shown.span
  }

  /**
   * Each half swath's two edges over the stretch of the track from `from` to
   * `to` along it, its inner edge first, each in the order the pass flies.
   */
  edges(from: number, to: number): [inner: svg.Point[], outer: svg.Point[]][] {
    return this.halves.map(({ inner, outer }) => [this.#over(inner, from, to), this.#over(outer, from, to)])
  }

  /**
   * Each half swath's outline over the stretch of the track from `from` to
   * `to` along it, running out along its inner edge and back along its outer
   * edge.
   */
  stretch(from: number, to: number): svg.Point[][] {
    return this.edges(from, to).map(([inner, outer]) => inner.concat(outer.toReversed()))
  }

  /**
   * Each half swath's line across the track at every whole step of `step` from
   * the track's start, from `from` to `to` along it, so a mark set on each
   * stands still however much of the track a drawing shows.
   */
  rows(from: number, to: number, step: number): Across[] {
    return svg.range(Math.ceil(from / step) * step, to, step).flatMap(at => this.across(at))
  }

  /**
   * The nadir track over the stretch from `from` to `to` along it.
   */
  tracked(from: number, to: number): svg.Point[] {
    return this.#over(this.track, from, to)
  }

  /**
   * The point `at` along the track on `line`, one of the lines that run point
   * for point beside it, held to the track's ends.
   */
  #on(line: readonly svg.Point[], at: number): svg.Point {
    const index = svg.clamp(bisectRight(this.along, at), 1, this.along.length - 1)
    const [from, to] = [this.along[index - 1]!, this.along[index]!]
    return between(line[index - 1]!, line[index]!, svg.clamp((at - from) / (to - from)))
  }

  /**
   * The points of `line`, one of the lines that run point for point beside the
   * track, over the stretch from `from` to `to` along it.
   */
  #over(line: readonly svg.Point[], from: number, to: number): svg.Point[] {
    const inside = this.along.flatMap((along, index) => along > from && along < to ? [line[index]!] : [])
    return [this.#on(line, from), ...inside, this.#on(line, to)]
  }
}

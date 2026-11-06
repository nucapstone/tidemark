import * as svg                       from '@tidemark/kit/drawing'
import { bisectRight, cumsum, pairs } from 'd3-array'

import { alongOf }           from '../../schedule/ring.ts'
import * as schedule         from '../../schedule/schedule.ts'
import type { Flight }       from '../cycle/flight.ts'
import type { Plate, Shown } from '../cycle/plate.ts'
import type { Front }        from '../cycle/schemas.ts'

/**
 * A line across a half swath, from its inner edge to its outer edge.
 */
type Across = readonly [inner: svg.Point, outer: svg.Point]

/**
 * One half swath on the plate, its inner edge 10 km off the nadir track and its
 * outer edge 60 km off it, each running point for point beside the track.
 */
interface Half {
  inner : readonly svg.Point[]
  outer : readonly svg.Point[]
}

/**
 * How far along a pass's track its front stands `flown` days after the pass
 * flies, and how many days after the pass flies it stands `along` so far.
 */
interface Pace {
  along : (flown: number) => number
  flown : (along: number) => number
}

/**
 * How far along a pass's track it enters a stretch of the plate's height and
 * leaves it, in the order it flies.
 */
type Span = readonly [enter: number, leave: number]

/**
 * Each pass's ground on the plate its network draws, projected once for each.
 */
const GROUNDS = new WeakMap<Flight, Ground>()

/**
 * A pass's ground on a plate: its nadir track in the order it flew it, how far
 * along the track each point lies, measured on the plate, its two half swaths,
 * the left first as seen facing the way it flies, each edge's points standing
 * beside the track's own, and the stretch of the track across the plate's own
 * height. JPL's `SWOT Science Data Products User Handbook` sets each half swath
 * 10 to 60 km off the track, which the schedule outlines carry.
 */
export class Ground {
  readonly along    : readonly number[]
  readonly crossing : Span
  readonly halves   : readonly Half[]
  readonly track    : readonly svg.Point[]

  readonly #feet  = new Map<schedule.Place, number>()
  readonly #plate : Plate
  #shown?         : Shown & { span: Span }

  constructor(flight: Flight, plate: Plate) {
    const project = (points: readonly svg.Point[]): svg.Point[] => points.map(point => plate.project(point))
    this.track    = project(schedule.PASSES.get(flight.number)!.track)
    this.along    = [0, ...cumsum(pairs(this.track, svg.distance))]
    this.halves   = schedule.HALVES.get(flight.number)!.map(outline => ({
      inner : project(outline.slice(0, this.track.length)),
      outer : project(outline.slice(this.track.length).toReversed())
    }))
    this.crossing = this.#span({ height: plate.height, top: 0 }, [this.track])
    this.#plate   = plate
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
   * How far the track leans over the stretch where its half swaths cross
   * `part` of the plate, or across the plate's own height where no part is
   * named, in degrees, as the turn clockwise on the screen carrying the plate's
   * downward line onto the line from where the track enters that stretch to
   * where it leaves it, the same whichever way the pass flies.
   */
  lean(part?: Shown): number {
    const [enter, leave] = part ? this.shown(part) : this.crossing
    const [x1, y1]       = this.nadir(enter)
    const [x2, y2]       = this.nadir(leave)
    const downward       = Math.sign(y2 - y1) || 1
    return Math.atan2(downward * (x1 - x2), downward * (y2 - y1)) / svg.DEGREE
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
   * How far along the track the point nearest `place` on the plate lies, where
   * the line of the swath crossing it meets the track, measured once for each
   * place.
   */
  foot(place: schedule.Place): number {
    const known = this.#feet.get(place)
    if (known !== undefined) return known
    const foot = alongOf(this.#plate.at(place), this.track)
    this.#feet.set(place, foot)
    return foot
  }

  /**
   * How far along the track `line`, the track or a line running point for
   * point beside it, crosses the level `y` down the plate, held to whichever of
   * its ends lies nearer that level where it never reaches it.
   */
  level(y: number, line: readonly svg.Point[] = this.track): number {
    const downs         = line.map(([, down]) => down - y)
    const [first, last] = [line[0]![1], line.at(-1)![1]]
    const index         = pairs(downs).findIndex(([from, to]) => from * to <= 0) + 1
    if (index === 0) return Math.abs(first - y) < Math.abs(last - y) ? 0 : this.length
    const [from, to] = [line[index - 1]![1], line[index]![1]]
    return svg.lerp(this.along[index - 1]!, this.along[index]!, (y - from) / (to - from))
  }

  /**
   * The point on the nadir track `at` along it.
   */
  nadir(at: number): svg.Point {
    return this.#on(this.track, at)
  }

  /**
   * The outline of both half swaths and the gap at nadir between them over the
   * stretch of the track from `from` to `to` along it, the left half's outer
   * edge the way the pass flies and the right half's back.
   */
  outline(from: number, to: number): svg.Point[] {
    const [left, right] = this.halves.map(({ outer }) => this.#over(outer, from, to))
    return [...left!, ...right!.toReversed()]
  }

  /**
   * The front's pace along the track, which crosses the plate's own height at
   * one pace from the front's `lead` before the pass flies to the end of its
   * `spread` after.
   */
  paced({ lead, spread }: Front): Pace {
    const [enter, leave] = this.crossing
    const speed          = (leave - enter) / (lead + spread)
    return { along: flown => enter + speed * (flown + lead), flown: along => (along - enter) / speed - lead }
  }

  /**
   * The stretch of the track over which the half swaths cross the part of the
   * plate a drawing shows, from where the first of their edges enters that
   * part to where the last leaves it, so a line across them at either end
   * stands wholly outside it, measured once for each part a drawing shows in
   * turn.
   */
  shown(part: Shown): Span {
    if (this.#shown?.height !== part.height || this.#shown.top !== part.top) {
      const edges = this.halves.flatMap(({ inner, outer }) => [inner, outer])
      this.#shown = { ...part, span: this.#span(part, edges) }
    }
    return this.#shown.span
  }

  /**
   * The point `at` along the track on `line`, one of the lines that run point
   * for point beside it, held to the track's ends.
   */
  #on(line: readonly svg.Point[], at: number): svg.Point {
    const index = svg.clamp(bisectRight(this.along, at), 1, this.along.length - 1)
    const [from, to] = [this.along[index - 1]!, this.along[index]!]
    return svg.between(line[index - 1]!, line[index]!, svg.clamp((at - from) / (to - from)))
  }

  /**
   * The points of `line`, one of the lines that run point for point beside the
   * track, over the stretch from `from` to `to` along it.
   */
  #over(line: readonly svg.Point[], from: number, to: number): svg.Point[] {
    const inside = this.along.flatMap((along, index) => along > from && along < to ? [line[index]!] : [])
    return [this.#on(line, from), ...inside, this.#on(line, to)]
  }

  /**
   * How far along the track the first of `lines` enters the stretch of the
   * plate's height from `top` down `height` and the last leaves it, in the
   * order the pass flies.
   */
  #span({ height, top }: Shown, lines: readonly (readonly svg.Point[])[]): Span {
    const ends = lines.flatMap(line => [this.level(top, line), this.level(top + height, line)])
    return [Math.min(...ends), Math.max(...ends)]
  }
}

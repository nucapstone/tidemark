import type { Route } from './route.ts'
import { clamp }      from '../../drawing/svg.ts'

/**
 * One part of the course the dot runs, as how long it is and the key of the
 * seat it rounds or the link it runs down.
 */
export interface Part {
  key    : string
  length : number
  rounds : boolean
}

/**
 * A part as the course lays it, `from` the course's head.
 */
export interface Placed extends Part {
  from: number
}

/**
 * How near two places along the course stand before they count as one, which
 * absorbs the drift of adding many lengths together.
 */
const SAME = 1e-3

/**
 * The course the dot runs down a route, round each box it takes from where
 * the route enters it to where it leaves, then down the link to the next, as
 * one line every part of the drawing is placed along.
 *
 * The strip counts the dot's place as the number of boxes it has reached and
 * its share of the way to the next, where the last of its steps stands for
 * the whole route run.
 */
export class Course {
  readonly parts   : readonly Placed[]
  readonly total   : number
  readonly #keyed  : ReadonlyMap<string, Placed>
  readonly #marks  : readonly number[]
  readonly #starts : readonly number[]

  /**
   * Lays `parts` end to end in the order given, each seat's round followed by
   * the link to the next seat.
   */
  constructor(parts: readonly Part[]) {
    let from   = 0
    this.parts = parts.map(part => {
      const placed = { ...part, from }
      from        += part.length
      return placed
    })
    this.total   = from
    this.#keyed  = new Map(this.parts.map(part => [part.key, part]))
    this.#starts = this.parts.filter(part => part.rounds).map(part => part.from)
    this.#marks  = [...this.#starts.slice(0, -1), this.total]
  }

  /**
   * How many steps the strip counts, one for each box the route takes.
   */
  get steps(): number {
    return this.#starts.length
  }

  /**
   * A course round each seat of `route` and down each link between them, in
   * the order the route takes them, each part as long as `length` gives the
   * key of its seat or its link.
   */
  static along(route: Route, length: (key: string) => number): Course {
    const part = (key: string, rounds: boolean): Part => ({ key, length: length(key), rounds })
    return new Course(route.seats.flatMap((seat, index) => {
      const link = route.links[index]
      return link === undefined ? [part(seat, true)] : [part(seat, true), part(link, false)]
    }))
  }

  /**
   * The part the dot runs along once it has come `travelled` down the course,
   * and nothing before it sets out or once it has landed.
   */
  at(travelled: number): Placed | undefined {
    return travelled > 0 && travelled < this.total
      ? this.parts.find(part => travelled <= part.from + part.length)
      : undefined
  }

  /**
   * How much of `part` is drawn once the dot has come `travelled` down the
   * course, from none to the whole of it.
   */
  drawn(part: Placed, travelled: number): number {
    return clamp((travelled - part.from) / Math.max(part.length, SAME))
  }

  /**
   * A course taking `step` of its length at each seat of `route` and none
   * between them, for a route listed with no drawing to measure it on.
   */
  static even(route: Route, step: number): Course {
    return Course.along(route, key => route.has(key) ? step : 0)
  }

  /**
   * How far down the course the strip's `step` stands, which a fraction of a
   * step places between two of them.
   */
  lengthAt(step: number): number {
    const at = clamp(Math.floor(step), 0, this.#marks.length - 1)
    return at >= this.#marks.length - 1
      ? this.total
      : this.#marks[at]! + (step - at) * (this.#marks[at + 1]! - this.#marks[at]!)
  }

  /**
   * The part of the course keyed `key`, or nothing where the course holds no
   * such part.
   */
  part(key: string): Placed | undefined {
    return this.#keyed.get(key)
  }

  /**
   * The box the dot has reached last once it has come `travelled` down the
   * course, counted from the route's first.
   */
  reached(travelled: number): number {
    return Math.max(0, this.#starts.findLastIndex(start => start <= travelled + SAME))
  }

  /**
   * How far down the course the dot first reaches the seat `key`, or the
   * course's head where it never does.
   */
  reaches(key: string): number {
    return this.parts.find(part => part.rounds && part.key === key)?.from ?? 0
  }

  /**
   * The strip's step the dot stands at once it has come `travelled` down the
   * course, a fraction of a step on the way between two of them.
   */
  stepAt(travelled: number): number {
    const next = this.#marks.findIndex(mark => travelled < mark)
    if (next <= 0) return next === 0 ? 0 : this.#marks.length - 1
    const [low, high] = [this.#marks[next - 1]!, this.#marks[next]!]
    return next - 1 + (travelled - low) / Math.max(high - low, SAME)
  }
}

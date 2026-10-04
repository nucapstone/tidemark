import type { StepName } from './steps.ts'

/**
 * One step along a route, as the seat it takes on the plate, the step itself,
 * and the answer it gives where the step is a question.
 */
export interface Stop {
  seat : string
  step : StepName
  yes? : boolean
}

/**
 * The answer that sent the fetch along a link, or `plain` for a link no
 * question sends it down, and `off` for a seat the route never reaches.
 */
export type Tone = 'no' | 'off' | 'plain' | 'yes'

/**
 * The key of the link from the seat `from` to the seat `to`.
 */
export const joined = (from: string, to: string): string => `${from}>${to}`

/**
 * The tone of a link a question sends the fetch down with the answer `yes`,
 * or of a link no question sends it down.
 */
export const toneOf = (yes?: boolean): Exclude<Tone, 'off'> =>
  yes === undefined ? 'plain' : yes ? 'yes' : 'no'

/**
 * The steps the fetch takes for one gauge in the order it takes them, beside
 * the seats and links they run through.
 */
export class Route {
  /**
   * The key of every link the route runs down, in order.
   */
  readonly links : readonly string[]
  /**
   * Every seat the route takes, in order.
   */
  readonly seats : readonly string[]
  readonly stops : readonly Stop[]
  readonly #at   : ReadonlyMap<string, number>

  constructor(stops: readonly Stop[]) {
    this.stops = stops
    this.seats = stops.map(stop => stop.seat)
    this.links = this.seats.slice(1).map((seat, index) => joined(this.seats[index]!, seat))
    this.#at   = new Map(this.seats.map((seat, index) => [seat, index]))
  }

  /**
   * The answer the question at `seat` gives on this route, or nothing where
   * the seat is not a question or the route never reaches it.
   */
  answer(seat: string): boolean | undefined {
    return this.stops[this.#at.get(seat) ?? -1]?.yes
  }

  /**
   * The route from `seat` on, which is empty where the route never reaches it.
   */
  from(seat: string): Route {
    return new Route(this.has(seat) ? this.stops.slice(this.#at.get(seat)) : [])
  }

  has(seat: string): boolean {
    return this.#at.has(seat)
  }

  /**
   * The answer that led the route into `seat`, or `off` where the route never
   * reaches it.
   */
  tone(seat: string): Tone {
    const at = this.#at.get(seat)
    return at === undefined ? 'off' : toneOf(this.stops[at - 1]?.yes)
  }
}

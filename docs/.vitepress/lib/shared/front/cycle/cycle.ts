import { smoothstep } from '@tidemark/kit/drawing'

import type { Place }              from '../../schedule/schedule.ts'
import type { Flight }             from './flight.ts'
import type { Network }            from './network.ts'
import { SETTLING, type Settling } from './schemas.ts'

/**
 * One pass's ring on one place, meaning how many days ago it landed, below zero
 * before it lands, when it lands, in days into the cycle, how many days ago it
 * landed as its pass's line to it reads the cycle as a loop, the pass, and
 * which of the place's rings it is, counting the first pass the cycle flies
 * over the place as its innermost, 0.
 */
export interface Ring {
  age     : number
  landing : number
  line    : number
  number  : number
  order   : number
  place   : Place
}

/**
 * The network's cycle at one moment, `time` days into the lap `lap` counts
 * from 0. On the opening lap, lap 0, the one a reader meets after the page has
 * drawn every ring settled, every ring has long since landed, and the lap runs
 * only through the cycle's close. From lap 2 on, a line whose ring landed late
 * in the lap before fades on into this one, since that lap drew it.
 */
export class Cycle {
  /**
   * The pass flying now, meaning the last whose lines have set off this lap,
   * or the cycle's last before the first's have, which the card names through
   * the close as the first pass's lines set off for the lap after.
   */
  readonly flying : Flight
  /**
   * Every ring that has landed.
   */
  readonly landed  : readonly Ring[]
  readonly lap     : number
  readonly network : Network
  /**
   * Every ring of the cycle, each pass's on each place it covers, in the order
   * the cycle flies the passes and each pass reaches its places.
   */
  readonly rings : readonly Ring[]
  readonly time  : number

  readonly #spec: Settling

  constructor(network: Network, time: number, lap = 1, spec: Settling = SETTLING) {
    const { flights } = network
    const orders      = new Map<string, number>()
    this.lap     = lap
    this.network = network
    this.time    = time
    this.#spec   = spec
    this.rings   = flights.flatMap(flight => flight.covers.map(station => {
      const landing = spec.ruler.playhead?.landing?.(network, flight, station, spec)
                    ?? flight.landing(station, spec.fan.spread)
      const order   = orders.get(station) ?? 0
      orders.set(station, order + 1)
      return {
        age     : this.opening ? Infinity : time - landing,
        landing : landing,
        line    : this.#since(landing, spec.fan.fade),
        number  : flight.number,
        order   : order,
        place   : network.place(station)
      }
    }))
    this.landed  = this.rings.filter(ring => ring.age >= 0)
    this.flying  = flights.findLast(flight => flight.day - spec.fan.lead <= time) ?? flights.at(-1)!
  }

  /**
   * The cycle as its close begins on the opening lap, where the clock starts
   * from a page that drew every ring settled.
   */
  static closing(network: Network, spec: Settling = SETTLING): Cycle {
    const { leave, stagger } = spec.rings
    return new Cycle(network, network.length - leave - stagger, 0, spec)
  }

  /**
   * Whether the cycle's close has begun, carrying the rings off.
   */
  get closes(): boolean {
    return this.time >= this.#closed
  }

  /**
   * The place the latest ring to land has landed on, if any has.
   */
  get latest(): Place | undefined {
    return this.landed.toSorted((one, other) => one.landing - other.landing).at(-1)?.place
  }

  /**
   * How far the cycle's close has carried off the last ring it carries, from
   * none to all.
   */
  get leave(): number {
    return this.leaving(this.network.length)
  }

  /**
   * The pass the cycle flies after the one flying now.
   */
  get next(): Flight {
    const { flights } = this.network
    return flights[(flights.indexOf(this.flying) + 1) % flights.length]!
  }

  /**
   * Whether this is the opening lap.
   */
  get opening(): boolean {
    return this.lap === 0
  }

  /**
   * Whether no pass flies within the clock's quiet span of now, reading the
   * cycle as a loop, so the clock hurries through the stretch.
   */
  get quiet(): boolean {
    const { length } = this.network
    return this.network.flights.every(flight => {
      const apart = Math.abs(this.time - flight.day) % length
      return Math.min(apart, length - apart) >= this.#spec.clock.quiet
    })
  }

  /**
   * How many rings stand settled, the share the close has not carried off.
   */
  get settled(): number {
    return Math.round(this.landed.length * (1 - this.leave))
  }

  /**
   * The cycle `seconds` on, at the clock's speed, and faster through a stretch
   * where no pass flies near, starting a lap over once it runs past its end.
   */
  advanced(seconds: number): Cycle {
    const { hurry, speed } = this.#spec.clock
    const time             = this.time + seconds * speed * (this.quiet ? hurry : 1)
    return time < this.network.length
      ? new Cycle(this.network, time, this.lap, this.#spec)
      : new Cycle(this.network, time % this.network.length, this.lap + 1, this.#spec)
  }

  /**
   * How many of a place's rings have landed.
   */
  count(place: Place): number {
    return this.landed.filter(ring => ring.place === place).length
  }

  /**
   * The places a pass's rings have landed on.
   */
  reachedBy(flight: Flight): Place[] {
    return this.landed.filter(ring => ring.number === flight.number).map(ring => ring.place)
  }

  /**
   * How many days ago `flight` flew, below zero before it flies, reading the
   * cycle as a loop over the stretch from its lines' lead before it to `after`
   * days past it.
   */
  flown(flight: Flight, after: number): number {
    return this.#since(flight.day, after)
  }

  /**
   * How far the cycle's close has carried off a mark laid `landing` days into
   * the cycle, from none to all, the mark starting to leave as far into the
   * close's stagger as its landing stands into the cycle.
   */
  leaving(landing: number): number {
    const { leave, stagger } = this.#spec.rings
    return smoothstep((this.time - this.#closed - stagger * landing / this.network.length) / leave)
  }

  /**
   * The day the cycle's close begins.
   */
  get #closed(): number {
    const { leave, stagger } = this.#spec.rings
    return this.network.length - leave - stagger
  }

  /**
   * How many days ago `day` came round, reading the cycle as a loop over the
   * stretch from the fan's lead before it to `after` days past it. A day early
   * in the next lap comes round in this lap's close, and from lap 2 on, a day
   * late in the lap before stays that recent into this one, while the opening
   * lap reads every day as long past, since the page drew it settled.
   */
  #since(day: number, after: number): number {
    const { length } = this.network
    const since      = this.time - day
    if (since > length - this.#spec.fan.lead) return since - length
    if (this.lap > 1 && since + length < after) return since + length
    return this.opening ? Infinity : since
  }
}

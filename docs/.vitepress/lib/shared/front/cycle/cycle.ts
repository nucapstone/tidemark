import { smoothstep } from '@tidemark/kit/drawing'

import type { Place }              from '../../schedule/schedule.ts'
import type { Flight }             from './flight.ts'
import type { Network }            from './network.ts'
import { SETTLING, type Settling } from './schemas.ts'

/**
 * One pass's ring on one place, meaning how many days ago it landed, below zero
 * before it lands, when it lands, in days into the cycle, the pass, and which
 * of the place's rings it is, counting the first pass the cycle flies over the
 * place as its innermost, 0.
 */
export interface Ring {
  age     : number
  landing : number
  number  : number
  order   : number
  place   : Place
}

/**
 * A ring whose line is running, how many days from its landing the line stands,
 * below zero before it lands, and how far the cycle's close has carried it off.
 */
export interface Running {
  age   : number
  leave : number
  ring  : Ring
}

/**
 * Each ring of a network's cycle as a spec lays it, worked out once for each,
 * since where and when a ring lands never changes from frame to frame.
 */
const LAID = new WeakMap<Settling, WeakMap<Network, readonly Omit<Ring, 'age'>[]>>()

/**
 * Each ring `spec` lands on `network`, in the order the cycle flies the passes
 * and each pass reaches its places, without its age.
 */
function laid(network: Network, spec: Settling): readonly Omit<Ring, 'age'>[] {
  const bySpec = LAID.get(spec) ?? new WeakMap<Network, readonly Omit<Ring, 'age'>[]>()
  LAID.set(spec, bySpec)
  const known = bySpec.get(network)
  if (known) return known
  const orders = new Map<string, number>()
  const rings  = network.flights.flatMap(flight => flight.covers.map(station => {
    const order = orders.get(station) ?? 0
    orders.set(station, order + 1)
    return {
      landing : spec.ruler.playhead.light.landing(network, flight, station, spec),
      number  : flight.number,
      order   : order,
      place   : network.place(station)
    }
  }))
  bySpec.set(network, rings)
  return rings
}

/**
 * The day the cycle's close begins.
 */
const closeOf = ({ length }: Network, { rings: { leave, stagger } }: Settling): number =>
  length - leave - stagger

/**
 * The network's cycle at one moment, `time` days into the lap `lap` counts
 * from 0. On the opening lap, lap 0, the one a reader meets after the page has
 * drawn every ring settled, every ring has long since landed, and the lap runs
 * only through the cycle's close. From lap 2 on, a pass's light that began to
 * ease out late in the lap before eases on into this one, since that lap drew
 * it.
 */
export class Cycle {
  /**
   * The pass flying now, meaning the last whose front has set off this lap, or
   * the cycle's last before the first's has, which the card names through the
   * close as the first pass's front sets off for the lap after.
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
    this.lap     = lap
    this.network = network
    this.time    = time
    this.#spec   = spec
    this.rings   = laid(network, spec).map(({ landing, number, order, place }) => ({
      age: this.opening ? Infinity : time - landing,
      landing,
      number,
      order,
      place
    }))
    this.landed  = this.rings.filter(ring => ring.age >= 0)
    this.flying  = network.flights.findLast(flight => flight.day - spec.front.lead <= time) ?? network.flights.at(-1)!
  }

  /**
   * The cycle as its close begins on the opening lap, where the clock starts
   * from a page that drew every ring settled.
   */
  static closing(network: Network, spec: Settling = SETTLING): Cycle {
    return new Cycle(network, closeOf(network, spec), 0, spec)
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
    const last = Math.max(...this.landed.map(ring => ring.landing))
    return this.landed.findLast(ring => ring.landing === last)?.place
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
    return this.network.after(this.flying)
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
   * Every ring whose line runs at this moment, reading the cycle as a loop, so a
   * ring early in the next lap sets its line off through this lap's close. The
   * opening lap's own rings stand settled and run none.
   */
  get running(): Running[] {
    const { draw, lead } = this.#spec.trace
    return this.rings.flatMap(ring => {
      const ahead = this.time - ring.landing - this.network.length
      if (ahead > -lead) return [{ age: ahead, leave: 0, ring }]
      return ring.age > -lead && ring.age < draw ? [{ age: ring.age, leave: this.leaving(ring.landing), ring }] : []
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
   * Every ring a pass lands, in the order it reaches its places, landed or
   * still to land.
   */
  ringsOf(flight: Flight): Ring[] {
    return this.rings.filter(ring => ring.number === flight.number)
  }

  /**
   * How many days ago `flight` flew, below zero before it flies, reading the
   * cycle as a loop over the stretch from its front's lead before it to `after`
   * days past it. A pass early in the next lap flies in this lap's close, and
   * from lap 2 on, a pass late in the lap before stays that recent into this
   * one, while the opening lap reads every pass as long past, since the page
   * drew it settled. A pass early in the next lap reads as one still to fly
   * where it would read as past `after`.
   */
  flown(flight: Flight, after: number): number {
    const { length } = this.network
    const since      = this.time - flight.day
    const ahead      = since - length
    if (since > length - this.#spec.front.lead) return ahead
    if (this.lap > 1 && since + length < after) return since + length
    const flown = this.opening ? Infinity : since
    return flown > after && ahead > -after ? ahead : flown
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
    return closeOf(this.network, this.#spec)
  }
}

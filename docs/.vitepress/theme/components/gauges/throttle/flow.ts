import { range } from '@tidemark/kit/drawing'

import { Pace, TOY, whole } from './pace.ts'

/** One request: which seat it rests in, the lane it runs, how far it has left its seat and how far across it is, and whether it is flying back. */
export interface Packet {
  back  : boolean
  lane  : number
  leave : number
  live  : boolean
  seat  : number
  share : number
}

/** Seconds a request takes to reach the door from its seat. */
const LEAVE = 0.35
/** The share of a crossing a refused request flies back in a second. */
const BACK = 0.9
/** The longest a wait is left to run at its own speed, so a wait of a minute still ends while a reader watches. */
const UNHURRIED = 1
/** The seats' order of leaving, spread so a run of requests never marches in a column. */
const GOLDEN = 0.618

/**
 * The live toy fetch: a pool of requests, one for each seat, sent through
 * `Pace`, the host refusing a request that lands while `refuses` holds.
 *
 * Args:
 *   refuses  : Whether the host refuses a request landing now.
 *   crossing : The seconds a request takes to cross.
 */
export class Flow {
  clock      = 0
  closedFrom = 0
  peak       = 0
  readonly pace = new Pace()
  readonly pool: Packet[] = Array.from({ length: TOY.opening }, (_, seat) => ({ back: false, lane: seat, leave: 1, live: true, seat, share: seat * GOLDEN % 1 * 0.92 }))

  readonly #crossing : number
  readonly #refuses  : () => boolean
  #sent = 0

  constructor(refuses: () => boolean, crossing = 3.2) {
    this.#refuses  = refuses
    this.#crossing = crossing
    this.pace.held = TOY.opening
  }

  /** Whether the host stands closed. */
  get closed(): boolean {
    return this.clock < this.pace.closed
  }

  /** The seconds left of the wait, on the fetch's own clock. */
  get left(): number {
    return Math.max(this.pace.closed - this.clock, 0)
  }

  /** Moves everything on by `delta` seconds, a long wait running faster than the clock. */
  tick(delta: number): void {
    const left = this.left
    this.clock += delta * (left > UNHURRIED ? left / UNHURRIED : 1)
    if (!this.closed && !this.pace.strikes) this.peak = 0
    for (const one of this.pool) {
      if (!one.live) continue
      if (one.back) {
        one.share -= delta * BACK
        if (one.share <= 0) {
          one.back = false
          one.live = false
        }
      } else if (one.leave < 1) {
        one.leave = Math.min(one.leave + delta / LEAVE, 1)
      } else {
        one.share += delta / this.#crossing
        if (one.share >= 1) this.#land(one)
      }
    }
    this.#send()
  }

  #land(one: Packet): void {
    one.share = 1
    if (this.#refuses()) {
      if (!this.closed) this.closedFrom = this.clock
      this.pace.refuse(this.clock)
      this.peak = this.pace.strikes
      one.back  = true
      return
    }
    one.live = false
    this.pace.answer()
  }

  /** The lanes standing open, the middle ones, as the first of them and how many. */
  get open(): { count: number, first: number } {
    const count = Math.min(whole(this.pace.taking), TOY.opening)
    return { count, first: Math.floor((TOY.opening - count) / 2) }
  }

  #send(): void {
    if (this.closed) return
    const { count, first } = this.open
    while (!this.pace.full && this.pace.held < TOY.opening) {
      const one = this.pool.find(packet => !packet.live)
      if (!one) return
      const lane = range(first, first + count - 1, 1).find(at => !this.pool.some(packet => packet.live && !packet.back && packet.lane === at))
      if (lane === undefined) return
      this.#sent  += 1
      one.back     = false
      one.lane     = lane
      one.leave    = -(this.#sent * GOLDEN % 1) * 0.6
      one.live     = true
      one.share    = 0
      this.pace.held += 1
    }
  }
}

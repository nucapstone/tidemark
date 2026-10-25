import { LANES, type Lanes } from './schemas.ts'
import { clamp }             from '../../drawing/svg.ts'

/**
 * The dot's move from one place along the course to another, easing into the
 * lanes' pace and out of it again to land, or peaking short of that pace over
 * a move too short to reach it.
 */
export class Ramp {
  /**
   * How long the move takes, in seconds.
   */
  readonly time     : number
  readonly #cruise  : number
  readonly #from    : number
  readonly #run     : Lanes['run']
  readonly #speedUp : number
  readonly #to      : number

  constructor(from: number, to: number, run: Lanes['run'] = LANES.run) {
    const distance = Math.abs(to - from)
    const reach    = run.pace * run.ramp / 2
    const half     = Math.sqrt(distance * run.ramp / run.pace)
    this.#cruise   = Math.max(0, (distance - 2 * reach) / run.pace)
    this.#from     = from
    this.#run      = run
    this.#speedUp  = distance > 2 * reach ? run.pace / run.ramp : half > 0 ? distance / half ** 2 : 0
    this.#to       = to
    this.time      = distance > 2 * reach ? this.#cruise + 2 * run.ramp : 2 * half
  }

  /**
   * Where the dot stands `seconds` into the move.
   */
  at(seconds: number): number {
    const distance = Math.abs(this.#to - this.#from)
    const t        = clamp(seconds, 0, this.time)
    const easing   = (this.time - this.#cruise) / 2
    const covered  = t < easing
      ? this.#speedUp * t * t / 2
      : t < easing + this.#cruise
        ? this.#speedUp * easing * easing / 2 + this.#run.pace * (t - easing)
        : distance - this.#speedUp * (this.time - t) ** 2 / 2
    return this.#from + Math.sign(this.#to - this.#from) * Math.min(covered, distance)
  }
}

import * as orbitSchemas from './orbit-schemas.ts'

/**
 * What one frame of the flight shows, meaning where the craft stands, whether
 * it has just passed forward through the gap a lap ends in, and the station the
 * swaths have just reached, if any.
 */
export interface Frame {
  angle   : number
  lapped  : boolean
  reached : number | null
}

/**
 * The bearing of the `index`th of `count` stations, in degrees clockwise from
 * three o'clock, spread evenly round the orbit from twelve o'clock.
 */
export const bearing = (index: number, count: number): number => -90 + index * 360 / count

/**
 * The station the swaths reach with the craft at `angle`, where one of `count`
 * stands inside the sector under the craft.
 */
export const readAt = (
  angle      : number,
  count      : number,
  { sector } : orbitSchemas.Orbit = orbitSchemas.ORBIT
): number | null =>
  Array.from({ length: count }, (_, at) => at)
    .find(at => Math.abs(turned(bearing(at, count) - angle)) < sector / 2) ?? null

/**
 * The bearing the craft rests at and every lap ends on, halfway between the
 * last of `count` stations and the first, where no station stands.
 */
export const resting = (count: number): number => bearing(-0.5, count)

/**
 * `degrees` brought into the turn that runs from -180 up to 180.
 */
export const turned = (degrees: number): number => ((degrees % 360) + 540) % 360 - 180

/**
 * The craft's flight round an orbit of `count` stations, which the clock
 * advances and a reader steers. The craft rests in the gap between the last
 * station and the first, and ends a lap each time it passes forward through
 * that gap.
 */
export class Circuit {
  readonly count  : number
  readonly flight : orbitSchemas.Flight
  readonly rest   : number
  readonly spec   : orbitSchemas.Orbit

  angle  : number
  hold   = 0
  target : number

  constructor(
    count  : number,
    spec   : orbitSchemas.Orbit  = orbitSchemas.ORBIT,
    flight : orbitSchemas.Flight = orbitSchemas.FLIGHT
  ) {
    this.count  = count
    this.flight = flight
    this.spec   = spec
    this.rest   = resting(count)
    this.angle  = this.rest
    this.target = this.rest
  }

  /**
   * Moves the craft `seconds` on, round the orbit where nobody has steered it
   * lately and toward where it was steered otherwise, and nowhere new while it
   * is `held`, as it is while the page shows a reader's focus.
   */
  advance(seconds: number, held = false): Frame {
    const from = this.angle
    if (this.hold > 0) this.hold -= seconds
    else if (!held) this.target += seconds * 360 / this.flight.lap
    this.angle += (this.target - this.angle) * Math.min(1, seconds * this.flight.ease)
    return this.#moved(from)
  }

  /**
   * Steers the craft round to the station at `index`, the short way, and holds
   * it there a while.
   */
  aim(index: number): void {
    this.target = this.angle + turned(bearing(index, this.count) - this.angle)
    this.hold   = this.flight.hold
  }

  /**
   * Sets the craft at once where it was headed, as it stands wherever the clock
   * is not running.
   */
  arrive(): Frame {
    const from = this.angle
    this.angle = this.target
    return this.#moved(from)
  }

  /**
   * What the craft shows once it has moved on from `from`, having ended a lap
   * where it passed forward through the gap on the way, which holds it in the
   * gap a while, and reached any station the swaths were not on before.
   */
  #moved(from: number): Frame {
    const lapped = Math.floor((this.angle - this.rest) / 360) > Math.floor((from - this.rest) / 360)
    const now    = readAt(this.angle, this.count, this.spec)
    if (lapped) this.hold = Math.max(this.hold, this.flight.dwell)
    return { angle: this.angle, lapped, reached: now === readAt(from, this.count, this.spec) ? null : now }
  }
}

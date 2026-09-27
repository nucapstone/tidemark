import * as orbit        from './orbit.ts'
import * as orbitSchemas from './orbit-schemas.ts'

/**
 * What the pass last read, meaning a section by its place in the registry, or
 * this address, which a lap ends on without ever reading.
 */
export type Reached = number | 'here'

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
 * The craft's flight round an orbit of `count` stations, which the clock
 * advances and a reader steers. The craft rests in the gap between the last
 * station and the first, and ends a lap each time it passes forward through
 * that gap. While `held`, as it is while the page shows a reader's focus, the
 * craft goes no further than where it was headed.
 */
export class Circuit {
  readonly count  : number
  readonly flight : orbitSchemas.Flight
  readonly rest   : number
  readonly spec   : orbitSchemas.Orbit

  angle   : number
  held    = false
  hold    = 0
  lap     = 0
  reading : number | null = null
  target  : number

  constructor(
    count  : number,
    spec   : orbitSchemas.Orbit  = orbitSchemas.ORBIT,
    flight : orbitSchemas.Flight = orbitSchemas.FLIGHT
  ) {
    this.count  = count
    this.flight = flight
    this.spec   = spec
    this.rest   = orbit.resting(count)
    this.angle  = this.rest
    this.target = this.rest
  }

  /**
   * Moves the craft one frame on, round the orbit where nobody has steered it
   * lately and toward where it was steered otherwise, and nowhere new while it
   * is held.
   */
  advance(seconds: number): Frame {
    const { chase, lap, settle } = this.flight
    if (this.hold > 0) this.hold -= seconds
    else if (!this.held) this.target += seconds * 360 / lap
    const holding = this.held || this.hold > 0
    this.angle += (this.target - this.angle) * Math.min(1, seconds * (holding ? settle : chase))
    return this.observe()
  }

  /**
   * Steers the craft round to the station at `index`, the short way, and holds
   * it there a while.
   */
  aim(index: number): void {
    this.target = this.angle + orbit.turned(orbit.bearing(index, this.count) - this.angle)
    this.hold   = this.flight.hold
  }

  /**
   * Sets the craft at once where it was headed, as it stands wherever the clock
   * is not running.
   */
  arrive(): Frame {
    this.angle = this.target
    return this.observe()
  }

  /**
   * Reads the orbit where the craft stands, ending a lap where it has passed
   * forward through the gap since the frame before, and holding it in the gap a
   * while when it has.
   */
  observe(): Frame {
    const lap     = Math.floor((this.angle - this.rest) / 360)
    const lapped  = lap > this.lap
    const now     = orbit.readAt(this.angle, this.count, this.spec)
    const reached = now === this.reading ? null : now
    if (lapped) this.hold = Math.max(this.hold, this.flight.dwell)
    this.lap     = lap
    this.reading = now
    return { angle: this.angle, lapped, reached }
  }
}

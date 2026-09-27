import * as orbit            from '../lib/shared/orbit.ts'
import { ORBIT, type Orbit } from '../lib/shared/orbit-schemas.ts'
import * as svg              from '../lib/shared/svg.ts'

/**
 * What the pass last read, meaning a section by its place in the registry, or
 * this address, which a lap ends on without ever reading.
 */
export type Reached = number | 'here'

/**
 * Where the craft stands on its orbit and where it is headed, which the clock
 * advances and a reader steers, beside the parts of the orbit it moves. The
 * craft rests where every lap ends, in the gap between the last station and the
 * first, and `lap` counts the times it has come back round to that gap. While
 * `held`, as it is while a reader's focus is on the page, the craft goes no
 * further than where it was headed.
 */
export class Circuit {
  readonly craft    : Element
  readonly places   : svg.Point[]
  readonly read     : (reached: Reached) => void
  readonly rest     : number
  readonly rings    : Element
  readonly spec     : Orbit
  readonly stations : SVGElement[]
  readonly under    : Element
  readonly wakes    : Element[]

  angle   : number
  held    = false
  hold    = 0
  lap     = 0
  moving  = false
  reading : number | null = null
  target  : number

  constructor(face: Element, read: (reached: Reached) => void, spec: Orbit = ORBIT) {
    this.read     = read
    this.spec     = spec
    this.craft    = face.querySelector('.tm-orbit-craft')!
    this.rings    = face.querySelector('.tm-orbit-rings')!
    this.under    = face.querySelector('.tm-orbit-under')!
    this.stations = [...face.querySelectorAll<SVGElement>('[data-station]')]
    this.wakes    = [...face.querySelectorAll('.tm-orbit-wake')]
    this.places   = orbit.stations(this.count, spec)
    this.rest     = orbit.resting(this.count)
    this.angle    = this.rest
    this.target   = this.rest
    this.rings.addEventListener('animationend', event => { (event.target as Element).remove() })
  }

  get count(): number {
    return this.stations.length
  }

  /**
   * How far round the craft has flown from the gap it rests in.
   */
  get flown(): number {
    return this.angle - this.rest
  }

  /**
   * Steers the craft round to the station at `index`, the short way.
   */
  aim(index: number): void {
    this.steer(orbit.bearing(index, this.count))
  }

  /**
   * Moves the craft one frame on, round the orbit where nobody has steered it
   * lately and toward where it was steered otherwise, and nowhere new while it
   * is held.
   */
  advance(seconds: number): void {
    const { chase, lap, settle } = this.spec
    if (this.hold > 0) this.hold -= seconds
    else if (!this.held) this.target += seconds * 360 / lap
    const holding = this.held || this.hold > 0
    this.angle += (this.target - this.angle) * Math.min(1, seconds * (holding ? settle : chase))
  }

  /**
   * Steers the craft to the station `step` places round from `station`, and
   * returns the station it steered to.
   */
  choose(station: Element, step = 0): SVGElement {
    const index = (this.stations.findIndex(one => one === station) + step + this.count) % this.count
    this.aim(index)
    return this.stations[index]!
  }

  /**
   * Writes where the craft stands onto the orbit, ends the lap once the craft
   * is back round at the gap it began from, lays the wake from that gap to the
   * craft, and reads whichever station the swaths have just reached.
   */
  paint(): void {
    const turn = orbit.rotation(this.angle, this.spec)
    this.under.setAttribute('transform', turn)
    this.craft.setAttribute('transform', turn)
    if (this.flown >= 360 * (this.lap + 1)) this.#lapped()
    const laid = svg.clamp(this.flown - 360 * this.lap, 0, 360)
    this.wakes.forEach(wake => wake.setAttribute('stroke-dasharray', `${svg.fixed(laid, 2)} 360`))
    const now = orbit.readAt(this.angle, this.count, this.spec)
    if (now !== null && now !== this.reading) {
      this.stations[now]!.classList.add('tm-read')
      this.#pulse(this.places[now]!, this.spec.halo, 'tm-orbit-pulse')
      this.read(now)
    }
    this.reading = now
  }

  /**
   * Steers the craft round to `degrees`, the short way, and holds it there a
   * while. Where the clock is not running, the craft is set there at once.
   */
  steer(degrees: number): void {
    this.target = this.angle + orbit.turned(degrees - this.angle)
    this.hold   = this.spec.hold
    if (this.moving) return
    this.angle = this.target
    this.paint()
  }

  /**
   * Ends a lap, clearing every reading, holding the craft in the gap a while,
   * and drawing the one miss in on the mark standing for this address, from as
   * near as the inner band's edge comes to it.
   */
  #lapped(): void {
    this.hold = Math.max(this.hold, this.spec.dwell)
    this.lap  = Math.floor(this.flown / 360)
    this.stations.forEach(station => station.classList.remove('tm-read'))
    const edge = orbit.bands(this.spec)[0] - this.spec.swath / 2
    this.#pulse(orbit.address(this.spec), edge - this.spec.here, 'tm-orbit-miss')
    this.read('here')
  }

  /**
   * Rings `at` once, spreading from a station a pass reads or drawing in on the
   * 404 it misses, where the sheet runs the ring, which leaves the page once it
   * has run.
   */
  #pulse(at: svg.Point, radius: number, kind: string): void {
    this.rings.insertAdjacentHTML('beforeend', svg.circle(at, radius, { class: kind }))
  }
}

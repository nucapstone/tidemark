import { useRafFn }                                       from '@vueuse/core'
import { type VNode, defineComponent, h, onMounted, ref } from 'vue'

import * as orbit            from '../../lib/shared/orbit.ts'
import { ORBIT, type Orbit } from '../../lib/shared/orbit-schemas.ts'
import { SECTIONS }          from '../../lib/shared/registries.ts'
import * as svg              from '../../lib/shared/svg.ts'
import { useDriven }         from '../motion.ts'

/**
 * What the pass last read, meaning a section by its place in the registry, or
 * this address, which a lap ends on without ever reading.
 */
export type Reached = number | 'here'

const LABEL = 'The orbit, with a numbered station for each section of the site. Choose one, and the '
            + 'pass reads it.'
/**
 * How many stations round each key steps from the station a reader pressed it
 * on, where Enter and Space choose that station itself.
 */
const STEPS: Readonly<Record<string, number>> = { ' ': 0, ArrowLeft: -1, ArrowRight: 1, Enter: 0 }

/**
 * Where the craft stands on its orbit and where it is headed, which the clock
 * advances and a reader steers, beside the parts of the orbit it moves. The
 * craft rests where every lap ends, in the gap between the last station and the
 * first, and `lap` counts the times it has come back round to that gap.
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
   * lately and toward where it was steered otherwise.
   */
  advance(seconds: number): void {
    const { chase, lap, settle } = this.spec
    if (this.hold > 0) this.hold -= seconds
    else this.target += seconds * 360 / lap
    this.angle += (this.target - this.angle) * Math.min(1, seconds * (this.hold > 0 ? settle : chase))
  }

  /**
   * Steers the craft to the station `step` places round from `station`, and
   * returns the station it steered to.
   */
  choose(station: SVGElement, step = 0): SVGElement {
    const index = (this.stations.indexOf(station) + step + this.count) % this.count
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
   * and drawing the one miss in on the 404, which no swath on this orbit
   * crosses.
   */
  #lapped(): void {
    this.hold = Math.max(this.hold, this.spec.dwell)
    this.lap  = Math.floor(this.flown / 360)
    this.stations.forEach(station => station.classList.remove('tm-read'))
    this.#pulse(orbit.middle(this.spec), orbit.bands(this.spec)[0] - this.spec.swath / 2, 'tm-orbit-miss')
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

/**
 * Lets a reader choose a station with a click or the keyboard, whose arrow keys
 * step round the stations and move the focus with them.
 */
function choosing(face: HTMLElement, circuit: Circuit): void {
  face.addEventListener('click', event => {
    const station = stationOf(event)
    if (station) circuit.choose(station)
  })
  face.addEventListener('keydown', event => {
    const station = stationOf(event)
    const step    = STEPS[event.key]
    if (!station || step === undefined) return
    event.preventDefault()
    circuit.choose(station, step).focus()
  })
}

/**
 * Lets a reader steer the craft by dragging it round the orbit, from a press
 * anywhere on the plate but a station until they let go.
 */
function dragging(face: HTMLElement, circuit: Circuit): void {
  const { spec } = circuit
  const angleOf  = (event: PointerEvent): number => {
    const box = face.getBoundingClientRect()
    return orbit.bearingOf([
      (event.clientX - box.left) / box.width * spec.size,
      (event.clientY - box.top) / box.height * spec.size
    ], spec)
  }
  let held = false
  face.addEventListener('pointerdown', event => {
    if (stationOf(event)) return
    held = true
    face.setPointerCapture(event.pointerId)
    circuit.steer(angleOf(event))
  })
  face.addEventListener('pointermove', event => {
    if (held) circuit.steer(angleOf(event))
  })
  face.addEventListener('pointerup', () => { held = false })
  face.addEventListener('pointercancel', () => { held = false })
}

/**
 * Drives the circuit from the browser's clock.
 */
function driving(circuit: Circuit): { start: () => void, stop: () => void } {
  const frame = useRafFn(({ delta }) => {
    circuit.advance(Math.min(circuit.spec.stall, delta / 1000))
    circuit.paint()
  }, { immediate: false })
  return {
    start : () => { circuit.moving = true; frame.resume() },
    stop  : () => { circuit.moving = false; frame.pause() }
  }
}

/**
 * The station an event reached, where it reached one.
 */
const stationOf = (event: Event): SVGElement | null =>
  (event.target as Element).closest<SVGElement>('[data-station]')

/**
 * Sets the 404 so its measured ink, rather than its type, stands on the middle
 * every circle shares, once the face it is set in has loaded.
 */
export function placeNumeral(face: Element, spec: Orbit = ORBIT): void {
  const numeral = face.querySelector('.tm-orbit-numeral')!
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return
  const { fontFamily, fontSize, fontWeight } = getComputedStyle(numeral)
  context.font        = `${fontWeight} ${fontSize} ${fontFamily}`
  context.fontKerning = 'normal'
  const [x, y]        = orbit.centered(context.measureText(numeral.textContent), orbit.middle(spec))
  numeral.setAttribute('x', svg.fixed(x, 2))
  numeral.setAttribute('y', svg.fixed(y, 2))
  numeral.setAttribute('text-anchor', 'start')
  numeral.removeAttribute('dy')
}

/**
 * The orbit a reader meets at an address the site carries no page for, whose
 * craft circles the 404 and reads each section's station as it passes, never
 * reaching the 404 in the middle, and which a reader steers to any station.
 */
export const OrbitPlate = defineComponent({
  name  : 'OrbitPlate',
  emits : { read: (reached: Reached) => reached === 'here' || Number.isInteger(reached) },

  setup(_, { emit }) {
    const face   = ref<HTMLElement>()
    const markup = orbit.orbitPlate(SECTIONS.map(section => section.label), LABEL)
    let circuit: Circuit | undefined
    onMounted(() => {
      const plate = face.value!
      circuit     = new Circuit(plate, reached => emit('read', reached))
      choosing(plate, circuit)
      dragging(plate, circuit)
      circuit.paint()
      void document.fonts?.ready.then(() => placeNumeral(plate))
    })
    useDriven(() => circuit && driving(circuit), face)
    return (): VNode => h('div', { class: 'tm-orbit-face', innerHTML: markup, ref: face })
  }
})

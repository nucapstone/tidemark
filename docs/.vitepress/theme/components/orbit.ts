import { type VNode, defineComponent, h, onMounted, ref, watchEffect } from 'vue'

import { Circuit, type Frame, type Reached } from '../../lib/shared/circuit.ts'
import { ticking }                           from '../../lib/shared/frames.ts'
import * as orbit                            from '../../lib/shared/orbit.ts'
import { ORBIT, type Orbit }                 from '../../lib/shared/orbit-schemas.ts'
import { SECTIONS }                          from '../../lib/shared/registries.ts'
import * as svg                              from '../../lib/shared/svg.ts'
import { useDriven }                         from '../motion.ts'
import { reaching }                          from '../reaching.ts'

const LABEL = 'The orbit, with a numbered station for each section of the site. Choose one, and the '
            + 'pass reads it.'
/**
 * How many stations round each key steps from the station a reader pressed it
 * on, where Enter and Space choose that station itself.
 */
const STEPS: Readonly<Record<string, number>> = { ' ': 0, ArrowLeft: -1, ArrowRight: 1, Enter: 0 }

/**
 * Lets a reader choose a station with a click or the keyboard, whose arrow keys
 * step round the stations and move the focus with them, and hands the place of
 * each station chosen to `chose`.
 */
function choosing(face: HTMLElement, chose: (index: number) => void): void {
  const stations = [...face.querySelectorAll<SVGElement>('[data-station]')]
  const choose   = (station: HTMLElement, step = 0): SVGElement => {
    const index = (Number(station.dataset.station) + step + stations.length) % stations.length
    chose(index)
    return stations[index]!
  }
  face.addEventListener('click', event => {
    const station = reaching(event.target, 'station')
    if (station) choose(station)
  })
  face.addEventListener('keydown', event => {
    const station = reaching(event.target, 'station')
    const step    = STEPS[event.key]
    if (!station || step === undefined) return
    event.preventDefault()
    choose(station, step).focus()
  })
}

/**
 * Writes each frame of the flight onto the orbit, turning the swaths and the
 * craft to where the craft stands, pinning and ringing each station the swaths
 * reach, and at each lap's end clearing the pins and drawing the miss in on the
 * mark standing for this address, from as near as the inner band's edge comes
 * to it, then telling `read` what the pass reached. A ring leaves the page once
 * it has run.
 */
function painting(
  face : Element,
  read : (reached: Reached) => void,
  spec : Orbit = ORBIT
): (frame: Frame) => void {
  const craft    = face.querySelector('.tm-orbit-craft')!
  const under    = face.querySelector('.tm-orbit-under')!
  const rings    = face.querySelector('.tm-orbit-rings')!
  const stations = [...face.querySelectorAll('[data-station]')]
  const places   = orbit.stations(stations.length, spec)
  const ring     = (at: svg.Point, radius: number, kind: string): void => {
    rings.insertAdjacentHTML('beforeend', svg.circle(at, radius, { class: kind }))
  }
  rings.addEventListener('animationend', event => { (event.target as Element).remove() })
  return ({ angle, lapped, reached }) => {
    const turn = orbit.rotation(angle, spec)
    under.setAttribute('transform', turn)
    craft.setAttribute('transform', turn)
    if (lapped) {
      stations.forEach(station => station.classList.remove('tm-read'))
      ring(orbit.address(spec), orbit.bands(spec)[0] - spec.swath / 2 - spec.here, 'tm-orbit-miss')
      read('here')
    }
    if (reached === null) return
    stations[reached]!.classList.add('tm-read')
    ring(places[reached]!, spec.halo, 'tm-orbit-pulse')
    read(reached)
  }
}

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
 * While `held`, the craft goes no further than where it was headed, and where
 * the clock is not running a station a reader chooses is read at once.
 */
export const OrbitPlate = defineComponent({
  emits : { read: (reached: Reached) => reached === 'here' || Number.isInteger(reached) },
  name  : 'OrbitPlate',
  props : { held: Boolean },

  setup(props, { emit }) {
    const face   = ref<HTMLElement>()
    const markup = orbit.orbitPlate(SECTIONS.map(section => section.label), LABEL)
    let drive: { start: () => void, stop: () => void } | undefined
    onMounted(() => {
      const plate   = face.value!
      const circuit = new Circuit(SECTIONS.length)
      const paint   = painting(plate, reached => emit('read', reached))
      const clock   = ticking(seconds => paint(circuit.advance(seconds)))
      let moving    = false
      choosing(plate, index => {
        circuit.aim(index)
        if (!moving) paint(circuit.arrive())
      })
      paint(circuit.observe())
      watchEffect(() => { circuit.held = props.held })
      void document.fonts?.ready.then(() => placeNumeral(plate))
      drive = {
        start : () => { moving = true; clock.start() },
        stop  : () => { moving = false; clock.stop() }
      }
    })
    useDriven(() => drive, face)
    return (): VNode => h('div', { class: 'tm-orbit-face', innerHTML: markup, ref: face })
  }
})

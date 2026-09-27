import { useRafFn }                                                    from '@vueuse/core'
import { type VNode, defineComponent, h, onMounted, ref, watchEffect } from 'vue'

import * as orbit                from '../../lib/shared/orbit.ts'
import { ORBIT, type Orbit }     from '../../lib/shared/orbit-schemas.ts'
import { SECTIONS }              from '../../lib/shared/registries.ts'
import * as svg                  from '../../lib/shared/svg.ts'
import { Circuit, type Reached } from '../circuit.ts'
import { useDriven }             from '../motion.ts'
import { reaching }              from '../reaching.ts'

const LABEL = 'The orbit, with a numbered station for each section of the site. Choose one, and the '
            + 'pass reads it.'
/**
 * How many stations round each key steps from the station a reader pressed it
 * on, where Enter and Space choose that station itself.
 */
const STEPS: Readonly<Record<string, number>> = { ' ': 0, ArrowLeft: -1, ArrowRight: 1, Enter: 0 }

/**
 * Lets a reader choose a station with a click or the keyboard, whose arrow keys
 * step round the stations and move the focus with them.
 */
function choosing(face: HTMLElement, circuit: Circuit): void {
  face.addEventListener('click', event => {
    const station = reaching(event.target, 'station')
    if (station) circuit.choose(station)
  })
  face.addEventListener('keydown', event => {
    const station = reaching(event.target, 'station')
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
    if (reaching(event.target, 'station')) return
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
 * While `held`, the craft goes no further than where it was headed.
 */
export const OrbitPlate = defineComponent({
  emits : { read: (reached: Reached) => reached === 'here' || Number.isInteger(reached) },
  name  : 'OrbitPlate',
  props : { held: Boolean },

  setup(props, { emit }) {
    const face   = ref<HTMLElement>()
    const markup = orbit.orbitPlate(SECTIONS.map(section => section.label), LABEL)
    let circuit: Circuit | undefined
    onMounted(() => {
      const plate  = face.value!
      const flying = new Circuit(plate, reached => emit('read', reached))
      choosing(plate, flying)
      dragging(plate, flying)
      flying.paint()
      watchEffect(() => { flying.held = props.held })
      void document.fonts?.ready.then(() => placeNumeral(plate))
      circuit = flying
    })
    useDriven(() => circuit && driving(circuit), face)
    return (): VNode => h('div', { class: 'tm-orbit-face', innerHTML: markup, ref: face })
  }
})

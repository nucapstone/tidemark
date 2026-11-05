import { reaching }                                    from '@tidemark/kit/chrome'
import { useDriven }                                   from '@tidemark/kit/motion'
import { tv }                                          from 'tailwind-variants/lite'
import { type VNode, defineComponent, onMounted, ref } from 'vue'

import { Circuit, type Frame } from '../../../lib/shared/orbit/circuit.ts'
import { ticking }             from '../../../lib/shared/drawing/frames.ts'
import * as orbit              from '../../../lib/shared/orbit/orbit.ts'
import { SECTIONS }            from '../../../lib/shared/site/registries.ts'

/**
 * What the pass last read, meaning a section by its place in the registry, or
 * this address, which a lap ends on without ever reading.
 */
export type Reached = number | 'here'

/**
 * The orbit's face, drawn at the size its box is written in wherever the
 * column has room, so every circle lands on the pixels it was placed on.
 */
const FACE  = tv({ base: 'wide-children w-orbit *:overflow-visible' })()
const LABEL = 'The orbit, with a numbered station for each section of the site. Choose one, and the '
            + 'pass reads it.'
/**
 * How many stations round each key steps from the station a reader pressed it
 * on, where Enter and Space choose that station itself.
 */
const STEPS: Readonly<Record<string, number>> = { ' ': 0, ArrowLeft: -1, ArrowRight: 1, Enter: 0 }

/**
 * The handlers that let a reader choose a station with a click or the
 * keyboard, whose arrow keys step round the stations and move the focus with
 * them, where `choose` steers to the station `step` places round from the one
 * given and returns it.
 */
function choosing(choose: (station: HTMLElement, step?: number) => SVGElement): {
  onClick   : (event: MouseEvent) => void
  onKeydown : (event: KeyboardEvent) => void
} {
  return {
    onClick: event => {
      const station = reaching(event.target, 'station')
      if (station) choose(station)
    },
    onKeydown: event => {
      const station = reaching(event.target, 'station')
      const step    = STEPS[event.key]
      if (!station || step === undefined) return
      event.preventDefault()
      choose(station, step).focus()
    }
  }
}

/**
 * Writes each frame of the flight onto the orbit on `face`, turning the swaths
 * and the craft to where the craft stands, pinning and ringing each station the
 * swaths reach, and at each lap's end clearing the pins and drawing the miss in
 * on the mark standing for this address, then telling `read` what the pass
 * reached. A ring leaves the page once it has run.
 */
function painting(face: Element, read: (reached: Reached) => void): (frame: Frame) => void {
  const part     = (name: orbit.Hook): Element => face.querySelector(`.${orbit.hook(name)}`)!
  const craft    = part('craft')
  const rings    = part('rings')
  const under    = part('under')
  const stations = [...face.querySelectorAll('[data-station]')]
  rings.addEventListener('animationend', event => { (event.target as Element).remove() })
  return ({ angle, lapped, reached }) => {
    const turn = orbit.rotation(angle)
    under.setAttribute('transform', turn)
    craft.setAttribute('transform', turn)
    if (lapped) {
      stations.forEach(station => { delete (station as HTMLElement).dataset.read })
      rings.insertAdjacentHTML('beforeend', orbit.miss())
      read('here')
    }
    if (reached === null) return
    (stations[reached] as HTMLElement).dataset.read = ''
    rings.insertAdjacentHTML('beforeend', orbit.pulse(reached, stations.length))
    read(reached)
  }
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
    const face    = ref<HTMLElement>()
    const markup  = orbit.orbitPlate(SECTIONS.map(section => section.label), LABEL)
    const circuit = new Circuit(SECTIONS.length)
    let paint: ((frame: Frame) => void) | undefined
    const clock   = ticking(seconds => { paint?.(circuit.advance(seconds, props.held)) })
    const choose  = (station: HTMLElement, step = 0): SVGElement => {
      const stations = [...face.value!.querySelectorAll<SVGElement>('[data-station]')]
      const index    = (Number(station.dataset.station) + step + stations.length) % stations.length
      circuit.aim(index)
      if (!clock.active.value) paint?.(circuit.arrive())
      return stations[index]!
    }
    const handlers = choosing(choose)
    onMounted(() => { paint = painting(face.value!, reached => emit('read', reached)) })
    useDriven(() => clock, face)
    return (): VNode => <div {...handlers} class={FACE} innerHTML={markup} ref={face} />
  }
})

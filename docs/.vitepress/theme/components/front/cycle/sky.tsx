import { useResizeObserver } from '@vueuse/core'
import { tv }                from 'tailwind-variants/lite'
import {
  type PropType, type VNode, defineComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch
} from 'vue'

import { of }                           from '../../../../lib/shared/drawing/paint.ts'
import type { Layout }                  from '../../../../lib/shared/front/cycle/layout.ts'
import type { Network }                 from '../../../../lib/shared/front/cycle/network.ts'
import { SETTLING }                     from '../../../../lib/shared/front/cycle/schemas.ts'
import { type Clear, Crossing, stars }  from '../../../../lib/shared/front/cycle/sky.ts'
import type { Playing }                 from './playing.ts'
import { Rig }                          from './rig.ts'

/**
 * The parts of the card's sky. The stars stand only under the dark scheme, and
 * each flare shows only where the map's clock has it crossing the card, so it
 * holds where the site's pause holds that clock.
 */
const PARTS = tv({
  slots: {
    core   : of('cycle-flare-core'),
    rig    : of('cycle-flare'),
    sky    : ['pointer-events-none absolute inset-0 -z-1 overflow-hidden', of('cycle-sky')],
    spike  : of('cycle-flare-spike'),
    stars  : 'absolute inset-0 hidden size-full dark:block',
    thread : of('cycle-flare-thread')
  }
})

/**
 * What the card's sky follows, the plate's layout, the network, and the playing.
 */
export interface Skied {
  layout  : Layout
  network : Network
  playing : Playing
}

/**
 * The stretches the card's words stand over beside `sky`, in pixels from the corner of `box`.
 */
const worded = (sky: HTMLElement, box: DOMRect): Clear[] =>
  Array.from(sky.parentElement!.querySelectorAll('[data-worded]'), word => {
    const { bottom, left, right, top } = word.getBoundingClientRect()
    return { bottom: bottom - box.top, left: left - box.left, right: right - box.left, top: top - box.top }
  })

/**
 * The sky beneath the card's words, and a flare crossing it for each pass as the
 * map's front crosses the plate, each frame only seeking the flares' standing
 * animations to where the map's own clock puts them, so a flare runs, holds, and
 * jumps with the swath it follows and shows only while the cycle runs unpointed.
 */
export const CardSky = defineComponent({
  name: 'CardSky',

  props: {
    layout  : { required: true, type: Object as PropType<Layout> },
    network : { required: true, type: Object as PropType<Network> },
    playing : { required: true, type: Object as PropType<Playing> }
  },

  setup(props) {
    const parts  = PARTS()
    const held   = ref<HTMLElement>()
    const seen   = shallowRef<ReturnType<typeof stars>>([])
    const rigs   : Rig[] = []
    const moment = () => props.playing.pointed.value ? undefined : props.playing.cycle.value

    const seek = (): void => {
      const cycle = moment()
      for (const rig of rigs) rig.seek(cycle)
    }

    const fit = (): void => {
      const box = held.value!.getBoundingClientRect()
      if (!box.width || !box.height) return
      seen.value     = stars([box.width, box.height], worded(held.value!, box))
      const sighting = { layout: props.layout, network: props.network, spec: SETTLING }
      props.network.flights.forEach((flight, index) => {
        rigs[index]!.fit(new Crossing(flight, sighting, [box.width, box.height]))
      })
      seek()
    }

    onMounted(() => {
      held.value!.querySelectorAll<HTMLElement>('[data-pass]').forEach(element => { rigs.push(new Rig(element)) })
    })
    onBeforeUnmount(() => {
      for (const rig of rigs) rig.cancel()
    })
    useResizeObserver(held, fit)
    watch(() => props.layout, fit, { flush: 'post' })
    watch(moment, seek)

    return (): VNode => (
      <div aria-hidden='true' class={parts.sky()} ref={held}>
        <svg class={parts.stars()} height='100%' width='100%'>
          {seen.value.map(star => <circle {...star} />)}
        </svg>
        {props.network.flights.map(flight => (
          <div class={[parts.rig(), of(`cycle-trace-${flight.way}`)]} data-pass={flight.number} key={flight.number}>
            <div class={parts.thread()} />
            <div class={parts.spike()} />
            <div class={parts.core()} />
          </div>
        ))}
      </div>
    )
  }
})

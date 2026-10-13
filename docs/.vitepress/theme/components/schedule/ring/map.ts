import { type SlotsType, type VNode, defineComponent, h, ref } from 'vue'

import * as network    from '../../../../lib/shared/schedule/network.ts'
import * as schedule   from '../../../../lib/shared/schedule/schedule.ts'
import { everyValue }  from '../../../controls/values.ts'
import { useFolding }  from '../../../motion.ts'
import { toneOf }      from '../places.ts'
import { RingChart }   from './chart.ts'
import { networkKey }  from './network.ts'
import type { Held }   from './picked.ts'
import { side }        from './side.ts'

/**
 * Where a gauge sits across the swath of every pass that runs near it, opening
 * on the whole network beneath the half swaths of every pass that covers a
 * gauge, beside every gauge gathered by the passes that cover it, with the key
 * to its marks in the map's corner. Picking a place from the menu, from that
 * gathering, or on the map zooms in on it and rings it with the two half
 * swaths, beside a list of the passes near it, and a cross on the menu's chip
 * closes the place and zooms back out to the whole network.
 * The passes covering the place light up in the list and on the map together,
 * and pointing at a row picks out its track and the line from the place to it,
 * marked with the distance. The region's table stands folded shut beneath the
 * widget.
 */
export const RingMap = defineComponent({
  name  : 'RingMap',
  slots : Object as SlotsType<{ default?: () => VNode[] }>,

  setup(_, { slots }) {
    const focused             = ref<number>()
    const hovered             = ref<string>()
    const previewed           = ref<string>()
    const station             = ref(network.NETWORK)
    const { fold, folding, settle } = useFolding()
    const pick = (key: string): void => {
      const change = (): void => {
        station.value = key
        focused.value = undefined
      }
      if (key === network.NETWORK && station.value !== network.NETWORK) fold(change)
      else settle(change)
    }
    const onHover = (key?: string): void => { hovered.value = key }

    return () => {
      const held: Held | undefined = station.value === network.NETWORK
        ? undefined
        : { focused: focused.value, picked: schedule.placeOf(station.value) }
      return h('div', { class: ['tm-ring', held ? toneOf(held.picked) : 'tm-ring-whole'] }, [
        h('div', { class: 'tm-ring-frame' }, [
          side({
            focus   : pass => { focused.value = pass },
            held,
            hover   : onHover,
            hovered : hovered.value,
            pick,
            preview : key => { previewed.value = key },
            station : station.value
          }),
          h('div', { class: 'tm-ring-map' }, [
            h(RingChart, {
              held,
              hovered   : hovered.value,
              leaving   : folding.value,
              onHover,
              onPick    : pick,
              previewed : previewed.value
            }),
            h('div', { class: 'tm-ring-keyed', inert: held !== undefined }, [networkKey()])
          ])
        ]),
        h('p', { 'aria-live': 'polite', 'class': 'visually-hidden' }, held
          ? schedule.sitting(held.picked)
          : network.NETWORK_SAID),
        everyValue(slots.default)
      ])
    }
  }
})

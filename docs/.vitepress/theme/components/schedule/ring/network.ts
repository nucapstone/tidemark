import { type VNode, defineComponent, h, ref } from 'vue'

import * as network           from '../../../../lib/shared/schedule/network.ts'
import { PLATE }              from '../../../../lib/shared/schedule/ring.ts'
import * as schedule          from '../../../../lib/shared/schedule/schedule.ts'
import { drawn, markKey }     from '../../../controls/key.ts'
import { gaugeMarks }         from '../../gauges/coast-map.ts'
import { nameTag, pointedAt } from './pointing.ts'

/**
 * The whole network at rest, on the water and the land the ring map draws.
 */
const DRAWN = network.networkAtRest({ land: 'tm-coast-land', sea: 'tm-coast-sea' }).marks.join('')

/**
 * The title of a place the pointer or the menu reaches, over its passes per
 * cycle, or nothing where none is reached.
 */
const tagged = (mark: string, station?: string): VNode | null =>
  station === undefined ? null : nameTag(mark, station, schedule.passesPerCycle(schedule.placeOf(station)))

/**
 * The key the network view sets in the map's lower corner, naming each mark a
 * place takes as the gauge map names it, and the band a half swath draws.
 */
export const networkKey = (): VNode => markKey('tm-ring-key', [
  ...gaugeMarks(),
  { hue: 'tm-ring-whole', mark: drawn(network.bandMark()), name: 'Half swath' }
])

/**
 * The whole network on the coast, the half swaths of every pass that covers a
 * gauge over the sea and every place's mark on the shore. It names a place the
 * pointer or the menu reaches over its passes per cycle, names a place under
 * the pointer as `hover`, and writes a place pressed as `pick`.
 */
export const NetworkChart = defineComponent({
  emits : ['hover', 'pick'],
  name  : 'NetworkChart',
  props : { hovered: String, previewed: String },

  setup(props, { emit }) {
    const plate = ref<SVGSVGElement>()
    return () => h('svg', {
      ...pointedAt(plate, emit),
      'aria-label' : network.NETWORK_SAID,
      'class'      : ['tr', 'tm-ring-plate'],
      'ref'        : plate,
      'role'       : 'img',
      'viewBox'    : `0 0 ${PLATE.width} ${PLATE.height}`
    }, [
      h('g', { innerHTML: DRAWN }),
      tagged('tm-ring-ghost', props.previewed),
      tagged('tm-ring-hover', props.hovered)
    ])
  }
})

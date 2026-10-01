import { type VNode, defineComponent, h, ref } from 'vue'

import * as coast             from '../../../../lib/shared/gauges/coast.ts'
import * as gauges            from '../../../../lib/shared/gauges/stations.ts'
import * as network           from '../../../../lib/shared/schedule/network.ts'
import { PLATE }              from '../../../../lib/shared/schedule/ring.ts'
import * as schedule          from '../../../../lib/shared/schedule/schedule.ts'
import { nameTag, pointedAt } from './pointing.ts'

/**
 * The whole network at rest, on the water and the land the ring map draws.
 */
const DRAWN = network.networkAtRest({ land: 'tm-coast-land', sea: 'tm-coast-sea' }).marks.join('')

/**
 * One row of the network view's key, a mark beside the name the site gives it.
 */
const keyRow = (mark: string, name: string): VNode => h('div', { class: 'tm-ring-key-row' }, [
  h('span', { 'aria-hidden': 'true', 'class': 'tm-chart-key-mark', 'innerHTML': mark }),
  h('span', { class: 'tm-caps' }, name)
])

/**
 * The title of a place the pointer or the menu reaches, over its passes per
 * cycle, or nothing where none is reached.
 */
const tagged = (mark: string, station?: string): VNode | null =>
  station === undefined ? null : nameTag(mark, station, schedule.passesPerCycle(schedule.placeOf(station)))

/**
 * The key the network view sets beside the map, naming each mark a place takes
 * as the gauge map names it, and the band a half swath draws.
 */
export const networkKey = (): VNode => h('div', { class: 'tm-ring-key' }, [
  ...gauges.KEY.map(entry => keyRow(coast.keyMark(entry.mark), entry.name)),
  keyRow(network.bandMark(), 'Half swath')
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

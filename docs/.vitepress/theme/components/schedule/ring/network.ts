import { type VNode, h } from 'vue'

import * as network       from '../../../../lib/shared/schedule/network.ts'
import { drawn, markKey } from '../../../controls/key.ts'
import { gaugeMarks }     from '../../gauges/map/coast-map.ts'

/**
 * The water under one to four half swaths as the map steps it, in one bar
 * running from one pass to four, which the half swath's name shows once a
 * reader reaches for it.
 */
const stepped = (): VNode => h('span', { class: 'tm-ring-steps' }, [
  h('b', '1'),
  h('span', { innerHTML: network.stepsMark() }),
  h('b', '4'),
  'passes'
])

/**
 * The key the network view sets in the map's lower corner, naming each mark a
 * place takes as the gauge map names it, and the half swath, the water under
 * it a step deeper for each pass over it.
 */
export const networkKey = (): VNode => markKey('tm-ring-key', [
  ...gaugeMarks(),
  { hue: 'tm-ring-whole', mark: drawn(network.pairMark()), name: 'Half swath', shows: stepped() }
])

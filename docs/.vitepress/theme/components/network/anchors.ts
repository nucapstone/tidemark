import { type VNode, h } from 'vue'

import * as coast             from '../../../lib/shared/gauges/map/coast.ts'
import { measurementChain }   from '../../../lib/shared/drawing/drawings.ts'
import * as marks             from '../../../lib/shared/drawing/marks.ts'
import { ANCHORED, SURVEYED } from '../../../lib/shared/network/schemas.ts'
import { embedded }           from '../../../lib/shared/drawing/paint.ts'
import type { Chain }         from '../../../lib/shared/drawing/schemas.ts'
import { scoped }             from '../../../lib/shared/drawing/svg.ts'
import * as stripKey          from '../front/strip/key.ts'

/**
 * One panel of the pair, as the chain it draws, what a reader hears in place
 * of it, and the row of the key beneath it.
 */
interface Panel {
  chain : Chain
  label : string
  row   : stripKey.Row
  scope : string
}

/**
 * The two places a gauge's elevation is already known, as the measurement
 * chain draws each. At an anchor the agency's reference makes the sum solid,
 * so what a pass and a gauge miss it by is the pass's own offset, and at a
 * surveyed target the survey's band is the one an answer from the passes has
 * to land inside.
 */
const PANELS: readonly Panel[] = [
  {
    chain : ANCHORED,
    label : 'At an anchor',
    scope : 'anchored',
    row   : {
      drawn : coast.keyMark('anchor'),
      name  : 'Where a pass crosses an anchor',
      says  : [
        'Its vertical reference is already established, so the sensor’s elevation ', stripKey.spelled('z'),
        ' is known. The pass’s ', stripKey.spelled('h'), ' and the gauge’s ', stripKey.spelled('d'),
        ' have to add up to it, and whatever the two miss by shows how far that pass’s own height is '
      + 'off there.'
      ]
    }
  },
  {
    chain : SURVEYED,
    label : 'At a surveyed gauge',
    scope : 'surveyed',
    row   : {
      drawn : marks.key('band'),
      name  : 'Where a gauge meets its survey',
      says  : 'Where a target has a survey, it is held aside as the judge, and an answer from the passes '
            + 'counts only inside the band that survey is designed to hold. '
    }
  }
]

/**
 * The pair of panels closing the page's account of the height from orbit, each
 * with its row of the key beneath it. Each panel's ids are its own, since the
 * page already carries the whole chain.
 */
export const anchors = (): VNode => h('div', { class: 'tr tm-opening tm-anchors' }, PANELS.map(panel =>
  h('div', { class: 'tm-anchors-panel' }, [
    h('div', { innerHTML: scoped(embedded(measurementChain(panel.chain), panel.label), panel.scope) }),
    stripKey.keyRow(panel.row)
  ])))

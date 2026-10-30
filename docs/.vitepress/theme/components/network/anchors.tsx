import { scoped }                              from '@tidemark/kit/drawing'
import { tv }                                  from 'tailwind-variants/lite'
import { type VNode, type VNodeArrayChildren } from 'vue'

import * as coast             from '../../../lib/shared/gauges/map/coast.ts'
import { measurementChain }   from '../../../lib/shared/drawing/drawings.ts'
import * as marks             from '../../../lib/shared/drawing/marks.ts'
import { ANCHORED, SURVEYED } from '../../../lib/shared/network/schemas.ts'
import { embedded }           from '../../../lib/shared/drawing/paint.ts'
import { spelled }            from '../../shared/readings.tsx'
import { OPENING }            from './ways.tsx'

/**
 * One panel of the pair, as the chain it draws, what a reader hears in place
 * of it, and the row of the key beneath it.
 */
interface Panel {
  chain : Parameters<typeof measurementChain>[0]
  label : string
  row   : Row
  scope : string
}

/**
 * The row of the key beneath a panel, its swatch drawn beside the name it goes
 * by and the sentence saying what it records, and whether its swatch is a pin
 * of the gauge map's.
 */
interface Row {
  drawn  : string
  name   : string
  pinned : boolean
  says   : string | VNodeArrayChildren
}

/**
 * The parts of the pair, two panels side by side where the window has room for
 * them, each a drawing standing on no margin of its own over its row of the
 * key, the swatch in a column of its own spanning both lines beside its name
 * in small capitals, kept on one line, over what it records, a pin drawn at
 * the size and in the room the gauge map's key gives it.
 */
const PARTS = tv({
  slots: {
    base    : 'grid grid-cols-1 gap-x-35.2 gap-y-25.6 40:grid-cols-2',
    drawing : '*:m-0',
    head    : 'm-0 text-ink',
    mark    : 'row-span-2 inline-flex overflow-visible',
    name    : 'tm-caps whitespace-nowrap',
    row     : 'mt-9.6 grid grid-cols-swatched content-start items-start gap-x-14.4 gap-y-0',
    says    : 'col-start-2 mt-5.6 mb-0 text-14.08/1.55 text-quiet'
  },

  variants: {
    pinned: { true: { mark: '*:mx-6 *:mt-4 *:mb-0 *:size-18' } }
  }
})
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
      drawn  : coast.keyMark('anchor'),
      name   : 'Where a pass crosses an anchor',
      pinned : true,
      says   : [
        'Its vertical reference is already established, so the sensor’s elevation ', spelled('z'),
        ' is known. The pass’s ', spelled('h'), ' and the gauge’s ', spelled('d'),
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
      drawn  : marks.key('band'),
      name   : 'Where a gauge meets its survey',
      pinned : false,
      says   : 'Where a target has a survey, it is held aside as the judge, and an answer from the passes '
             + 'counts only inside the band that survey is designed to hold. '
    }
  }
]

/**
 * The row of the key beneath a panel.
 */
const keyRow = ({ drawn, name, pinned, says }: Row): VNode => {
  const parts = PARTS({ pinned })
  return (
    <div class={parts.row()}>
      <i class={parts.mark()} innerHTML={drawn} />
      <p class={parts.head()}><span class={parts.name()}>{name}</span></p>
      <p class={parts.says()}>{says}</p>
    </div>
  )
}

/**
 * The pair of panels closing the page's account of the height from orbit, each
 * with its row of the key beneath it. Each panel's ids are its own, since the
 * page already carries the whole chain.
 */
export const anchors = (): VNode => {
  const parts = PARTS()
  return (
    <div class={['tr', OPENING, parts.base()]}>
      {PANELS.map(panel => (
        <div>
          <div class={parts.drawing()} innerHTML={scoped(embedded(measurementChain(panel.chain), panel.label), panel.scope)} />
          {keyRow(panel.row)}
        </div>
      ))}
    </div>
  )
}

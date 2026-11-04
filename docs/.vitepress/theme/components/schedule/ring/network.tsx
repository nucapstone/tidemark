import { drawn, markKey } from '@tidemark/kit/chrome'
import { tv }             from 'tailwind-variants/lite'
import type { VNode }     from 'vue'

import * as network   from '../../../../lib/shared/schedule/network.ts'
import { gaugeMarks } from '../../../shared/gauges.ts'

/**
 * The parts of the network view's key, standing in the map's lower right
 * corner over open water and sliding aside while a place is picked, and the
 * bar its half swath shows in place of a name, the four steps the map gives
 * the water under one to four half swaths on one line like every other name,
 * edged in the accent half washed out.
 */
const PARTS = tv({
  slots: {
    count : 'font-500 text-ink',
    key   : 'right-ring-key bottom-ring-key motion-safe:transition-transform motion-safe:duration-settle',
    steps : 'inline-flex h-line items-center gap-6 align-top'
  },

  variants: {
    whole: { false: { key: 'translate-x-26' }, true: {} }
  }
})

/**
 * The classes the half swath's glyph takes on its own root in the key.
 */
export const PAIRED  = 'h-20 w-13'
/**
 * The classes the bar of steps takes on its own root.
 */
export const STEPPED = 'block h-12 w-68 rounded-3 outline-1 -outline-offset-1 outlined-accent/55'

/**
 * The water under one to four half swaths as the map steps it, in one bar
 * running from one pass to four, which the half swath's name shows once a
 * reader reaches for it.
 */
const stepped = (): VNode => (
  <span class={PARTS().steps()} data-steps=''>
    <b class={PARTS().count()}>1</b>
    <span innerHTML={network.stepsMark(STEPPED)} />
    <b class={PARTS().count()}>4</b>
    passes
  </span>
)

/**
 * The key the network view sets in the map's lower corner, naming each mark a
 * place takes as the gauge map names it, and the half swath, the water under
 * it a step deeper for each pass over it, which slides aside unless the map
 * shows the `whole` network.
 */
export const networkKey = (whole: boolean): VNode => markKey(PARTS({ whole }).key(), [
  ...gaugeMarks(),
  {
    ink   : network.PASSES_HUED['--tm-hue'],
    mark  : drawn(network.pairMark(PAIRED)),
    name  : 'Half swath',
    shows : stepped(),
    word  : network.PASSES_HUED['--tm-hue-text']
  }
])

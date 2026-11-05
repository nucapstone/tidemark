import { WORDS, everyValue } from '@tidemark/kit/chrome'
import { flag }              from '@tidemark/kit/drawing'
import { tv }                from 'tailwind-variants/lite'
import { defineComponent }   from 'vue'

import { RingChart }  from './chart.tsx'
import { networkKey } from './network.tsx'
import { Reading }    from './reading.ts'
import { side }       from './side.tsx'

/**
 * The parts of the ring map, the list of the passes near the picked place
 * beside the coast in one frame, the list standing over the map once the frame
 * is too narrow to hold both side by side, and the network view's key set
 * aside while a place is picked.
 */
const PARTS = tv({
  slots: {
    frame : 'grid grid-cols-ring rounded-8 border border-rule bg-raised @max-600:grid-cols-1',
    keyed : 'motion-safe:transition-opacity motion-safe:duration-fade',
    map   : [
      'relative overflow-hidden rounded-r-8 border-l border-rule @max-600:rounded-tr-none @max-600:rounded-bl-8',
      '@max-600:border-t @max-600:border-l-0'
    ]
  },

  variants: {
    whole: { false: { keyed: 'opacity-0' }, true: {} }
  }
})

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
  slots : WORDS,

  setup(_, { slots }) {
    const reading = new Reading()
    return () => {
      const held  = reading.held.value
      const parts = PARTS({ whole: held === undefined })
      return (
        <div class='@container' data-whole={flag(held === undefined)} style={reading.hued.value}>
          <div class={parts.frame()}>
            {side(reading)}
            <div class={parts.map()}>
              <RingChart
                held={held}
                hovered={reading.hovered.value}
                leaving={reading.folding.value}
                onHover={reading.hover}
                onPick={reading.pick}
                previewed={reading.previewed.value}
              />
              <div class={parts.keyed()} data-keyed='' inert={held !== undefined}>{networkKey(held === undefined)}</div>
            </div>
          </div>
          <p aria-live='polite' class='visually-hidden'>{reading.said.value}</p>
          {everyValue(slots.default)}
        </div>
      )
    }
  }
})

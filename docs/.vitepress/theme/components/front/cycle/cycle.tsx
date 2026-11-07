import { useDriven }                from '@tidemark/kit/motion'
import { useFocusWithin, whenever } from '@vueuse/core'
import { tv }                       from 'tailwind-variants/lite'
import { type VNode, computed, defineComponent, useId } from 'vue'

import { Network }         from '../../../../lib/shared/front/cycle/network.ts'
import { useMeasured }     from './measured.ts'
import { plate }           from './plate.tsx'
import { Playing }         from './playing.ts'
import { ruling, running } from './ruled.tsx'
import { side }            from './side.tsx'

const NETWORK = new Network()

/**
 * The parts of the widget, the plate beside its card with the cycle's ruler
 * beneath both. The columns stand side by side only where they leave the plate
 * a cell no taller than about 0.91 of its width, as far as the terrain's grid
 * reaches south, and below that the plate stacks over the ruler over the card.
 * The ruler holds the one height its drawing sets at every width, so nothing
 * beneath it moves as the page lays it out.
 */
const PARTS = tv({
  slots: {
    cycle : 'tr tm-bubble @container relative mt-24 grid grid-cols-cycle gap-28 max-80:grid-cols-1',
    foot  : 'col-span-full max-80:order-2 @max-784:order-2'
  }
})

/**
 * Every gauge on the Maine coast ringed once for each pass whose swath covers
 * it, which the page draws settled and then plays one cycle at a time: the
 * satellite flies along the ruler beneath, unrolling each pass's two half
 * swaths as light over the water of a ground of tinted depths and heights, a
 * line runs from the pass's pin to each place it covers and goes on to draw that
 * place's ring, slimmed to the ring's weight as it arrives, and the card beside
 * the plate says what the cycle is doing over a sky each pass's flare crosses as
 * its swath crosses the plate. Every mark that moves stands from frame
 * to frame and only its attributes change. Pointing at a place, tapping
 * it, or stepping onto it with the keyboard holds the cycle on what the card
 * says of that place, the focus letting the place go once it leaves the plate,
 * and the cycle holds wherever the site's drawings hold, as they do from the
 * start for a reader who prefers reduced motion.
 */
export const NetworkCycle = defineComponent({
  name: 'NetworkCycle',

  setup() {
    const names       = { clip: useId(), edge: useId(), fade: useId(), shore: useId() }
    const measured    = useMeasured(NETWORK)
    const playing     = new Playing(NETWORK)
    const standing    = computed(() => playing.standing(measured.layout.value, names))
    const { focused } = useFocusWithin(measured.drawing)
    useDriven(() => playing, measured.box)
    whenever(() => !focused.value, () => { playing.focus() })

    return (): VNode => {
      const live  = playing.live(measured.layout.value)
      const parts = PARTS()
      return (
        <div class={parts.cycle()} ref={measured.box}>
          {plate(live, standing.value, names, measured.drawing, playing)}
          {side(live.frame.said, names.shore, { layout: measured.layout.value, network: NETWORK, playing })}
          <div class={parts.foot()}>
            {ruling(measured.ruler.value, playing.moment, NETWORK.days, measured.ruled)}
          </div>
          {running(live, measured.ruler.value, measured.stood.value)}
        </div>
      )
    }
  }
})

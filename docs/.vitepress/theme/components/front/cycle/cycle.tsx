import { useDriven }                                   from '@tidemark/kit/motion'
import { useFocusWithin, useResizeObserver, whenever } from '@vueuse/core'
import { tv }                                          from 'tailwind-variants/lite'
import { type VNode, defineComponent, ref, shallowRef, useId } from 'vue'

import { Layout }  from '../../../../lib/shared/front/cycle/layout.ts'
import { Network } from '../../../../lib/shared/front/cycle/network.ts'
import { Ruler }   from '../../../../lib/shared/front/cycle/ruler.ts'
import { plate }   from './plate.tsx'
import { Playing } from './playing.ts'
import { side }    from './side.tsx'

const NETWORK = new Network()
/**
 * What the ruler shows, which a reader hears in place of it.
 */
const RULED   = `The ${NETWORK.days}-day cycle, each pass on the day it flies, `
              + 'north above the line and south below'

/**
 * The parts of the widget, the plate beside its card with the cycle's ruler
 * beneath both and the fan's lines laid over the whole widget. Below the
 * page's widest step the plate stacks over the ruler over the card, and the
 * ruler holds the one height its drawing sets at every width, so nothing
 * beneath it moves as the page lays it out.
 */
const PARTS = tv({
  slots: {
    cycle : 'tr tm-bubble relative mt-24 grid grid-cols-cycle gap-28 max-60:grid-cols-1',
    fans  : 'pointer-events-none absolute inset-0 size-full overflow-visible',
    foot  : 'col-span-full max-60:order-2',
    ruler : 'block w-full overflow-visible'
  }
})

/**
 * Every gauge on the Maine coast ringed once for each pass whose swath covers
 * it, which the page draws settled and then plays one cycle at a time: a ring
 * drifts in and settles on each place as its pass comes over, a pen line fans
 * from the pass's pin on the ruler beneath to each place it reaches, and the
 * card beside the plate says what the cycle is doing. Pointing at a place,
 * tapping it, or stepping onto it with the keyboard holds the cycle on what the
 * card says of that place, the focus letting the place go once it leaves the
 * plate, and the cycle holds wherever the site's drawings hold, as they do from
 * the start for a reader who prefers reduced motion.
 */
export const NetworkCycle = defineComponent({
  name: 'NetworkCycle',

  setup() {
    const names       = { clip: useId(), edge: useId(), fade: useId(), shore: useId() }
    const box         = ref<HTMLElement>()
    const drawing     = ref<SVGSVGElement>()
    const ruled       = ref<SVGSVGElement>()
    const layout      = shallowRef(new Layout(NETWORK.plate))
    const ruler       = shallowRef(new Ruler(NETWORK, NETWORK.plate.width))
    const playing     = new Playing(NETWORK)
    const { focused } = useFocusWithin(drawing)
    useDriven(() => playing, box)
    whenever(() => !focused.value, () => { playing.focus() })
    useResizeObserver(box, () => {
      ruler.value  = new Ruler(NETWORK, ruled.value!.getBoundingClientRect().width)
      layout.value = Layout.measured(NETWORK.plate, ruler.value, {
        box     : box.value!,
        drawing : drawing.value!,
        ruled   : ruled.value!
      })
    })

    return (): VNode => {
      const frame = playing.framed(layout.value)
      const parts = PARTS()
      return (
        <div class={parts.cycle()} ref={box}>
          {plate(frame, names, drawing, playing)}
          {side(frame.said)}
          <div class={parts.foot()}>
            <svg
              aria-label={RULED}
              class={parts.ruler()}
              height={ruler.value.box[3]}
              innerHTML={frame.ruled(ruler.value)}
              ref={ruled}
              role='img'
              viewBox={ruler.value.box.join(' ')}
            />
          </div>
          <svg
            aria-hidden='true'
            class={parts.fans()}
            innerHTML={frame.fan(ruler.value)}
            viewBox={`0 0 ${layout.value.box.join(' ')}`}
          />
        </div>
      )
    }
  }
})

import { useFocusWithin, useResizeObserver, whenever }                       from '@vueuse/core'
import { type Ref, type VNode, defineComponent, h, ref, shallowRef, useId } from 'vue'

import { Frame }     from '../../../../lib/shared/front/cycle/frame.ts'
import { Layout }    from '../../../../lib/shared/front/cycle/layout.ts'
import { Network }   from '../../../../lib/shared/front/cycle/network.ts'
import { Ruler }     from '../../../../lib/shared/front/cycle/ruler.ts'
import { useDriven } from '../../../controls/motion.ts'
import { plate }     from './plate.ts'
import { Playing }   from './playing.ts'
import { side }      from './side.ts'

const NETWORK = new Network()
/**
 * What the ruler shows, which a reader hears in place of it.
 */
const RULED   = `The ${NETWORK.days}-day cycle, each pass on the day it flies, `
              + 'north above the line and south below'

/**
 * The cycle's ruler beneath the plate and the card, at the width its holder
 * measures.
 */
const foot = (frame: Frame, ruler: Ruler, ruled: Ref<SVGSVGElement | undefined>): VNode =>
  h('div', { class: 'tm-cycle-foot' }, [h('svg', {
    'aria-label' : RULED,
    'class'      : 'tm-cycle-ruler',
    'height'     : ruler.box[3],
    'innerHTML'  : frame.ruled(ruler),
    'ref'        : ruled,
    'role'       : 'img',
    'viewBox'    : ruler.box.join(' ')
  })])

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
      const frame = new Frame(NETWORK, layout.value, playing.moment)
      return h('div', { class: 'tr tm-bubble tm-cycle', ref: box }, [
        plate(frame, names, drawing, playing),
        side(frame.said),
        foot(frame, ruler.value, ruled),
        h('svg', {
          'aria-hidden' : 'true',
          'class'       : 'tm-cycle-fans',
          'innerHTML'   : frame.fan(ruler.value),
          'viewBox'     : `0 0 ${layout.value.box.join(' ')}`
        })
      ])
    }
  }
})

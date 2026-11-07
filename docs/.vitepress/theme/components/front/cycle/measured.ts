import { useResizeObserver } from '@vueuse/core'
import { type Ref, type ShallowRef, ref, shallowRef } from 'vue'

import { Layout }       from '../../../../lib/shared/front/cycle/layout.ts'
import type { Network } from '../../../../lib/shared/front/cycle/network.ts'
import { Ruler }        from '../../../../lib/shared/front/cycle/ruler.ts'
import { Stood }        from '../../../../lib/shared/front/cycle/stood.ts'

/**
 * Where the widget is held on the page, its box, its plate's drawing, and its
 * ruler's, beside what each measures: the plate's layout, the ruler, and where
 * its parts stand.
 */
export interface Measured {
  box     : Ref<HTMLElement | undefined>
  drawing : Ref<SVGSVGElement | undefined>
  layout  : ShallowRef<Layout>
  ruled   : Ref<SVGSVGElement | undefined>
  ruler   : ShallowRef<Ruler>
  stood   : ShallowRef<Stood | undefined>
}

/**
 * The widget's parts on the page for `network`, measured again each time the page
 * lays its box out.
 */
export function useMeasured(network: Network): Measured {
  const box     = ref<HTMLElement>()
  const drawing = ref<SVGSVGElement>()
  const ruled   = ref<SVGSVGElement>()
  const layout  = shallowRef(new Layout(network.plate))
  const ruler   = shallowRef(new Ruler(network, network.plate.width))
  const stood   = shallowRef<Stood>()
  useResizeObserver(box, () => {
    ruler.value  = new Ruler(network, ruled.value!.getBoundingClientRect().width)
    layout.value = Layout.measured(network.plate, drawing.value!)
    stood.value  = Stood.measured(box.value!, drawing.value!, ruled.value!, ruler.value.width)
  })
  return { box, drawing, layout, ruled, ruler, stood }
}

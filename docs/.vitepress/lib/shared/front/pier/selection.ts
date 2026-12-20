import { Slider }                  from '@tidemark/kit/controls'
import { PAUSES }                  from '@tidemark/kit/drawing'
import { useTimeoutFn }            from '@vueuse/core'
import { type Ref, computed, ref } from 'vue'

import { passNamed }   from '../../findings/traces.ts'
import type { Layout } from './layout.ts'
import * as pier       from './passes.ts'

/**
 * A band preview waits for a resting pointer. A deliberate selection
 * takes priority over a preview until the reader clears it.
 */
export function useSelection(layout: Ref<Layout>) {
  const band            = ref<number>()
  const hover           = ref<number>()
  const pass            = ref<number>()
  const preview         = useTimeoutFn((i: number) => { hover.value = i }, PAUSES.hold, { immediate: false })
  const leave           = (): void => { preview.stop(); hover.value = undefined }
  const clear           = (): void => { leave(); band.value = undefined; pass.value = undefined }
  const choose          = (i: number): void => {
    const current = band.value
    clear()
    if (current !== i) band.value = i
  }
  const cursor = computed({
    get : () => pass.value ?? 0,
    set : (at: number) => { clear(); pass.value = at }
  })
  const slider = new Slider(cursor, {
    label       : 'Portland passes by NOAA height on NAVD 88. Use the arrow keys to inspect a pass.',
    max         : pier.PLACED.length - 1,
    min         : 0,
    orientation : 'vertical',
    pans        : true,
    valueText   : at => {
      const { trace } = pier.PLACED[at]!
      return [passNamed(trace), ...pier.readoutOf(trace).slice(1)].join(', ')
    },
    fromPointer : event => {
      const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
      const shown  = layout.value
      return shown.nearest([
        (event.clientX - bounds.left) * shown.across / bounds.width,
        (event.clientY - bounds.top) * (shown.foot + 28) / bounds.height
      ])
    }
  })
  return { band, choose, clear, hover, leave, pass, preview, slider }
}

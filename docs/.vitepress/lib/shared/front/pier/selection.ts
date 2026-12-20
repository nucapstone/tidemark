import { Slider }                  from '@tidemark/kit/controls'
import { PAUSES }                  from '@tidemark/kit/drawing'
import { useTimeoutFn }            from '@vueuse/core'
import { type Ref, computed, ref } from 'vue'

import { passNamed }   from '../../findings/traces.ts'
import type { Layout } from './layout.ts'
import * as pier       from './passes.ts'

/** Allow a little fingertip movement, measured in screen pixels at every plot scale. */
const SLACK = 6

/**
 * Let the browser scroll freely. Only a primary press released within the
 * plot without a drag picks a pass, even if a drag returns to its start.
 */
function tapsOn(layout: Ref<Layout>, slider: Slider) {
  let start: PointerEvent | undefined
  const cancel = (): void => { start = undefined }
  const moved  = (event: PointerEvent): void => {
    if (start && (event.pointerId !== start.pointerId
      || Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > SLACK)) cancel()
  }
  const point = (event: PointerEvent) => {
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const shown  = layout.value
    const x      = (event.clientX - bounds.left) * shown.across / bounds.width
    const y      = (event.clientY - bounds.top) * (shown.foot + 28) / bounds.height
    if (x >= shown.start && x <= shown.right && y >= shown.top && y <= shown.foot) return [x, y] as const
  }
  return {
    onPointercancel : cancel,
    onPointerdown   : (event: PointerEvent) => {
      start = event.button === 0 && event.isPrimary && point(event) ? event : undefined
    },
    onPointerleave : cancel,
    onPointermove  : moved,
    onPointerup    : (event: PointerEvent) => {
      moved(event)
      const end = start && point(event)
      cancel()
      if (end) slider.setValue(layout.value.nearest(end))
    }
  }
}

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
    valueText   : at => {
      const { trace } = pier.PLACED[at]!
      return [passNamed(trace), ...pier.readoutOf(trace).slice(1)].join(', ')
    }
  })
  return { band, choose, clear, hover, leave, pass, preview, slider, taps: tapsOn(layout, slider) }
}

import { type VNode, defineComponent, h, onMounted, onUnmounted, ref } from 'vue'

import { DEPTHS, contoursAt, driving, inkAt } from '../../lib/shared/contours.ts'

/** One contour as the backdrop draws it, in the tone its own depth carries. */
const line = (d: string, index: number): VNode => {
  const ink = inkAt(index)
  return h('path', {
    d,
    fill             : 'none',
    opacity          : ink.opacity.toFixed(3),
    stroke           : index === 0 ? 'var(--tm-toronto)' : 'var(--tm-toronto-pale)',
    'stroke-linecap' : 'round',
    'stroke-width'   : ink.width
  })
}

/**
 * The water at the foot of the splash. It rolls on its own clock, and a reader
 * scrolling carries the whole surface across the screen. The first frame is the
 * resting state, so the drawing is there before anything moves.
 */
export const Contours = defineComponent({
  name : 'Contours',

  setup() {
    const travel = ref(0)
    const roll = ref(0)

    onMounted(() => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const drive = driving(window, (next, turn) => {
        travel.value = next
        roll.value = turn
      })
      drive.start()
      onUnmounted(drive.stop)
    })

    return (): VNode => h('div', { 'aria-hidden': 'true', class: 'tm-depths' }, [
      h('svg', {
        preserveAspectRatio : 'none',
        viewBox             : `0 0 ${DEPTHS.span} ${DEPTHS.height}`
      }, contoursAt(travel.value, roll.value).map(line))
    ])
  }
})

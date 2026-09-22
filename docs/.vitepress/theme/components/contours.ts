import { type VNode, defineComponent, h, ref } from 'vue'

import * as contours from '../../lib/shared/contours.ts'
import * as schemas  from '../../lib/shared/schemas.ts'
import { useDriven } from '../motion.ts'

const line = (d: string, index: number): VNode => {
  const ink = contours.inkAt(index)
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
    const roll   = ref(0)

    useDriven(() => contours.driving(window, (next, turn) => {
      travel.value = next
      roll.value   = turn
    }))

    return (): VNode => h('div', { 'aria-hidden': 'true', class: 'tm-depths' }, [
      h('svg', {
        preserveAspectRatio : 'none',
        viewBox             : `0 0 ${schemas.DEPTHS.span} ${schemas.DEPTHS.height}`
      }, contours.contoursAt(travel.value, roll.value).map(line))
    ])
  }
})

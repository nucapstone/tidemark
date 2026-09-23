import { type VNode, defineComponent, h, ref } from 'vue'

import * as contours from '../../lib/shared/contours.ts'
import * as schemas  from '../../lib/shared/schemas.ts'
import { useDriven } from '../motion.ts'

/**
 * What writes the water onto the lines already on the drawing each time it
 * moves.
 *
 * Args:
 *   face: The drawing the lines were rendered into.
 */
const drawing = (face: Element): ((travel: number, roll: number) => void) => {
  const lines = [...face.children]
  return (travel, roll) =>
    contours.contoursAt(travel, roll).forEach((d, index) => lines[index]?.setAttribute('d', d))
}

/**
 * One contour's path. The shallowest takes the scheme's brand blue, which the
 * dark ground lifts a step, so it stands out from the paler lines beneath it in
 * both schemes.
 */
const line = (d: string, index: number): VNode => {
  const ink = contours.inkAt(index)
  return h('path', {
    d                : d,
    fill             : 'none',
    opacity          : ink.opacity.toFixed(3),
    stroke           : index === 0 ? 'var(--vp-c-brand-1)' : 'var(--tm-toronto-pale)',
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
  name: 'Contours',

  setup() {
    const face = ref<Element>()
    useDriven(() => face.value && contours.driving(window, drawing(face.value)))

    return (): VNode => h('div', { 'aria-hidden': 'true', class: 'tm-depths' }, [
      h('svg', {
        preserveAspectRatio : 'none',
        ref                 : face,
        viewBox             : `0 0 ${schemas.DEPTHS.span} ${schemas.DEPTHS.height}`
      }, contours.contoursAt(0, 0).map(line))
    ])
  }
})

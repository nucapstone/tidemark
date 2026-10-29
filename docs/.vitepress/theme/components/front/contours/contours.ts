import { useDriven }                           from '@tidemark/kit/motion'
import { type VNode, defineComponent, h, ref } from 'vue'

import * as contours from '../../../../lib/shared/front/contours/contours.ts'
import { DEPTHS }    from '../../../../lib/shared/front/contours/schemas.ts'
import { swatch }    from '../../../../lib/shared/identity/palette.ts'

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
 * One contour's path, in the stroke `inkAt` gives it, so the shallowest stands
 * out from the paler lines beneath it in both schemes.
 */
const line = (d: string, index: number): VNode => {
  const ink = contours.inkAt(index)
  return h('path', {
    d                : d,
    fill             : 'none',
    opacity          : ink.opacity.toFixed(3),
    stroke           : swatch(ink.stroke),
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
        viewBox             : `0 0 ${DEPTHS.span} ${DEPTHS.height}`
      }, contours.contoursAt(0, 0).map(line))
    ])
  }
})

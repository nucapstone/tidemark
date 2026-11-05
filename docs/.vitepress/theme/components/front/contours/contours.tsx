import { useDriven }                        from '@tidemark/kit/motion'
import { tv }                               from 'tailwind-variants/lite'
import { type VNode, defineComponent, ref } from 'vue'

import { opacityOf } from '../../../../lib/shared/drawing/paint.ts'
import * as contours from '../../../../lib/shared/front/contours/contours.ts'
import { DEPTHS }    from '../../../../lib/shared/front/contours/schemas.ts'
import { swatch }    from '../../../../lib/shared/identity/palette.ts'

/**
 * The water's parts, a band fixed along the window's foot as high as the water
 * rises, beneath the front page and passing every pointer through, and the
 * drawing filling it.
 */
const PARTS = tv({
  slots: {
    base : 'pointer-events-none fixed inset-x-0 bottom-0 z-0 h-depths-rise overflow-hidden',
    face : 'block size-full'
  }
})()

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
  return (
    <path
      d={d}
      fill='none'
      opacity={opacityOf(ink.opacity)}
      stroke={swatch(ink.stroke)}
      stroke-linecap='round'
      stroke-width={ink.width}
    />
  )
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

    return (): VNode => (
      <div aria-hidden='true' class={PARTS.base()}>
        <svg
          class={PARTS.face()}
          preserveAspectRatio='none'
          ref={face}
          viewBox={`0 0 ${DEPTHS.span} ${DEPTHS.height}`}
        >
          {contours.contoursAt(0, 0).map(line)}
        </svg>
      </div>
    )
  }
})

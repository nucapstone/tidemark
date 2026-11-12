import { reaching, touching } from '@tidemark/kit/chrome'
import { tv }                 from 'tailwind-variants/lite'
import type { Ref, VNode }    from 'vue'

import type { Frame }                 from '../../../../lib/shared/front/cycle/frame.ts'
import type { Live, Standing }        from '../../../../lib/shared/front/cycle/live.ts'
import { CYCLE_SAID }                 from '../../../../lib/shared/front/cycle/network.ts'
import type { Named }                 from '../../../../lib/shared/front/cycle/plate.ts'
import { type Place, placeOf }        from '../../../../lib/shared/schedule/schedule.ts'
import { type Ring, SCHEDULE }        from '../../../../lib/shared/schedule/schemas.ts'
import { PlateKey, Targets, lightOf } from './plated.tsx'

/**
 * What tells the widget of a place a reader points at or holds with the
 * keyboard's focus, or of letting it go.
 */
interface Pointing {
  focus : (place?: Place) => void
  point : (place?: Place) => void
}

/**
 * The parts of the plate, its cell, which the drawing fills so the coast runs
 * on past the gauges to the cell's own edges and which takes the plate's own
 * shape once the plate stacks over the card, the drawing, on a layer of its
 * own, and a mark the keyboard's focus stops at over each place, which draws
 * nothing and takes no pointer, which reaches the plate itself.
 */
const PARTS = tv({
  slots: {
    drawing : 'block size-full min-h-0 flex-auto overflow-hidden rounded-8 will-change-transform',
    map     : 'relative flex min-h-0 self-stretch max-80:aspect-drawn @max-784:col-span-full @max-784:aspect-drawn',
    target  : 'pointer-events-none fill-none focus-visible:outline-none'
  }
})

/**
 * The place nearest a pointer on the plate, within `spec.touch` of a finger
 * or `spec.reach` of a mouse or a pen, in pixels on the screen.
 */
function nearest(
  event   : MouseEvent,
  frame   : Frame,
  drawing : SVGSVGElement,
  spec    : Ring = SCHEDULE.ring
): Place | undefined {
  const pointer  = new DOMPoint(event.clientX, event.clientY)
  const { x, y } = pointer.matrixTransform(drawing.getScreenCTM()!.inverse())
  return frame.reached([x, y], touching(event) ? spec.touch : spec.reach)
}

/**
 * The plate in its cell, drawn to the cell's edges with the key in its corner.
 * A mouse or a pen points at the place it stands over and lets it go on
 * leaving the plate, while a finger points at the place it taps and lets it
 * go on tapping open water. The keyboard's focus steps through the places from
 * west to east, holding each as a pointer does wherever the browser shows the
 * focus.
 *
 * Args:
 *   live     : What the plate keeps on the page at this moment.
 *   standing : What of the plate's drawing stands still at this moment.
 *   names    : The ids the plate's drawing gives its shore, its fade, and the
 *     box its pen line is kept inside.
 *   drawing  : Where the plate's drawing is held once it is on the page.
 *   pointing : What is told the place a reader points at or focuses, or
 *     nothing.
 */
export function plate(
  live     : Live,
  standing : Standing,
  names    : Named,
  drawing  : Ref<SVGSVGElement | undefined>,
  pointing : Pointing
): VNode {
  const { frame } = live
  const map   = frame.network.plate
  const parts = PARTS()
  const at    = (event: MouseEvent): void => { pointing.point(nearest(event, frame, drawing.value!)) }
  const enter = (event: FocusEvent): void => {
    const target = reaching(event.target, 'station')
    if (target?.matches(':focus-visible')) pointing.focus(placeOf(target.dataset.station!))
  }
  return (
    <div class={parts.map()} style={{ '--tm-aspect': `${map.width} / ${map.height}` }}>
      <svg
        aria-label={CYCLE_SAID}
        class={[parts.drawing(), frame.paint]}
        onClick={(event: MouseEvent) => { if (touching(event)) at(event) }}
        onFocusin={enter}
        onPointerleave={(event: PointerEvent) => { if (!touching(event)) pointing.point() }}
        onPointermove={(event: PointerEvent) => { if (!touching(event)) at(event) }}
        ref={drawing}
        role='group'
        viewBox={`0 0 ${map.width} ${map.height}`}
      >
        <defs innerHTML={standing.defined} />
        <g innerHTML={standing.ground} />
        {lightOf(live, names, standing)}
        <g innerHTML={standing.coast} />
        <g innerHTML={standing.gaps} />
        <g>{live.rings.map(mark => <circle {...mark} />)}</g>
        <g innerHTML={standing.dots} />
        <Targets layout={frame.layout} network={frame.network} target={parts.target()} />
      </svg>
      <PlateKey />
    </div>
  )
}

import { type Ref, type VNode, h } from 'vue'

import type { Frame }          from '../../../../lib/shared/front/cycle/frame.ts'
import { KEY }                 from '../../../../lib/shared/front/cycle/marks.ts'
import { CYCLE_SAID }          from '../../../../lib/shared/front/cycle/network.ts'
import type { Named }          from '../../../../lib/shared/front/cycle/plate.ts'
import type { Place }          from '../../../../lib/shared/schedule/schedule.ts'
import { type Ring, SCHEDULE } from '../../../../lib/shared/schedule/schemas.ts'
import { drawn, markKey }      from '../../../controls/key.ts'

/**
 * The key in the plate's lower right corner, naming each mark the plate draws
 * in the hue its name takes.
 */
const key = (): VNode => markKey('tm-cycle-key', KEY.map(one => ({
  hue  : `tm-cycle-${one.hue}`,
  mark : drawn(one.mark),
  name : one.name
})))

/**
 * Whether a pointer event came from a finger, counting every click that
 * carries no pointer type as one, since Safari before 18.2 sends a tap's click,
 * like a mouse's, as a plain mouse event.
 */
const tapped = (event: MouseEvent): boolean => !('pointerType' in event) || event.pointerType === 'touch'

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
  return frame.reached([x, y], tapped(event) ? spec.touch : spec.reach)
}

/**
 * The plate in its cell, drawn to the cell's edges with the key in its corner.
 * A mouse or a pen points at the place it stands over and lets it go on
 * leaving the plate, while a finger points at the place it taps and lets it
 * go on tapping open water.
 *
 * Args:
 *   frame   : What the plate draws at this moment.
 *   names   : The ids the plate's drawing gives its shore and its fade.
 *   drawing : Where the plate's drawing is held once it is on the page.
 *   point   : What is told the place a reader points at, or nothing.
 */
export function plate(
  frame   : Frame,
  names   : Named,
  drawing : Ref<SVGSVGElement | undefined>,
  point   : (place?: Place) => void
): VNode {
  const map = frame.network.plate
  const at  = (event: MouseEvent): void => { point(nearest(event, frame, drawing.value!)) }
  const shape = { '--tm-cycle-aspect': `${map.width} / ${map.height}` }
  return h('div', { class: 'tm-cycle-map', style: shape }, [
    h('svg', {
      'aria-label'     : CYCLE_SAID,
      'class'          : 'tm-cycle-plate',
      'onClick'        : (event: MouseEvent)   => { if (tapped(event)) at(event) },
      'onPointerleave' : (event: PointerEvent) => { if (!tapped(event)) point() },
      'onPointermove'  : (event: PointerEvent) => { if (!tapped(event)) at(event) },
      'ref'            : drawing,
      'role'           : 'img',
      'viewBox'        : `0 0 ${map.width} ${map.height}`
    }, [
      h('defs', { innerHTML: map.defined(names, frame.layout.shown) }),
      h('g', { innerHTML: map.coast(names) }),
      h('g', { innerHTML: frame.gaps }),
      h('g', { innerHTML: frame.rings }),
      h('g', { innerHTML: frame.dots }),
      h('g', { innerHTML: frame.tallies })
    ]),
    key()
  ])
}

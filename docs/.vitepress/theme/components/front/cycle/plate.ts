import { type Ref, type VNode, h } from 'vue'

import * as svg                from '../../../../lib/shared/drawing/svg.ts'
import type { Frame }          from '../../../../lib/shared/front/cycle/frame.ts'
import { KEY }                 from '../../../../lib/shared/front/cycle/marks.ts'
import { CYCLE_SAID }          from '../../../../lib/shared/front/cycle/network.ts'
import type { Named }          from '../../../../lib/shared/front/cycle/plate.ts'
import { type Place, placeOf } from '../../../../lib/shared/schedule/schedule.ts'
import { type Ring, SCHEDULE } from '../../../../lib/shared/schedule/schemas.ts'
import { drawn, markKey }      from '../../../controls/key.ts'
import { reaching, touching }  from '../../../controls/reaching.ts'

/**
 * What tells the widget of a place a reader points at or holds with the
 * keyboard's focus, or of letting it go.
 */
interface Pointing {
  focus : (place?: Place) => void
  point : (place?: Place) => void
}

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
 * A mark the keyboard's focus stops at over each place, from west to east,
 * named for the place it stands over, which draws nothing of its own, since
 * the plate seats the place it holds.
 */
const targets = (frame: Frame, spec: Ring = SCHEDULE.ring): VNode => h('g', { class: 'tm-cycle-targets' },
  frame.network.eastward.map(place => {
    const [cx, cy] = frame.network.plate.at(place)
    return h('circle', {
      'aria-label'   : place.name,
      'class'        : 'tm-cycle-target',
      'cx'           : svg.fmt(cx),
      'cy'           : svg.fmt(cy),
      'data-station' : place.station,
      'key'          : place.station,
      'r'            : spec.reach * frame.layout.unit,
      'role'         : 'button',
      'tabindex'     : 0
    })
  }))

/**
 * The plate in its cell, drawn to the cell's edges with the key in its corner.
 * A mouse or a pen points at the place it stands over and lets it go on
 * leaving the plate, while a finger points at the place it taps and lets it
 * go on tapping open water. The keyboard's focus steps through the places from
 * west to east, holding each as a pointer does wherever the browser shows the
 * focus.
 *
 * Args:
 *   frame    : What the plate draws at this moment.
 *   names    : The ids the plate's drawing gives its shore, its fade, and the
 *     box its pen line is kept inside.
 *   drawing  : Where the plate's drawing is held once it is on the page.
 *   pointing : What is told the place a reader points at or focuses, or
 *     nothing.
 */
export function plate(
  frame    : Frame,
  names    : Named,
  drawing  : Ref<SVGSVGElement | undefined>,
  pointing : Pointing
): VNode {
  const map   = frame.network.plate
  const at    = (event: MouseEvent): void => { pointing.point(nearest(event, frame, drawing.value!)) }
  const shape = { '--tm-cycle-aspect': `${map.width} / ${map.height}` }
  const enter = (event: FocusEvent): void => {
    const target = reaching(event.target, 'station')
    if (target?.matches(':focus-visible')) pointing.focus(placeOf(target.dataset.station!))
  }
  return h('div', { class: 'tm-cycle-map', style: shape }, [
    h('svg', {
      'aria-label'     : CYCLE_SAID,
      'class'          : 'tm-cycle-plate',
      'onClick'        : (event: MouseEvent)   => { if (touching(event)) at(event) },
      'onFocusin'      : enter,
      'onPointerleave' : (event: PointerEvent) => { if (!touching(event)) pointing.point() },
      'onPointermove'  : (event: PointerEvent) => { if (!touching(event)) at(event) },
      'ref'            : drawing,
      'role'           : 'group',
      'viewBox'        : `0 0 ${map.width} ${map.height}`
    }, [
      h('defs', { innerHTML: map.defined(names, frame.layout.shown) }),
      h('g', { innerHTML: map.coast(names) }),
      h('g', { innerHTML: frame.gaps }),
      h('g', { innerHTML: frame.rings }),
      h('g', { innerHTML: frame.dots }),
      h('g', { innerHTML: frame.tallies }),
      targets(frame)
    ]),
    key()
  ])
}

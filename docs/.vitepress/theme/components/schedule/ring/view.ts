import { type ComputedRef, computed } from 'vue'

import * as svg                from '../../../../lib/shared/drawing/svg.ts'
import { DURATIONS }           from '../../../../lib/shared/drawing/timing.ts'
import { PLATE }               from '../../../../lib/shared/schedule/ring.ts'
import { type Ring, SCHEDULE } from '../../../../lib/shared/schedule/schemas.ts'
import { useSettled }          from '../../../controls/motion.ts'

/**
 * Where a reader sees the plate from, meaning how many times nearer than the
 * whole plate as `k`, and the point of the plate set in its middle.
 */
export interface View {
  cx : number
  cy : number
  k  : number
}

/**
 * The whole plate, seen as it is drawn.
 */
export const HOME: View = { cx: PLATE.width / 2, cy: PLATE.height / 2, k: 1 }

/**
 * Where a point of the plate stands once the plate is seen from `view`.
 */
export const mapped = ({ cx, cy, k }: View, [x, y]: svg.Point): svg.Point =>
  [(x - cx) * k + PLATE.width / 2, (y - cy) * k + PLATE.height / 2]

/**
 * The view setting `at` in the middle of the plate `spec.zoom` times nearer,
 * held back from each edge of the coast the plate draws as far as the coast
 * still fills the view, which a place near the plate's own edge reaches past.
 */
export function viewOf([x, y]: svg.Point, spec: Ring = SCHEDULE.ring): View {
  const [left, top, across, down] = PLATE.ground
  const wide = PLATE.width / (2 * spec.zoom)
  const tall = PLATE.height / (2 * spec.zoom)
  return {
    cx : svg.clamp(x, left + wide, left + across - wide),
    cy : svg.clamp(y, top + tall, top + down - tall),
    k  : spec.zoom
  }
}

/**
 * The transform that lays the plate's ground as `view` sees it.
 */
export function zoomed(view: View): string {
  const [x, y] = mapped(view, [0, 0])
  return `translate(${svg.fixed(x, 2)} ${svg.fixed(y, 2)}) scale(${svg.fixed(view.k, 4)})`
}

/**
 * A view that glides to `target` each time it changes, over the site's zoom
 * duration and along its glide.
 */
export function useView(target: () => View): ComputedRef<View> {
  const seen = useSettled(() => [target().cx, target().cy, target().k], () => true, DURATIONS.zoom)
  return computed(() => {
    const [cx = HOME.cx, cy = HOME.cy, k = HOME.k] = seen.value
    return { cx, cy, k }
  })
}

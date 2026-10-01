import { type Ref, type VNode, h } from 'vue'

import { PLATE }               from '../../../../lib/shared/schedule/ring.ts'
import { type Ring, SCHEDULE } from '../../../../lib/shared/schedule/schemas.ts'
import * as schedule           from '../../../../lib/shared/schedule/schedule.ts'
import * as svg                from '../../../../lib/shared/svg.ts'

/**
 * What a view of the ring map writes back as the pointer moves, meaning the
 * place under it as `hover` and the place pressed as `pick`.
 */
type Pointed = (event: 'hover' | 'pick', key?: string) => void

/**
 * Where each place stands on the plate, under its key.
 */
export const AT = new Map(schedule.PLACES.map(place => [place.station, PLATE.place(place)]))

/**
 * The place nearest a pointer on the plate, within `spec.touch` of a finger
 * or `spec.reach` of a mouse or a pen, or nothing where no place stands that
 * near.
 *
 * Args:
 *   event : Where the pointer stands, in the window.
 *   plate : The plate as the page lays it out.
 *   spec  : How far a finger and a mouse each reach.
 */
function nearest(event: MouseEvent, plate: SVGSVGElement, spec: Ring = SCHEDULE.ring): string | undefined {
  const box    = plate.getBoundingClientRect()
  const scale  = PLATE.width / box.width
  const at     = [(event.clientX - box.left) * scale, (event.clientY - box.top) * scale] as const
  const within = touching(event) ? spec.touch : spec.reach
  return schedule.PLACES
    .map(place => ({ apart: svg.distance(AT.get(place.station)!, at), station: place.station }))
    .filter(one => one.apart <= within)
    .toSorted((one, other) => one.apart - other.apart)[0]?.station
}

/**
 * Whether a finger rather than a mouse or a pen made a pointer event.
 */
const touching = (event: MouseEvent): boolean => 'pointerType' in event && event.pointerType === 'touch'

/**
 * A place's title set beside its dot and ringed, with `under` set on a line
 * beneath the title where a view gives one, both on the dot's right where the
 * longer of the two lines fits inside the plate there and on its left
 * otherwise.
 *
 * Args:
 *   mark    : The class the tag takes, which tells a preview from a hover.
 *   station : The place to name.
 *   under   : What the line beneath the title reads.
 *   spec    : How far off its dot a title sits, how wide each of its letters
 *     runs, and how far beneath it the second line stands.
 */
export function nameTag(mark: string, station: string, under?: string, spec: Ring = SCHEDULE.ring): VNode {
  const [x, y]    = AT.get(station)!
  const { title } = schedule.placeOf(station)
  const letters   = Math.max(title.length, under?.length ?? 0)
  const right     = x + spec.named + letters * spec.glyph <= PLATE.width
  const beside    = {
    'text-anchor' : right ? 'start' : 'end',
    'x'           : svg.fmt(right ? x + spec.named : x - spec.named)
  }
  const second = under === undefined
    ? null
    : h('text', { ...beside, class: 'tm-ring-under', y: svg.fmt(y + 4 + spec.line) }, under)
  return h('g', { class: mark }, [
    h('circle', { cx: svg.fmt(x), cy: svg.fmt(y), r: spec.halo }),
    h('text', { ...beside, y: svg.fmt(y + 4) }, title),
    second
  ])
}

/**
 * The handlers a view of the ring map lays on its plate, naming the place a
 * mouse or a pen stands over as `hover`, though never one under a finger,
 * which presses as it points, and writing the place nearest a press as
 * `pick`.
 *
 * Args:
 *   plate : The plate as the page lays it out, once it is mounted.
 *   emit  : Where the view writes what the pointer reaches.
 */
export function pointedAt(
  plate : Ref<SVGSVGElement | undefined>,
  emit  : Pointed
): Record<string, (event: MouseEvent) => void> {
  return {
    onPointerleave : () => { emit('hover') },
    onPointermove  : event => { emit('hover', touching(event) ? undefined : nearest(event, plate.value!)) },
    onClick        : event => {
      const key = nearest(event, plate.value!)
      if (key) emit('pick', key)
    }
  }
}

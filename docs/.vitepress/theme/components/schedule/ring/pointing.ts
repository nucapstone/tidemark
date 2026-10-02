import { type Ref, type VNode, h } from 'vue'

import { PLATE }               from '../../../../lib/shared/schedule/ring.ts'
import { type Ring, SCHEDULE } from '../../../../lib/shared/schedule/schemas.ts'
import * as schedule           from '../../../../lib/shared/schedule/schedule.ts'
import * as svg                from '../../../../lib/shared/svg.ts'
import { type View, mapped }   from './view.ts'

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
 * The place nearest a pointer on the plate as `view` sees it, within
 * `spec.touch` of a finger or `spec.reach` of a mouse or a pen, or nothing
 * where no place stands that near.
 *
 * Args:
 *   event : Where the pointer stands, in the window.
 *   plate : The plate as the page lays it out.
 *   view  : Where the plate is seen from.
 *   spec  : How far a finger and a mouse each reach.
 */
function nearest(event: MouseEvent, plate: SVGSVGElement, view: View, spec: Ring = SCHEDULE.ring): string | undefined {
  const box    = plate.getBoundingClientRect()
  const scale  = PLATE.width / box.width
  const at     = [(event.clientX - box.left) * scale, (event.clientY - box.top) * scale] as const
  const within = touching(event) ? spec.touch : spec.reach
  return schedule.PLACES
    .map(place => ({ apart: svg.distance(mapped(view, AT.get(place.station)!), at), station: place.station }))
    .filter(one => one.apart <= within)
    .toSorted((one, other) => one.apart - other.apart)[0]?.station
}

/**
 * Whether a finger rather than a mouse or a pen made a pointer event.
 */
const touching = (event: MouseEvent): boolean => 'pointerType' in event && event.pointerType === 'touch'

/**
 * The ring around a place the pointer or the menu reaches, at its place in
 * `view`, which the class `mark` sets apart as a preview or a hover.
 */
export function halo(mark: string, station: string, view: View, spec: Ring = SCHEDULE.ring): VNode {
  const [x, y] = mapped(view, AT.get(station)!)
  return h('circle', { class: ['tm-ring-halo', mark], cx: svg.fmt(x), cy: svg.fmt(y), key: station, r: spec.halo })
}

/**
 * Where a card over the plate stands, as the share of the plate's width and
 * height `at` lies across and down, which the card's sheet places it by.
 */
export const cardAt = ([x, y]: svg.Point): Record<string, string> => ({
  '--tm-ring-x': `${svg.fixed(x / PLATE.width * 100, 2)}%`,
  '--tm-ring-y': `${svg.fixed(y / PLATE.height * 100, 2)}%`
})

/**
 * A card naming a place beside its dot as `view` shows it, with `under` on a
 * line beneath the title where one is given. The card sits on the side of the
 * dot with more of the plate, capped to the width that side leaves so a long
 * title wraps, and shifts below the dot near the plate's top and above it near
 * the bottom.
 *
 * Args:
 *   mark    : The class the card takes, which tells a preview from a hover.
 *   station : The place to name.
 *   view    : Where the plate is seen from.
 *   under   : What the line beneath the title reads.
 */
export function nameTag(mark: string, station: string, view: View, under?: string): VNode {
  const at     = mapped(view, AT.get(station)!)
  const across = at[0] / PLATE.width
  const down   = at[1] / PLATE.height
  return h('div', {
    'aria-hidden' : 'true',
    'class'       : ['tm-ring-tag', mark, across < 0.5 ? 'tm-ring-tag-right' : 'tm-ring-tag-left', {
      'tm-ring-tag-high' : down > 0.85,
      'tm-ring-tag-low'  : down < 0.15
    }],
    'key'         : station,
    'style'       : cardAt(at)
  }, [
    h('span', { class: 'tm-ring-tag-title' }, schedule.placeOf(station).title),
    under === undefined ? null : h('span', { class: 'tm-caps tm-ring-under' }, under)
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
 *   view  : Where the plate is seen from at the moment the pointer moves.
 */
export function pointedAt(
  plate : Ref<SVGSVGElement | undefined>,
  emit  : Pointed,
  view  : () => View
): Record<string, (event: MouseEvent) => void> {
  return {
    onPointerleave : () => { emit('hover') },
    onPointermove  : event => { emit('hover', touching(event) ? undefined : nearest(event, plate.value!, view())) },
    onClick        : event => {
      const key = nearest(event, plate.value!, view())
      if (key) emit('pick', key)
    }
  }
}

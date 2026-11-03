import { touching }        from '@tidemark/kit/chrome'
import * as svg            from '@tidemark/kit/drawing'
import { tv }              from 'tailwind-variants/lite'
import type { Ref, VNode } from 'vue'

import { PLATE }               from '../../../../lib/shared/schedule/ring.ts'
import { type Ring, SCHEDULE } from '../../../../lib/shared/schedule/schemas.ts'
import * as schedule           from '../../../../lib/shared/schedule/schedule.ts'
import { type View, mapped }   from './view.ts'

/**
 * What a view of the ring map writes back as the pointer moves, meaning the
 * place under it as `hover` and the place pressed as `pick`.
 */
type Pointed = (event: 'hover' | 'pick', key?: string) => void

/**
 * How a place the pointer or the menu reaches is set apart, a preview in
 * dashes and a hover drawn plain.
 */
export type Reached = 'ghost' | 'hover'

/**
 * The parts naming a place the pointer or the menu reaches. Its ring on the
 * plate fades in, dashed for a preview, and a hover is ringed on the network
 * view alone, where no dot grows under the pointer. Its card over the plate
 * sets the place's title in the display face over its passes per cycle on the
 * page's own ground, so the words show against the half swaths, bordered in
 * dashes for a preview, and fading in. A card naming how far a pass runs from
 * the place stands in a tighter frame, its words in the hue of a covering pass
 * or the quiet gray of one in the gap.
 */
export const TAGS = tv({
  slots: {
    halo  : 'pointer-events-none pen-ink stroke-1.25 motion-safe:animate-rises-hover',
    tag   : [
      'pointer-events-none absolute z-1 box-border grid gap-2 rounded-6 border border-rule bg-page shadow-tagged',
      'motion-safe:animate-rises-hover'
    ],
    title : 'font-title text-14.72/1.2 text-balance text-ink',
    under : 'tm-caps'
  },

  variants: {
    gap     : { false: { under: 'text-apricot-text' }, true: { under: 'text-quiet' } },
    kind    : { distance: { tag: 'px-7 pt-3 pb-4' }, name: { tag: 'px-9 pt-5 pb-6' } },
    reached : { ghost: { halo: 'dash-gap', tag: 'border-dashed' }, hover: {} },
    zoomed  : { true: {} }
  },

  compoundVariants : [{ class: { halo: 'hidden' }, reached: 'hover', zoomed: true }],
  defaultVariants  : { gap: false }
})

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
 * The ring around a place the pointer or the menu reaches, at its place in
 * `view`, set apart as a preview or a hover by how it was `reached`, and
 * hidden on a hover while the plate is `zoomed` in on a picked place.
 */
export function halo(reached: Reached, station: string, view: View, zoomed: boolean, spec: Ring = SCHEDULE.ring): VNode {
  const [x, y] = mapped(view, AT.get(station)!)
  return (
    <circle
      class={TAGS({ reached, zoomed }).halo()}
      cx={svg.fmt(x)}
      cy={svg.fmt(y)}
      data-reached={reached}
      key={station}
      r={spec.halo}
    />
  )
}

/**
 * Where a card over the plate stands beside the point `at`, at the height of
 * the point, its near edge 14 pixels off the point on the side `right` names,
 * and as wide as the plate leaves on that side 8 pixels short of its edge,
 * short of the inset and the marks of the network's key as well where the
 * card stands right of a point on the network view, which `keyed` names. A
 * card near the plate's top drops below the point, and one near its foot
 * stands above it.
 */
export function cardAt([x, y]: svg.Point, right: boolean, keyed = false): Record<string, string> {
  const across = svg.percent(x / PLATE.width)
  const down   = y / PLATE.height
  const key    = keyed ? ' - var(--tm-ring-key) - var(--tm-key-mark) - var(--tm-space-12)' : ''
  return {
    top       : svg.percent(down),
    transform : down > 0.85
      ? 'translateY(calc(var(--tm-space-10) - 100%))'
      : down < 0.15 ? 'translateY(calc(-1 * var(--tm-space-10)))' : 'translateY(-50%)',
    ...right
      ? { left: `calc(${across} + var(--tm-space-14))`, maxWidth: `calc(100% - ${across} - var(--tm-space-22)${key})` }
      : { maxWidth: `calc(${across} - var(--tm-space-22))`, right: `calc(100% - ${across} + var(--tm-space-14))` }
  }
}

/**
 * A card naming a place beside its dot as `view` shows it, with `under` on a
 * line beneath the title where one is given, which the network view gives.
 * The card sits on the side of the dot with more of the plate, capped to the
 * width that side leaves so a long title wraps, and shifts below the dot near
 * the plate's top and above it near the bottom.
 *
 * Args:
 *   reached : How the place was reached, which tells a preview from a hover.
 *   station : The place to name.
 *   view    : Where the plate is seen from.
 *   under   : What the line beneath the title reads.
 */
export function nameTag(reached: Reached, station: string, view: View, under?: string): VNode {
  const at    = mapped(view, AT.get(station)!)
  const right = at[0] / PLATE.width < 0.5
  const parts = TAGS({ kind: 'name', reached })
  return (
    <div aria-hidden='true' class={parts.tag()} data-reached={reached} data-side={right ? 'right' : 'left'} data-tag='' key={station} style={cardAt(at, right, under !== undefined)}>
      <span class={parts.title()}>{schedule.placeOf(station).title}</span>
      {under === undefined ? null : <span class={parts.under()}>{under}</span>}
    </div>
  )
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

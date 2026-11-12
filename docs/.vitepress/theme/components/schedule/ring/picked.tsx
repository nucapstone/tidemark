import * as svg       from '@tidemark/kit/drawing'
import { tv }         from 'tailwind-variants/lite'
import type { VNode } from 'vue'

import { markAt }              from '../../../../lib/shared/gauges/map/pins.ts'
import { footOf }              from '../../../../lib/shared/schedule/passes.ts'
import { PLATE }               from '../../../../lib/shared/schedule/ring.ts'
import { type Ring, SCHEDULE } from '../../../../lib/shared/schedule/schemas.ts'
import * as schedule           from '../../../../lib/shared/schedule/schedule.ts'
import { AT, TAGS, cardAt }    from './pointing.tsx'
import { type View, mapped }   from './view.ts'

/**
 * The place the ring map has picked, the pass a reader points at in its list,
 * and whether the map is shrinking the place back into the whole network.
 */
export interface Held {
  picked    : schedule.Place
  focused?  : number
  leaving?  : boolean
}

/**
 * The names the plate's own definitions go under, which are unique on the
 * page, meaning the hatch the gap is filled with and the circle each lit track
 * is clipped to inside the ring.
 */
export interface Named {
  hatch  : string
  inside : string
}

/**
 * The parts the map draws around a picked place. The ring and the place's pin
 * grow from the place when it is picked and shrink back into it before it
 * closes, the band between the edges of each half swath washed in Apricot and
 * the gap inside it hatched. Every pass near the place lights its track, faint
 * across the plate and bold inside the ring, drawing itself on there, Apricot
 * for a pass covering the place and the muted gray in dashes for one leaving
 * it in the gap, each with a dot at the foot of its track. While a reader
 * points at a pass, every other track and every foot sets back, the track
 * pointed at thickens inside the ring, and a dashed line reaches from the
 * place to its foot. The span the ring covers is named over it in small
 * capitals haloed in the water. Each part but the ring fades out quickly as
 * the place closes.
 */
const PARTS = tv({
  slots: {
    band  : 'veil-apricot-shown/9',
    edge  : 'fill-none stroked-apricot-shown/45 unscaled',
    end   : 'stroke-raised stroke-1.5',
    foot  : 'stroke-raised stroke-1.5 motion-safe:animate-rises-fill motion-safe:transition-opacity motion-safe:duration-fade',
    grow  : 'origin-center transform-fill',
    hatch : 'stroked-muted-shown/55 stroke-0.75',
    hole  : 'stroked-muted-shown/70 unscaled',
    in    : 'unscaled',
    lit   : 'motion-safe:animate-rises motion-safe:transition-opacity motion-safe:duration-fade',
    out   : 'stroke-1 unscaled',
    line  : 'pen-ink stroke-1.25 dash-guide',
    reach : 'pointer-events-none',
    span  : [
      'fill-apricot-text stroke-water stroke-3 font-numerals text-9.5 tracking-0.08 uppercase',
      'motion-safe:animate-rises'
    ]
  },

  variants: {
    covers: {
      false : { end: 'fill-muted-shown', foot: 'fill-muted-shown', in: 'stroke-muted-shown dash-unknown', out: 'stroked-muted-shown/50 dash-gapped' },
      true  : { end: 'fill-apricot-shown', foot: 'fill-apricot-shown', in: 'stroke-apricot-shown dash-whole motion-safe:animate-ring-draws', out: 'stroked-apricot-shown/32' }
    },

    dim     : { true: { foot: 'opacity-18', lit: 'opacity-18' } },
    hot     : { false: {}, true: { in: 'stroke-2.75' } },
    leaving : {
      false : { grow: 'motion-safe:animate-ring-grows' },
      true  : {
        foot  : 'opacity-0 motion-safe:ease-in',
        grow  : 'motion-safe:animate-ring-folds',
        lit   : 'opacity-0 motion-safe:ease-in',
        reach : 'opacity-0 motion-safe:transition-opacity motion-safe:duration-fade motion-safe:ease-in',
        span  : 'opacity-0 motion-safe:transition-opacity motion-safe:duration-fade motion-safe:ease-in'
      }
    }
  },

  compoundVariants: [
    { class: { in: 'stroke-2' }, covers: true, hot: false },
    { class: { in: 'stroke-1.75' }, covers: false, hot: false }
  ],
  defaultVariants: { hot: false }
})

/**
 * The definitions the ring is drawn with, meaning the hatch the gap is filled
 * with and the circle inside the ring each lit track is clipped to.
 */
export function defined(held: Held, names: Named): VNode {
  const [x, y] = AT.get(held.picked.station)!
  return (
    <defs>
      <pattern height={5} id={names.hatch} patternTransform='rotate(45)' patternUnits='userSpaceOnUse' width={5}>
        <line class={PARTS().hatch()} x1={0} x2={0} y1={0} y2={5} />
      </pattern>
      <clipPath id={names.inside}>
        <circle cx={svg.fmt(x)} cy={svg.fmt(y)} r={svg.fmt(PLATE.reach(held.picked.latitude, schedule.SWATH.outer))} />
      </clipPath>
    </defs>
  )
}

/**
 * The dot where each track near the picked place runs nearest it, at its
 * place in `view`.
 */
export const feet = (held: Held, view: View, spec: Ring = SCHEDULE.ring): VNode[] => held.picked.sides.map(side => {
  const [x, y] = mapped(view, footOf(AT.get(held.picked.station)!, PLATE.tracks.get(side.pass_number)!))
  const covers = schedule.covering(side)
  return (
    <circle
      class={PARTS({ covers, dim: held.focused !== undefined && !held.leaving, leaving: held.leaving }).foot()}
      cx={svg.fmt(x)}
      cy={svg.fmt(y)}
      key={`${held.picked.station}-${side.pass_number}-foot`}
      r={spec.foot}
    />
  )
})

/**
 * The tracks of the passes near the picked place, each drawn faint across the
 * plate and bold inside the ring, the ones covering it solid and the ones
 * leaving it in the gap dashed.
 */
export const lit = (held: Held, inside: string): VNode[] => held.picked.sides.map(side => {
  const number = side.pass_number
  const drawn  = svg.trail(PLATE.tracks.get(number)!)
  const covers = schedule.covering(side)
  const hot    = held.focused === number
  const parts  = PARTS({ covers, dim: held.focused !== undefined && !hot && !held.leaving, hot, leaving: held.leaving })
  return (
    <g class={parts.lit()} data-covers={covers ? 'cover' : 'gap'} data-hot={svg.flag(hot)} data-pass={number} key={`${held.picked.station}-${number}`}>
      <path class={parts.out()} d={drawn} fill='none' />
      <path class={parts.in()} clip-path={`url(#${inside})`} d={drawn} fill='none' pathLength={covers ? 1 : undefined} />
    </g>
  )
})

/**
 * The picked place's pin at its place in `view`, which grows from nothing each
 * time a place is picked.
 */
export function pinned(held: Held, view: View): VNode {
  const { kind, station } = held.picked
  return (
    <g transform={`translate(${svg.xy(mapped(view, AT.get(station)!))})`}>
      <g class={PARTS({ leaving: held.leaving }).grow()} innerHTML={markAt(kind, [0, 0])} key={station} />
    </g>
  )
}

/**
 * The pass a reader points at in the list, beside where the picked place and
 * the nearest point of that pass's track stand in `view`, or nothing while no
 * pass is pointed at.
 */
function pointed(held: Held, view: View): { at: svg.Point, foot: svg.Point, side: schedule.Side } | undefined {
  const side = held.picked.sides.find(one => one.pass_number === held.focused)
  if (!side) return undefined
  const from = AT.get(held.picked.station)!
  return { at: mapped(view, from), foot: mapped(view, footOf(from, PLATE.tracks.get(side.pass_number)!)), side }
}

/**
 * A card naming how far the track of the pass a reader points at runs from the
 * picked place, beside the dot where the track runs nearest the place, on the
 * side away from the place, or nothing while no pass is pointed at.
 */
export function distance(held: Held, view: View): VNode | null {
  const line = pointed(held, view)
  if (!line) return null
  const parts = TAGS({ gap: !schedule.covering(line.side), kind: 'distance' })
  return (
    <div aria-hidden='true' class={parts.tag()} data-distance='' data-gap={svg.flag(!schedule.covering(line.side))} style={cardAt(line.foot, line.foot[0] >= line.at[0])}>
      <span class={parts.under()}>{`${schedule.kilometers(line.side)} km`}</span>
    </div>
  )
}

/**
 * The line from the picked place to the track of the pass a reader points at,
 * ending on a dot, at their places in `view`, or nothing while no pass is
 * pointed at.
 */
export function reach(held: Held, view: View, spec: Ring = SCHEDULE.ring): VNode | null {
  const line = pointed(held, view)
  if (!line) return null
  const covers = schedule.covering(line.side)
  const parts  = PARTS({ covers, leaving: held.leaving })
  return (
    <g class={parts.reach()} data-reach={covers ? 'cover' : 'gap'}>
      <path class={parts.line()} d={svg.trail([line.at, line.foot])} />
      <circle class={parts.end()} cx={svg.fmt(line.foot[0])} cy={svg.fmt(line.foot[1])} r={spec.foot} />
    </g>
  )
}

/**
 * The ring around the picked place, the band between the edges of each half
 * swath tinted and the gap inside it hatched, drawn about the origin and
 * carried to the place, where it grows from the place each time one is picked.
 */
export function ring(hatch: string, held: Held): VNode {
  const { latitude, station } = held.picked
  const outer                 = PLATE.reach(latitude, schedule.SWATH.outer)
  const inner                 = PLATE.reach(latitude, schedule.SWATH.inner)
  const parts                 = PARTS({ leaving: held.leaving })
  return (
    <g data-ring='' key={station} transform={`translate(${svg.xy(AT.get(station)!)})`}>
      <g class={parts.grow()}>
        <path class={parts.band()} d={`${round(outer)} ${round(inner)}`} fill-rule='evenodd' />
        <circle class={parts.edge()} r={svg.fmt(outer)} />
        <circle class={parts.hole()} fill={`url(#${hatch})`} r={svg.fmt(inner)} />
      </g>
    </g>
  )
}

/**
 * A circle about the origin as a closed path, which an even-odd fill cuts out
 * of a larger one.
 */
const round = (radius: number): string => {
  const r = svg.fmt(radius)
  return `M${svg.fmt(-radius)} 0a${r} ${r} 0 1 0 ${svg.fmt(2 * radius)} 0`
       + `a${r} ${r} 0 1 0 ${svg.fmt(-2 * radius)} 0Z`
}

/**
 * The span the ring covers, named `spec.span` above the ring as `view` sees it
 * and centered on the place.
 */
export function span(held: Held, view: View, spec: Ring = SCHEDULE.ring): VNode {
  const [x, y] = mapped(view, AT.get(held.picked.station)!)
  const outer  = PLATE.reach(held.picked.latitude, schedule.SWATH.outer) * view.k
  return (
    <text
      class={PARTS({ leaving: held.leaving }).span()}
      data-span=''
      paint-order='stroke'
      stroke-linejoin='round'
      text-anchor='middle'
      x={svg.fmt(x)}
      y={svg.fmt(y - outer - spec.span)}
    >
      {schedule.SPAN}
    </text>
  )
}

import { type VNode, h } from 'vue'

import * as coast              from '../../../../lib/shared/gauges/coast.ts'
import { PLATE, footOf }       from '../../../../lib/shared/schedule/ring.ts'
import { type Ring, SCHEDULE } from '../../../../lib/shared/schedule/schemas.ts'
import * as schedule           from '../../../../lib/shared/schedule/schedule.ts'
import * as svg                from '../../../../lib/shared/svg.ts'
import { AT, cardAt }          from './pointing.ts'
import { type View, mapped }   from './view.ts'

/**
 * The place the ring map has picked and the pass a reader points at in its
 * list.
 */
export interface Held {
  picked   : schedule.Place
  focused? : number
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
 * The span each half swath covers, as the ring's label names it.
 */
export const SPAN = `${schedule.SWATH.inner / 1000} to ${schedule.SWATH.outer / 1000} km`

/**
 * The definitions the ring is drawn with, meaning the hatch the gap is filled
 * with and the circle inside the ring each lit track is clipped to.
 */
export function defined(held: Held, names: Named): VNode {
  const [x, y] = AT.get(held.picked.station)!
  return h('defs', {}, [
    h('pattern', {
      height           : 5,
      id               : names.hatch,
      patternTransform : 'rotate(45)',
      patternUnits     : 'userSpaceOnUse',
      width            : 5
    }, [h('line', { class: 'tm-ring-hatch', x1: 0, x2: 0, y1: 0, y2: 5 })]),
    h('clipPath', { id: names.inside }, [
      h('circle', {
        cx : svg.fmt(x),
        cy : svg.fmt(y),
        r  : svg.fmt(PLATE.reach(held.picked.latitude, schedule.SWATH.outer))
      })
    ])
  ])
}

/**
 * The dot where each track near the picked place runs nearest it, at its
 * place in `view`.
 */
export const feet = (held: Held, view: View, spec: Ring = SCHEDULE.ring): VNode[] => held.picked.sides.map(side => {
  const [x, y] = mapped(view, footOf(AT.get(held.picked.station)!, PLATE.tracks.get(side.pass_number)!))
  return h('circle', {
    class : ['tm-ring-foot', schedule.covering(side) ? 'tm-ring-cover' : 'tm-ring-gap'],
    cx    : svg.fmt(x),
    cy    : svg.fmt(y),
    key   : `${held.picked.station}-${side.pass_number}-foot`,
    r     : spec.foot
  })
})

/**
 * The tracks of the passes near the picked place, each drawn faint across the
 * plate and bold inside the ring, the ones covering it solid and the ones
 * leaving it in the gap dashed.
 */
export const lit = (held: Held, inside: string): VNode[] => held.picked.sides.map(side => {
  const number = side.pass_number
  const drawn  = svg.trail(PLATE.tracks.get(number)!)
  return h('g', {
    'class'     : ['tm-ring-lit', schedule.covering(side) ? 'tm-ring-cover' : 'tm-ring-gap', {
      'tm-ring-hot': held.focused === number
    }],
    'data-pass' : number,
    'key'       : `${held.picked.station}-${number}`
  }, [
    h('path', { class: 'tm-ring-out', d: drawn }),
    h('path', {
      'class'      : 'tm-ring-in',
      'clip-path'  : `url(#${inside})`,
      'd'          : drawn,
      'pathLength' : schedule.covering(side) ? 1 : undefined
    })
  ])
})

/**
 * The picked place's pin at its place in `view`, which grows from nothing each
 * time a place is picked.
 */
export function pinned(held: Held, view: View): VNode {
  const { kind, station } = held.picked
  return h('g', { class: 'tm-ring-pin', transform: `translate(${svg.xy(mapped(view, AT.get(station)!))})` }, [
    h('g', { class: 'tm-ring-grow', innerHTML: coast.markAt(kind, [0, 0]), key: station })
  ])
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
  return h('div', {
    'aria-hidden' : 'true',
    'class'       : ['tm-ring-tag', 'tm-ring-distance', line.foot[0] < line.at[0] ? 'tm-ring-tag-left' : 'tm-ring-tag-right', {
      'tm-ring-gap': !schedule.covering(line.side)
    }],
    'style'       : cardAt(line.foot)
  }, [h('span', { class: 'tm-caps' }, `${schedule.kilometers(line.side)} km`)])
}

/**
 * The line from the picked place to the track of the pass a reader points at,
 * ending on a dot, at their places in `view`, or nothing while no pass is
 * pointed at.
 */
export function reach(held: Held, view: View, spec: Ring = SCHEDULE.ring): VNode | null {
  const line = pointed(held, view)
  if (!line) return null
  return h('g', { class: ['tm-ring-reach', { 'tm-ring-gap': !schedule.covering(line.side) }] }, [
    h('path', { d: svg.trail([line.at, line.foot]) }),
    h('circle', { cx: svg.fmt(line.foot[0]), cy: svg.fmt(line.foot[1]), r: spec.foot })
  ])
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
  return h('g', { class: 'tm-ring-ring', key: station, transform: `translate(${svg.xy(AT.get(station)!)})` }, [
    h('g', { class: 'tm-ring-grow' }, [
      h('path', { 'class': 'tm-ring-band', 'd': `${round(outer)} ${round(inner)}`, 'fill-rule': 'evenodd' }),
      h('circle', { class: 'tm-ring-edge', r: svg.fmt(outer) }),
      h('circle', { class: 'tm-ring-hole', fill: `url(#${hatch})`, r: svg.fmt(inner) })
    ])
  ])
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
  return h('text', {
    'class'       : 'tm-ring-span',
    'text-anchor' : 'middle',
    'x'           : svg.fmt(x),
    'y'           : svg.fmt(y - outer - spec.span)
  }, SPAN)
}

import { type PropType, type VNode, defineComponent, h, ref, useId } from 'vue'

import * as coast              from '../../../../lib/shared/gauges/coast.ts'
import { footOf, ringPlate }   from '../../../../lib/shared/schedule/ring.ts'
import { type Ring, SCHEDULE } from '../../../../lib/shared/schedule/schemas.ts'
import * as svg                from '../../../../lib/shared/svg.ts'
import * as schedule           from '../../../../lib/shared/schedule/schedule.ts'

/**
 * What the ring map shows at a moment, meaning the place picked, the pass a
 * reader points at in the list, the place under the pointer on the map, and
 * the place the menu previews.
 */
export interface Held {
  picked     : schedule.Place
  focused?   : number
  hovered?   : string
  previewed? : string
}

/**
 * The names the map's own definitions go under, which are unique on the page,
 * meaning the hatch the gap is filled with and the circle each lit track is
 * clipped to inside the ring.
 */
interface Named {
  hatch  : string
  inside : string
}

/**
 * The plate every ring map draws on.
 */
const PLATE = ringPlate()
/**
 * The span each half swath covers, as the ring's label names it.
 */
const SPAN  = `${schedule.SWATH.inner / 1000} to ${schedule.SWATH.outer / 1000} km`
/**
 * Where each place stands on the plate, under its key.
 */
const AT    = new Map(schedule.PLACES.map(place => [place.station, PLATE.place(place)]))
/**
 * Every pass's ground track, faint, as one path.
 */
const FAINT = [...PLATE.tracks.values()].map(track => svg.trail(track)).join(' ')

/**
 * The definitions the plate draws with, meaning the hatch the gap is filled
 * with and the circle inside the ring each lit track is clipped to.
 */
function defined(held: Held, names: Named): VNode {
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
 * A place's dot, which grows under the pointer and stands hidden beneath the
 * pin of the place picked.
 */
function dot(held: Held, place: schedule.Place, spec: Ring = SCHEDULE.ring): VNode {
  const [x, y] = AT.get(place.station)!
  const near   = place.station === held.hovered
  return h('circle', {
    'class'        : { 'tm-ring-near': near, 'tm-ring-picked': place === held.picked },
    'cx'           : svg.fmt(x),
    'cy'           : svg.fmt(y),
    'data-station' : place.station,
    'r'            : spec.dot
  })
}

/**
 * Everything the plate draws, meaning the sea and the shore, every pass's
 * track faint, the ring about the picked place, the tracks near it lit, the
 * line reaching the track a reader points at, a dot for every place, the
 * picked place's pin, and the name of any place the pointer or the menu
 * reaches.
 */
function layered(held: Held, names: Named): (VNode | null)[] {
  const [x, y] = AT.get(held.picked.station)!
  return [
    defined(held, names),
    h('rect', { class: 'tm-coast-sea', height: PLATE.height, width: PLATE.width }),
    h('path', { 'class': 'tm-coast-land', 'd': PLATE.shore, 'fill-rule': 'evenodd' }),
    h('path', { class: 'tm-ring-faint', d: FAINT }),
    ring(names.hatch, held),
    ...tracks(held, names.inside),
    reach(held, held.picked.sides.find(side => side.pass_number === held.focused)),
    h('g', { class: 'tm-ring-dots' }, schedule.PLACES.map(place => dot(held, place))),
    h('g', {
      class     : 'tm-ring-pin',
      innerHTML : coast.markAt(held.picked.kind, [0, 0]),
      style     : { transform: `translate(${svg.fmt(x)}px, ${svg.fmt(y)}px)` }
    }),
    named(held, 'tm-ring-ghost', held.previewed),
    named(held, 'tm-ring-hover', held.hovered)
  ]
}

/**
 * A place's name set beside its dot and ringed, on the side of the dot with
 * room for the words, or nothing where the place is the one picked or no
 * place is named.
 *
 * Args:
 *   held    : What the map shows, which names the place picked.
 *   mark    : The class the name takes, which tells a preview from a hover.
 *   station : The place to name, if any.
 *   spec    : How far off its dot a name sits, and the room it needs.
 */
function named(
  held    : Held,
  mark    : string,
  station : string | undefined,
  spec    : Ring = SCHEDULE.ring
): VNode | null {
  if (station === undefined || station === held.picked.station) return null
  const [x, y] = AT.get(station)!
  const right  = x < PLATE.width - spec.room
  return h('g', { class: mark }, [
    h('circle', { cx: svg.fmt(x), cy: svg.fmt(y), r: spec.halo }),
    h('text', {
      'text-anchor' : right ? 'start' : 'end',
      'x'           : svg.fmt(right ? x + spec.named : x - spec.named),
      'y'           : svg.fmt(y + 4)
    }, schedule.placeOf(station).name)
  ])
}

/**
 * The line from the picked place to the track of the pass a reader points at,
 * ending on a dot and marked with the distance, or nothing while no pass is
 * pointed at.
 */
function reach(held: Held, side: schedule.Side | undefined, spec: Ring = SCHEDULE.ring): VNode | null {
  if (!side) return null
  const at     = AT.get(held.picked.station)!
  const foot   = footOf(at, PLATE.tracks.get(side.pass_number)!)
  const right  = foot[0] >= at[0]
  const middle = [(at[0] + foot[0]) / 2, (at[1] + foot[1]) / 2] as const
  return h('g', { class: ['tm-ring-reach', { 'tm-ring-gap': !schedule.covering(side) }] }, [
    h('path', { d: svg.trail([at, foot]) }),
    h('circle', { cx: svg.fmt(foot[0]), cy: svg.fmt(foot[1]), r: spec.foot }),
    h('text', {
      'text-anchor' : right ? 'start' : 'end',
      'x'           : svg.fmt(right ? middle[0] + spec.leader : middle[0] - spec.leader),
      'y'           : svg.fmt(middle[1] - spec.leader)
    }, `${schedule.kilometers(side)} km`)
  ])
}

/**
 * The ring around the picked place, the band between the edges of each half
 * swath tinted, the gap inside it hatched, and the span it covers named under
 * it, all drawn about the origin and carried to the place.
 */
function ring(hatch: string, held: Held, spec: Ring = SCHEDULE.ring): VNode {
  const { latitude, station } = held.picked
  const [x, y]                = AT.get(station)!
  const outer                 = PLATE.reach(latitude, schedule.SWATH.outer)
  const inner                 = PLATE.reach(latitude, schedule.SWATH.inner)
  const carried               = { transform: `translate(${svg.fmt(x)}px, ${svg.fmt(y)}px)` }
  return h('g', { class: 'tm-ring-ring', style: carried }, [
    h('path', { 'class': 'tm-ring-band', 'd': `${round(outer)} ${round(inner)}`, 'fill-rule': 'evenodd' }),
    h('circle', { class: 'tm-ring-edge', r: svg.fmt(outer) }),
    h('circle', { class: 'tm-ring-hole', fill: `url(#${hatch})`, r: svg.fmt(inner) }),
    h('text', { 'class': 'tm-ring-span', ...spanAt(x, y, outer, spec) }, SPAN)
  ])
}

/**
 * Where the ring's label stands off the place, `spec.span` beneath the ring
 * where the plate has room below it and above the ring otherwise, and held to
 * the plate's margin where the place sits within half the room a name needs
 * of a side, which the label's words fit inside.
 */
function spanAt(x: number, y: number, outer: number, spec: Ring): Record<'text-anchor' | 'x' | 'y', string> {
  const below = y + outer + spec.span <= PLATE.height - spec.margin
  const dy    = svg.fmt(below ? outer + spec.span : -(outer + spec.span / 2))
  const right = PLATE.width - spec.margin - x
  if (x < spec.room / 2) return { 'text-anchor': 'start', 'x': svg.fmt(spec.margin - x), 'y': dy }
  if (right < spec.room / 2 - spec.margin) return { 'text-anchor': 'end', 'x': svg.fmt(right), 'y': dy }
  return { 'text-anchor': 'middle', 'x': '0', 'y': dy }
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
 * Whether a finger rather than a mouse or a pen made a pointer event.
 */
const touching = (event: MouseEvent): boolean => 'pointerType' in event && event.pointerType === 'touch'

/**
 * The tracks of the passes near the picked place, each drawn faint across the
 * plate and bold inside the ring, the ones covering it solid and the ones
 * leaving it in the gap dashed, with a dot where each track runs nearest it.
 */
function tracks(held: Held, inside: string, spec: Ring = SCHEDULE.ring): VNode[] {
  const at = AT.get(held.picked.station)!
  return held.picked.sides.flatMap(side => {
    const number    = side.pass_number
    const track     = PLATE.tracks.get(number)!
    const drawn     = svg.trail(track)
    const [fx, fy]  = footOf(at, track)
    const kind      = schedule.covering(side) ? 'tm-ring-cover' : 'tm-ring-gap'
    const keyed     = `${held.picked.station}-${number}`
    return [
      h('g', {
        'class'     : ['tm-ring-lit', kind, { 'tm-ring-hot': held.focused === number }],
        'data-pass' : number,
        'key'       : keyed
      }, [
        h('path', { class: 'tm-ring-out', d: drawn }),
        h('path', {
          'class'      : 'tm-ring-in',
          'clip-path'  : `url(#${inside})`,
          'd'          : drawn,
          'pathLength' : schedule.covering(side) ? 1 : undefined
        })
      ]),
      h('circle', {
        class : ['tm-ring-foot', kind],
        cx    : svg.fmt(fx),
        cy    : svg.fmt(fy),
        key   : `${keyed}-foot`,
        r     : spec.foot
      })
    ]
  })
}

/**
 * The coast with the ring the two half swaths cover around the picked place,
 * each pass near it lit, which names a place under the pointer as `hover`
 * and writes a place pressed as `pick`.
 */
export const RingChart = defineComponent({
  emits : ['hover', 'pick'],
  name  : 'RingChart',
  props : { held: { required: true, type: Object as PropType<Held> } },

  setup(props, { emit }) {
    const names   = { hatch: useId(), inside: useId() }
    const plate   = ref<SVGSVGElement>()
    const reached = (event: MouseEvent): string | undefined => touching(event) ? undefined : nearest(event)
    const nearest = (event: MouseEvent): string | undefined => {
      const box    = plate.value!.getBoundingClientRect()
      const scale  = PLATE.width / (box.width || PLATE.width)
      const at     = [(event.clientX - box.left) * scale, (event.clientY - box.top) * scale] as const
      const within = touching(event) ? SCHEDULE.ring.touch : SCHEDULE.ring.reach
      return schedule.PLACES
        .map(place => ({ apart: svg.distance(AT.get(place.station)!, at), station: place.station }))
        .filter(one => one.apart <= within)
        .toSorted((one, other) => one.apart - other.apart)[0]?.station
    }
    return () => h('svg', {
      'aria-label'     : `The Maine coast, with the ring ${SPAN} around ${props.held.picked.name}`,
      'class'          : ['tr', 'tm-ring-plate', { 'tm-ring-focus': props.held.focused !== undefined }],
      'onPointerleave' : () => { emit('hover') },
      'onPointermove'  : (event: MouseEvent) => { emit('hover', reached(event)) },
      'ref'            : plate,
      'role'           : 'img',
      'viewBox'        : `0 0 ${PLATE.width} ${PLATE.height}`,
      'onClick'        : (event: MouseEvent) => {
        const key = nearest(event)
        if (key) emit('pick', key)
      }
    }, layered(props.held, names))
  }
})

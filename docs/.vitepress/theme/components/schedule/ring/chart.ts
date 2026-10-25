import { type PropType, type VNode, defineComponent, h, ref, useId } from 'vue'

import * as coast                           from '../../../../lib/shared/gauges/map/coast.ts'
import * as network                         from '../../../../lib/shared/schedule/network.ts'
import { PLATE }                            from '../../../../lib/shared/schedule/ring.ts'
import { type Ring, SCHEDULE }              from '../../../../lib/shared/schedule/schemas.ts'
import * as schedule                        from '../../../../lib/shared/schedule/schedule.ts'
import * as svg                             from '../../../../lib/shared/drawing/svg.ts'
import * as picked                          from './picked.ts'
import { AT, halo, nameTag, pointedAt }     from './pointing.ts'
import { HOME, type View, mapped, useView, viewOf, zoomed } from './view.ts'

/**
 * What the plate shows at a moment, meaning the place picked, if any, the place
 * under the pointer on the map, and the place the menu previews.
 */
interface Shown {
  held?      : picked.Held
  hovered?   : string
  previewed? : string
}

/**
 * Every pass's ground track, faint, as one path.
 */
const FAINT   = [...PLATE.tracks.values()].map(track => svg.trail(track)).join(' ')
/**
 * The half swaths of every pass that covers a gauge, and the filter that steps
 * the water under them.
 */
const HALVES  = network.halves()
const STEPPED = network.stepsFilter()
/**
 * The sea across the whole of the coast the plate draws.
 */
const SEA     = Object.fromEntries(['x', 'y', 'width', 'height'].map((name, at) => [name, svg.fmt(PLATE.ground[at]!)]))
/**
 * Each place's pin as the gauge map draws it, about the origin.
 */
const PINS    = new Map(schedule.PLACES.map(place => [place.station, coast.markAt(place.kind, [0, 0])]))

/**
 * A place's dot at its place in `view`, which grows under the pointer and
 * stands hidden beneath the pin of the place picked.
 */
function dot(held: picked.Held, place: schedule.Place, view: View, hovered?: string, spec: Ring = SCHEDULE.ring): VNode {
  const [x, y] = mapped(view, AT.get(place.station)!)
  return h('circle', {
    'class'        : { 'tm-ring-near': place.station === hovered, 'tm-ring-picked': place === held.picked },
    'cx'           : svg.fmt(x),
    'cy'           : svg.fmt(y),
    'data-station' : place.station,
    'r'            : spec.dot
  })
}

/**
 * What the plate draws as the coast, scaled with the view, meaning the sea,
 * the half swaths of the whole network, the land, every pass's track faint,
 * and around a picked place its ring and the tracks of the passes near it.
 */
const ground = (held: picked.Held | undefined, names: picked.Named): VNode[] => [
  h('rect', { ...SEA, class: 'tm-coast-sea' }),
  h('g', { class: 'tm-ring-halves', innerHTML: HALVES }),
  h('path', { 'class': 'tm-coast-land', 'd': PLATE.shore, 'fill-rule': 'evenodd' }),
  h('path', { class: 'tm-ring-faint', d: FAINT }),
  ...held ? [picked.ring(names.hatch, held), ...picked.lit(held, names.inside)] : []
]

/**
 * The places the pointer and the menu reach, each beside the class that sets
 * a hover apart from a preview, leaving out the place already picked.
 */
const reached = ({ held, hovered, previewed }: Shown): [string, string][] =>
  ([['tm-ring-ghost', previewed], ['tm-ring-hover', hovered]] as const).flatMap(([mark, station]) =>
    station === undefined || station === held?.picked.station ? [] : [[mark, station] as [string, string]])

/**
 * A card naming each place the pointer or the menu reaches, beside its passes
 * per cycle over the whole network, and around a picked place a card naming
 * how far the track of a pass pointed at runs from it.
 */
const cards = (shown: Shown, view: View): (VNode | null)[] => [
  ...reached(shown).map(([mark, station]) =>
    nameTag(mark, station, view, shown.held ? undefined : schedule.passesPerCycle(schedule.placeOf(station)))),
  shown.held ? picked.distance(shown.held, view) : null
]

/**
 * What the plate sets over the coast at its own size, each at its place in
 * `view`, meaning every place's pin over the whole network, and around a
 * picked place a dot for every place, the feet of the tracks near it, the line
 * reaching the track a reader points at, its pin, and the span its ring
 * covers. Over either it rings a place the pointer or the menu reaches.
 */
function marks(shown: Shown, view: View): (VNode | null)[] {
  const { held, hovered } = shown
  return [
    h('g', { class: 'tm-ring-pins' }, schedule.PLACES.map(place => h('g', {
      innerHTML : PINS.get(place.station),
      key       : place.station,
      transform : `translate(${svg.xy(mapped(view, AT.get(place.station)!))})`
    }))),
    ...held
      ? [
        h('g', { class: 'tm-ring-dots' }, schedule.PLACES.map(place => dot(held, place, view, hovered))),
        ...picked.feet(held, view),
        picked.reach(held, view),
        picked.pinned(held, view),
        picked.span(held, view)
      ]
      : [],
    ...reached(shown).map(([mark, station]) => halo(mark, station, view))
  ]
}

/**
 * The coast on one plate, opening on the whole network beneath the half swaths
 * of every pass that covers a gauge. Picking a place zooms in on it, with the
 * ring the two half swaths cover around it and the passes near it lit, and
 * `leaving` shrinks the ring and zooms back out. A hovered or previewed place
 * is ringed on the plate and named on a card over it. It names a place under
 * the pointer as `hover` and writes a place pressed as `pick`.
 */
export const RingChart = defineComponent({
  emits : ['hover', 'pick'],
  name  : 'RingChart',
  props : {
    held      : Object as PropType<picked.Held>,
    hovered   : String,
    leaving   : Boolean,
    previewed : String
  },

  setup(props, { emit }) {
    const names = { hatch: useId(), inside: useId() }
    const plate = ref<SVGSVGElement>()
    const view  = useView(() => props.held && !props.leaving ? viewOf(AT.get(props.held.picked.station)!) : HOME)
    return () => [h('svg', {
      ...pointedAt(plate, emit, () => view.value),
      'aria-label' : props.held
        ? `The Maine coast, with the ring ${schedule.SPAN} around ${props.held.picked.name}`
        : network.NETWORK_SAID,
      'class'      : ['tr', 'tm-ring-plate', {
        'tm-ring-focus'   : props.held?.focused !== undefined,
        'tm-ring-leaving' : props.leaving
      }],
      'ref'        : plate,
      'role'       : 'img',
      'viewBox'    : `0 0 ${PLATE.width} ${PLATE.height}`
    }, [
      h('defs', { innerHTML: STEPPED }),
      props.held ? picked.defined(props.held, names) : null,
      h('g', { transform: zoomed(view.value) }, ground(props.held, names)),
      ...marks(props, view.value)
    ]), ...cards(props, view.value)]
  }
})

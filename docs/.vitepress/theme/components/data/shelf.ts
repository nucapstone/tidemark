import { useResizeObserver, useTimeoutFn } from '@vueuse/core'
import { type PropType, type SlotsType, type VNode, computed, defineComponent, h, nextTick, ref, watch } from 'vue'

import { HOLDINGS, KEPT, holdingOf }                from '../../../lib/shared/data/holdings.ts'
import { CHAINS, type Chain, FETCHED, sideOf }      from '../../../lib/shared/data/clone.ts'
import { SCENES }                                   from '../../../lib/shared/data/drawings.ts'
import { DURATIONS }                                from '../../../lib/shared/drawing/timing.ts'
import { Reach }                                    from '../../controls/reaching.ts'
import { iconed }                                   from '../gauges/lanes/glyph.ts'
import { cards, tile }                              from './cards.ts'
import { type Box, type Wire, fed, tileOf, traced } from './wires.ts'

/**
 * The place or the service a reader has picked and the one they reach, the
 * wires as the stage measures them, the span of the tile the card's edge
 * stands under, and the places a fetch is filling, which the clone draws and
 * lights.
 */
class Wiring extends Reach<string> {
  readonly bridge  = ref<readonly [number, number] | null>(null)
  readonly filling = ref<ReadonlySet<string>>(new Set())
  readonly stage   = ref<HTMLElement>()
  readonly wires   = ref<Wire[]>([])
  readonly dimming = computed(() => this.pointing.value !== null)

  readonly #flowing = useTimeoutFn(() => { this.filling.value = new Set() }, DURATIONS.travel, { immediate: false })

  constructor(fetched: () => readonly string[]) {
    super(ref(FETCHED[0]!.key))
    // Each chip and tile is watched beside the stage, so a face arriving late and widening one moves its wires.
    useResizeObserver(() => this.stage.value ? [this.stage.value, ...this.stage.value.querySelectorAll('button')] : [], this.measure)
    watch(this.shown, this.measure, { flush: 'post' })
    watch(fetched, (now, before) => {
      const filled = new Set(now).difference(new Set(before))
      if (filled.size > 0) {
        this.filling.value = filled
        this.#flowing.start()
      }
      void nextTick(this.measure)
    })
  }

  /**
   * Measures every wire on the stage as it lays out, each from where its data
   * starts to where it lands, and the span of the tile the card's edge stands
   * under, which a service reached leaves where it was.
   */
  readonly measure = (): void => {
    const root = this.stage.value
    if (!root) return
    const origin = root.getBoundingClientRect()
    const at     = (selector: string): Box => {
      const node = root.querySelector(selector)?.getBoundingClientRect()
      return node ? new DOMRect(node.x - origin.x, node.y - origin.y, node.width, node.height) : null
    }
    // On a phone each side's places stack in a column under its instrument, so its wires leave its chips together.
    const compact = origin.width < 600
    this.wires.value = [
      ...HOLDINGS.flatMap(holding => fed(holding.key, at, compact)),
      ...CHAINS.flatMap(chain => traced(chain, at, compact))
    ]
    const opened = at(tileOf(this.shown.value))
    const tiles  = at('.tm-clone-tiles')!
    // A service has no tile, so the edge stays under the last place reached and fades there.
    if (opened) this.bridge.value = [opened.x - tiles.x, opened.width]
  }

  /**
   * What a place or a service takes to be picked by a press and reached by a
   * pointer or the focus, beside the name the stage finds it by.
   */
  readonly reach = (name: string): Record<string, unknown> => ({ ...this.marks(name), 'data-node': name })

  /**
   * Whether a reader reaching what `shown` names lights `name`: the place and
   * what it is built from, or the service and what is built from it.
   */
  near(name: string): boolean {
    const holding = HOLDINGS.find(one => one.key === this.shown.value)
    return holding
      ? name === holding.key || holding.built.includes(name)
      : name === this.shown.value || HOLDINGS.some(one => one.key === name && one.built.includes(this.shown.value))
  }

  /**
   * Whether `wire` runs along the path of what a reader reaches.
   */
  on(wire: Wire): boolean {
    const reached = this.shown.value
    return reached === wire.kind || reached === wire.from || (wire.from === 'instrument' && sideOf(reached) === wire.side)
  }
}

/**
 * The wires drawn over the stage, quiet at rest, where a path a reader
 * reaches is drawn in full with a bead running down it from the instrument,
 * so a reader sees which way the data travels.
 */
const drawing = (wiring: Wiring, fetched: readonly string[]): VNode => h('svg', { 'aria-hidden': 'true', 'class': 'tm-clone-wires' }, wiring.wires.value.flatMap(wire => {
  const shown = wiring.dimming.value && wiring.on(wire)
  return [
    h('path', {
      'class'      : ['tm-clone-wire', {
        'tm-clone-flow'       : wiring.filling.value.has(wire.kind),
        'tm-clone-gap'        : KEPT.has(wire.kind) && empty(wire.kind, fetched),
        'tm-clone-instrument' : wire.from === 'instrument',
        'tm-clone-off'        : wiring.dimming.value && !shown,
        'tm-clone-on'         : shown
      }],
      'd'          : wire.d,
      'data-side'  : wire.side,
      'key'        : `${wire.id}-${shown ? wiring.shown.value : ''}`,
      'pathLength' : 1
    }),
    shown && !KEPT.has(wire.from)
      ? h('circle', { 'class': 'tm-clone-bead', 'data-side': wire.side, 'key': `${wire.id}-bead-${wiring.shown.value}`, 'r': 3.2, 'style': { offsetPath: `path('${wire.d}')` } })
      : null,
    wire.port
      ? h('circle', { 'class': ['tm-clone-port', { 'tm-clone-off': wiring.dimming.value && !shown }], 'cx': wire.port[0], 'cy': wire.port[1] - 1, 'data-side': wire.side, 'key': `${wire.id}-port`, 'r': 3.6 })
      : null
  ]
}))

/**
 * The hue along the card's top edge, under the place it describes.
 */
const edge = (wiring: Wiring): VNode | null => wiring.bridge.value
  ? h('span', {
    'aria-hidden' : 'true',
    'class'       : ['tm-clone-edge', { 'tm-clone-edge-off': !KEPT.has(wiring.shown.value) }],
    'data-side'   : sideOf(wiring.shown.value),
    'style'       : { left: `${wiring.bridge.value[0]}px`, width: `${wiring.bridge.value[1]}px` }
  })
  : null

/**
 * Whether the clone holds none of the kind of data `key` names yet.
 */
const empty = (key: string, fetched: readonly string[]): boolean => !holdingOf(key).ships && !fetched.includes(key)

/**
 * The tiles of every place the clone keeps its data in, each side's under its
 * instrument.
 */
const tiles = (wiring: Wiring, fetched: readonly string[]): VNode => h('div', { class: 'tm-clone-tiles' }, CHAINS.flatMap(chain => chain.holdings.map(holding => h('button', {
  ...wiring.reach(holding.key),
  'class'     : ['tm-clone-tile', {
    'tm-clone-dim'   : wiring.dimming.value && !wiring.near(holding.key),
    'tm-clone-empty' : empty(holding.key, fetched),
    'tm-clone-lit'   : wiring.shown.value === holding.key
  }],
  'data-side' : holding.side
}, tile(holding, empty(holding.key, fetched))))))

/**
 * One side's instrument over the services it publishes to, each a chip a
 * reader reaches.
 */
const top = (chain: Chain, wiring: Wiring): VNode => h('div', { 'class': 'tm-clone-top', 'data-side': chain.side }, [
  h('p', { class: 'tm-clone-side' }, [chain.title, h('span', { class: 'tm-clone-measured' }, chain.measured)]),
  h('div', { 'class': 'tm-clone-scene-box', 'data-instrument': chain.side, 'innerHTML': SCENES[chain.side] }),
  h('p', { class: 'tm-clone-chips' }, chain.publishers.map(publisher => h('button', {
    ...wiring.reach(publisher.key),
    class : ['tm-clone-chip', { 'tm-clone-dim': wiring.dimming.value && !wiring.near(publisher.key) }]
  }, [iconed('server', 'tm-clone'), publisher.key])))
])

/**
 * A fresh clone as the Data overview draws it: the two instruments
 * with the services each publishes to, the places a clone holds its data in
 * wired up from those services, and the card sunk into the clone beneath the
 * place or the service a reader reaches, under whatever the figure sets at the
 * clone's foot. `fetched` says which of the places a fetch fills the clone
 * holds now, and a place the clone comes to hold runs its wires full for a
 * beat, as the fetch fills it.
 */
export const Shelf = defineComponent({
  name  : 'Shelf',
  props : {
    blocks  : { required: true, type: Object as PropType<Readonly<Record<string, string>>> },
    fetched : { required: true, type: Array as PropType<readonly string[]> }
  },
  slots : Object as SlotsType<{ default: () => VNode[] }>,

  setup(props, { slots }) {
    const wiring = new Wiring(() => props.fetched)
    return () => h('figure', { class: 'tr tm-clone' }, [h('div', { class: 'tm-clone-stage', ref: wiring.stage }, [
      drawing(wiring, props.fetched),
      h('div', { class: 'tm-clone-tops' }, CHAINS.map(chain => top(chain, wiring))),
      h('div', { class: 'tm-clone-shelf' }, [
        tiles(wiring, props.fetched),
        h('div', { class: 'tm-clone-hollow' }, [edge(wiring), cards(wiring.shown.value, props.blocks)]),
        ...slots.default()
      ])
    ])])
  }
})

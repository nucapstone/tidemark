import { Reach }                           from '@tidemark/kit/chrome'
import { DURATIONS, flag }                 from '@tidemark/kit/drawing'
import { useResizeObserver, useTimeoutFn } from '@vueuse/core'
import { computed, nextTick, ref, watch }  from 'vue'

import { HOLDINGS, KEPT, holdingOf }                       from '../../../lib/shared/data/holdings.ts'
import { CHAINS, FETCHED, sideOf }                         from '../../../lib/shared/data/clone.ts'
import { type Box, TILES, type Wire, fed, tileOf, traced } from './wires.ts'

/**
 * How a wire is drawn: its dashes, how far it fades, the motion it runs, and
 * whether it is drawn heavy.
 */
export interface Look {
  dash   : 'fetching' | 'none' | 'unfetched' | 'whole'
  fade   : 'dim' | 'full' | 'gap' | 'hidden' | 'rest'
  motion : 'flow' | 'none' | 'pen'
  wide   : boolean
}

/**
 * The place or the service a reader has picked and the one they reach, the
 * wires as the stage measures them, the span of the tile the card's edge
 * stands under, the places the clone holds now, and the places a fetch is
 * filling, which the clone draws and lights.
 */
export class Wiring extends Reach<string> {
  readonly bridge  = ref<readonly [number, number] | null>(null)
  readonly filling = ref<ReadonlySet<string>>(new Set())
  readonly stage   = ref<HTMLElement>()
  readonly wires   = ref<Wire[]>([])
  readonly dimming = computed(() => this.pointing.value !== null)

  readonly #flowing = useTimeoutFn(() => { this.filling.value = new Set() }, DURATIONS.travel, { immediate: false })
  readonly #shares  : () => Readonly<Record<string, number>>

  constructor(shares: () => Readonly<Record<string, number>>) {
    super(ref(FETCHED[0]!.key))
    this.#shares = shares
    const keys    = FETCHED.map(holding => holding.key)
    const fetched = computed(() => keys.filter(key => this.share(key) >= 1))
    const partly  = computed(() => keys.filter(key => this.partway(key)))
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
    watch(partly, now => {
      if (now.length > 0) this.filling.value = new Set(now)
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
    // A transform above the stage, as a step's preview shrinks the clone, scales every rect reported.
    const scale  = root.offsetWidth / origin.width || 1
    const at     = (selector: string): Box => {
      const node = root.querySelector(selector)?.getBoundingClientRect()
      return node
        ? new DOMRect(
            (node.x - origin.x) * scale,
            (node.y - origin.y) * scale,
            node.width * scale,
            node.height * scale
          )
        : null
    }
    // On a phone each side's places stack in a column under its instrument, so its wires leave its chips together.
    const compact = origin.width * scale < 600
    this.wires.value = [
      ...HOLDINGS.flatMap(holding => fed(holding.key, at, compact)),
      ...CHAINS.flatMap(chain => traced(chain, at, compact))
    ]
    const opened = at(tileOf(this.shown.value))
    const tiles  = at(TILES)!
    // A service has no tile, so the edge stays under the last place reached and fades there.
    if (opened) this.bridge.value = [opened.x - tiles.x, opened.width]
  }

  /**
   * What a place or a service takes to be picked by a press and reached by a
   * pointer or the focus, beside the name the stage finds it by, and whether
   * it dims while a reader reaches another.
   */
  readonly reach = (name: string): Record<string, unknown> => ({
    ...this.marks(name),
    'data-dim'  : flag(this.dimming.value && !this.near(name)),
    'data-node' : name
  })

  /**
   * Whether the clone holds none of the kind of data `key` names yet.
   */
  empty(key: string): boolean {
    return this.share(key) === 0
  }

  /**
   * Whether a reader reaching something lights `wire`, which runs along the
   * path of what they reach.
   */
  lit(wire: Wire): boolean {
    return this.dimming.value && this.on(wire)
  }

  /**
   * How `wire` is drawn. A wire running while a fetch fills its place runs its
   * dashes toward the place, a wire a reader lights draws itself in heavy, and
   * every other wire fades while a reader reaches something, a wire into a
   * place the clone holds nothing in yet standing in short dashes, and a wire
   * from an instrument hidden at rest.
   */
  look(wire: Wire): Look {
    const flow = this.filling.value.has(wire.kind)
    const lit  = this.lit(wire)
    const gap  = KEPT.has(wire.kind) && this.empty(wire.kind)
    return {
      dash   : flow ? 'fetching' : lit ? 'whole' : gap ? 'unfetched' : 'none',
      fade   : flow || lit ? 'full' : this.dimming.value ? 'dim' : gap ? 'gap' : wire.from === 'instrument' ? 'hidden' : 'rest',
      motion : flow ? 'flow' : lit ? 'pen' : 'none',
      wide   : lit
    }
  }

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
   * Whether an unpack is partway through filling the kind of data `key` names.
   */
  partway(key: string): boolean {
    return this.share(key) % 1 > 0
  }

  /**
   * How much of the kind of data `key` names the clone holds now, from none
   * to whole, whole for a kind the package ships and none for a kind a fetch
   * fills that no share names.
   */
  share(key: string): number {
    return holdingOf(key).ships ? 1 : this.#shares()[key] ?? 0
  }

  /**
   * Whether `wire` runs along the path of what a reader reaches.
   */
  on(wire: Wire): boolean {
    const reached = this.shown.value
    return reached === wire.kind || reached === wire.from || (wire.from === 'instrument' && sideOf(reached) === wire.side)
  }
}

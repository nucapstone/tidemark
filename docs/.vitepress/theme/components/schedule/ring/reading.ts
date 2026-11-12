import { useFolding }    from '@tidemark/kit/motion'
import { computed, ref } from 'vue'

import * as network  from '../../../../lib/shared/schedule/network.ts'
import * as schedule from '../../../../lib/shared/schedule/schedule.ts'
import { toneOf }    from '../../../shared/places.ts'
import type { Held } from './picked.tsx'

/**
 * What the ring map shows at a moment and the moves that change it, meaning
 * the place picked, or the whole network, the pass a reader points at in the
 * list, the place under the pointer and the place the menu previews, and
 * whether the map is shrinking a place back into the whole network.
 */
export class Reading {
  readonly focused   = ref<number>()
  readonly hovered   = ref<string>()
  readonly previewed = ref<string>()
  readonly station   = ref(network.NETWORK)
  readonly #folding  = useFolding()
  readonly folding   = this.#folding.folding

  /**
   * The place picked and the pass pointed at in its list, or nothing while
   * the map shows the whole network.
   */
  readonly held = computed((): Held | undefined => this.station.value === network.NETWORK
    ? undefined
    : { focused: this.focused.value, picked: schedule.placeOf(this.station.value) })

  /**
   * The hue the map's parts take, the picked place's kind or the passes' on
   * the whole network.
   */
  readonly hued = computed(() => this.held.value ? toneOf(this.held.value.picked) : network.PASSES_HUED)

  /**
   * What a screen reader hears of the map, the passes near the place picked
   * or the whole network.
   */
  readonly said = computed(() => this.held.value ? schedule.sitting(this.held.value.picked) : network.NETWORK_SAID)

  /**
   * Points at a pass in the list, or at none.
   */
  readonly focus = (pass?: number): void => { this.focused.value = pass }

  /**
   * Names a place under the pointer, or none.
   */
  readonly hover = (key?: string): void => { this.hovered.value = key }

  /**
   * Picks a place, or the whole network, letting the pass pointed at go,
   * shrinking a picked place back into the network before it closes.
   */
  readonly pick = (key: string): void => {
    const change = (): void => {
      this.station.value = key
      this.focused.value = undefined
    }
    if (key === network.NETWORK && this.station.value !== network.NETWORK) this.#folding.fold(change)
    else this.#folding.settle(change)
  }

  /**
   * Previews a place the menu reaches, or none.
   */
  readonly preview = (key?: string): void => { this.previewed.value = key }
}

import { Reach }         from '@tidemark/kit/chrome'
import { PAUSES }        from '@tidemark/kit/drawing'
import { useTimeoutFn }  from '@vueuse/core'
import { type ComputedRef, type Ref, computed, onMounted, ref, watch } from 'vue'

import { OPENS_ON, type Target, targetAt } from '../../../lib/shared/comparison/passes.ts'
import { useColumn }                       from '../../shared/drawn.tsx'

/**
 * The target the comparison shows and how a reader picks it: the station a
 * press or the Enter and Space keys pick, kept in the page's address as
 * `?gauge=` so the pick carries to the page's other figures, and the one a
 * pointer reaches on the coast once it has rested on a pin for the site's
 * hold, at once where it moves on from one pin it already reaches.
 */
export class Picked extends Reach<string> {
  readonly target   : ComputedRef<Target> = computed(() => targetAt(this.shown.value)!)
  readonly #holding = useTimeoutFn((station: string) => { this.hold(station) }, PAUSES.hold, { immediate: false })

  constructor() {
    super(ref(OPENS_ON.station))
    onMounted(() => {
      const asked = new URLSearchParams(location.search).get('gauge')
      if (asked && targetAt(asked)) this.picked.value = asked
    })
    watch(this.picked, station => {
      const url = new URL(location.href)
      url.searchParams.set('gauge', station)
      history.replaceState(history.state, '', url)
    })
  }

  /**
   * What a column standing for `station` takes, so a press or Enter or Space
   * picks it.
   */
  choosing(station: string): Record<string, unknown> {
    const choose = (): void => { this.picked.value = station }
    return {
      'aria-pressed' : String(this.picked.value === station),
      'onClick'      : choose,
      'onKeydown'    : (event: KeyboardEvent) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        choose()
      },
      'role'         : 'button',
      'tabindex'     : 0
    }
  }

  /**
   * What a pin on the coast standing for `station` takes, so a press picks it
   * and a pointer reaches it.
   */
  pressing(station: string): Record<string, () => void> {
    return {
      onClick        : () => { this.picked.value = station },
      onPointerenter : () => {
        if (this.pointing.value) this.hold(station)
        else this.#holding.start(station)
      },
      onPointerleave : () => {
        this.#holding.stop()
        this.release()
      }
    }
  }

  /**
   * Whether `station` is the target shown.
   */
  shows(station: string): boolean {
    return this.shown.value === station
  }
}

/**
 * What the comparison holds: the target picked, the column it stands in, and
 * whether the column runs narrow.
 */
export function useTake(): { across: ComputedRef<number>, box: Ref<HTMLElement | undefined>, narrow: Readonly<Ref<boolean>>, picked: Picked, wide: ComputedRef<boolean> } {
  const { across, box, narrow } = useColumn(640)
  return { across, box, narrow, picked: new Picked(), wide: computed(() => across.value >= 1100) }
}

export type Take = ReturnType<typeof useTake>

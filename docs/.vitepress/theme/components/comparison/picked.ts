import { Reach }         from '@tidemark/kit/chrome'
import { PAUSES }        from '@tidemark/kit/drawing'
import { useTimeoutFn }  from '@vueuse/core'
import { type ComputedRef, type Ref, computed, onMounted, ref, watch } from 'vue'

import { type Gauge, gaugeOf } from '../../../lib/shared/comparison/gauges.ts'
import { OPENS_AT }         from '../../../lib/shared/findings/traces.ts'
import { useColumn }                          from '../../shared/drawn.tsx'

/**
 * The room a card's own padding and hairline take from the column, in pixels.
 */
const INSET = 30

/**
 * The gauge the comparison shows and how a reader picks it: the station a
 * press picks, kept in the page's address as `?gauge=` so the pick carries to
 * the page's other figures, and the one a pointer reaches once it has rested
 * on a gauge for the site's hold, at once where it moves on from one gauge
 * it already reaches.
 */
export class Picked extends Reach<string> {
  readonly gauge    : ComputedRef<Gauge> = computed(() => gaugeOf(this.shown.value)!)
  readonly #holding = useTimeoutFn((station: string) => { this.hold(station) }, PAUSES.hold, { immediate: false })

  constructor() {
    super(ref(OPENS_AT))
    onMounted(() => {
      const asked = new URLSearchParams(location.search).get('gauge')
      if (asked && gaugeOf(asked)) this.picked.value = asked
    })
    watch(this.picked, station => {
      const url = new URL(location.href)
      url.searchParams.set('gauge', station)
      history.replaceState(history.state, '', url)
    })
  }

  /**
   * What a mark standing for `one` takes, so a press picks it and a pointer
   * reaches it.
   */
  pressing(one: Gauge): Record<string, () => void> {
    return {
      onClick        : () => { this.picked.value = one.station },
      onPointerenter : () => {
        if (this.pointing.value) this.hold(one.station)
        else this.#holding.start(one.station)
      },
      onPointerleave : () => {
        this.#holding.stop()
        this.release()
      }
    }
  }

  /**
   * Whether `one` is the gauge shown.
   */
  shows(one: Gauge): boolean {
    return this.shown.value === one.station
  }
}

/**
 * What the comparison holds: the gauge picked, the column it stands in, the
 * width a drawing takes inside one card, and whether the column runs narrow.
 */
export function useTake(): { across: ComputedRef<number>, box: Ref<HTMLElement | undefined>, full: ComputedRef<number>, narrow: Readonly<Ref<boolean>>, picked: Picked } {
  const { across, box, narrow } = useColumn(560)
  return { across, box, full: computed(() => across.value - INSET), narrow, picked: new Picked() }
}

export type Take = ReturnType<typeof useTake>

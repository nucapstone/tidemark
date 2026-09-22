import { useTimeoutFn } from '@vueuse/core'
import { ref }          from 'vue'

import { type Seat, placement } from '../lib/shared/seating.ts'

/**
 * A card a reader opens by reaching for a mark, which closes a beat after they
 * leave, so a pointer crossing the gap onto the card keeps it open. Once the
 * browser has drawn it, the card is seated against the window beside its mark.
 *
 * Args:
 *   close : What closing the card undoes.
 *   shut  : Milliseconds the card stays up after the reader leaves.
 */
export class Card {
  readonly panel = ref<HTMLElement>()
  readonly seat  = ref<Seat>({ above: false, left: 0, top: 0 })

  readonly #shutting: ReturnType<typeof useTimeoutFn>

  constructor(close: () => void, shut: number) {
    this.#shutting = useTimeoutFn(close, shut, { immediate: false })
  }

  readonly hold = (): void => { this.#shutting.stop() }

  readonly release = (): void => { this.#shutting.start() }

  readonly seatBeside = (mark: () => Element | undefined): void => {
    requestAnimationFrame(() => {
      const [anchor, panel] = [mark(), this.panel.value]
      if (!anchor || !panel) return
      this.seat.value = placement(anchor.getBoundingClientRect(), panel.getBoundingClientRect(), {
        height : window.innerHeight,
        width  : window.innerWidth
      })
    })
  }
}

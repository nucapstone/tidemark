import { useTimeoutFn }                                       from '@vueuse/core'
import { type Ref, Teleport, type VNode, h, ref, shallowRef } from 'vue'

import { type Seat, placement } from '../lib/shared/seating.ts'

/**
 * A card a reader opens by reaching for a mark, which closes a beat after they
 * leave, so a pointer crossing the gap onto the card keeps it open. Once the
 * browser has drawn it, the card is seated against the window beside its mark,
 * and it is teleported to the body so no ancestor of the mark can clip it.
 *
 * Args:
 *   shut    : Milliseconds the card stays up after the reader leaves.
 *   closing : What else closing the card undoes, beyond letting go of what it holds.
 */
export class Card<T> {
  readonly held  = shallowRef<T>()
  readonly panel = ref<HTMLElement>()
  readonly seat  = ref<Seat>({ above: false, left: 0, top: 0 })

  readonly #shutting: ReturnType<typeof useTimeoutFn>

  constructor(shut: number, closing?: () => void) {
    this.#shutting = useTimeoutFn(() => {
      this.held.value = undefined
      closing?.()
    }, shut, { immediate: false })
  }

  /** What the panel element takes so the card can measure it and seat it where it fits. */
  get seated(): { ref: Ref<HTMLElement | undefined>, style: { left: string, top: string } } {
    const { left, top } = this.seat.value
    return { ref: this.panel, style: { left: `${left}px`, top: `${top}px` } }
  }

  readonly hold = (): void => { this.#shutting.stop() }

  /**
   * Opens the card on `what` and seats it beside `mark`.
   *
   * Args:
   *   what : What the card states.
   *   mark : The element the reader reached for.
   */
  readonly open = (what: T, mark: () => Element | undefined): void => {
    this.hold()
    this.held.value = what
    this.seatBeside(mark)
  }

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

  /**
   * The card as the page draws it while it is open, and nothing once it closes.
   *
   * Args:
   *   drawn : How the card states what it holds.
   */
  readonly shown = (drawn: (what: T) => VNode): VNode | null => this.held.value === undefined
    ? null
    : h(Teleport, { to: 'body' }, [drawn(this.held.value)])
}

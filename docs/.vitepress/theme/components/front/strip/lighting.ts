import { useEventListener, useFocusWithin, useTimeoutFn, whenever } from '@vueuse/core'
import { shallowRef }                                               from 'vue'

import { ENTRIES, type KeyEntry } from '../../../../lib/shared/front/strip/strip.ts'
import { PAUSES }                 from '../../../../lib/shared/timing.ts'
import { reaching, touching }     from '../../../reaching.ts'

/**
 * The entry of the strip's key a reader points at on one of its tiles, so the
 * drawing reads whole until a reader reaches the key. A mouse or a pen that
 * hovers lights the tile it reaches and lets it go a beat after leaving it, so
 * a pointer crossing the gap onto the next tile never lights the whole drawing
 * between them. A finger lights a tile only with a tap, so a finger scrolling
 * the page through the key lights nothing, and the entry it lit stays lit until
 * the next press lands outside that tile. The keyboard's focus lights each tile
 * it stops at, as hovering over it does, and lets the entry go once it leaves
 * the key.
 */
export class Lighting {
  readonly key = shallowRef<HTMLElement>()
  readonly lit = shallowRef<KeyEntry>()

  readonly #settling = useTimeoutFn(() => { this.lit.value = undefined }, PAUSES.strip, { immediate: false })

  constructor() {
    const { focused } = useFocusWithin(this.key)
    useEventListener('pointerdown', this.press, { passive: true })
    whenever(() => !focused.value, () => { this.lit.value = undefined })
  }

  /**
   * Lets the lit entry go a beat after a mouse or a pen that hovers leaves the
   * key.
   */
  readonly leave = (event: PointerEvent): void => {
    if (!touching(event)) this.#settling.start()
  }

  /**
   * Lights the tile a mouse or a pen that hovers has reached, or lets the lit
   * one go a beat after it reaches none.
   */
  readonly point = (event: PointerEvent): void => {
    if (!touching(event)) this.reach(event)
  }

  /**
   * Lets the lit entry go once a press lands anywhere outside its tile.
   */
  readonly press = (event: PointerEvent): void => {
    if (this.#tileAt(event.target) !== this.lit.value) this.lit.value = undefined
  }

  /**
   * Lights the tile a tap lands on, a hovering pointer reaches, or the
   * keyboard's focus stops at. Where a mouse or a pen that hovers reaches no
   * tile, it lets the lit one go a beat later.
   */
  readonly reach = (event: Event): void => {
    const entry = this.#tileAt(event.target)
    if (!entry) {
      this.#settling.start()
      return
    }
    this.#settling.stop()
    this.lit.value = entry
  }

  /**
   * The entry whose tile in the key a pointer falls on, where a mark of the
   * drawing names none.
   */
  #tileAt(target: EventTarget | null): KeyEntry | undefined {
    const tile = reaching(target, 'entry')
    if (!tile || !this.key.value?.contains(tile)) return undefined
    return ENTRIES.find(entry => entry === tile.dataset.entry)
  }
}

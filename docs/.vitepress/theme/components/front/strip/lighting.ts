import { useEventListener, useTimeoutFn } from '@vueuse/core'
import { shallowRef }                     from 'vue'

import { ENTRIES, type KeyEntry } from '../../../../lib/shared/front/strip/strip.ts'
import { PAUSES }                 from '../../../../lib/shared/timing.ts'
import { reaching }               from '../../../reaching.ts'

/**
 * The entry of the strip's key a reader points at on one of its tiles, so the
 * drawing reads whole until a reader reaches the key. A mouse or a pen lights
 * the tile it reaches and lets it go a beat after leaving it, so a pointer
 * crossing the gap onto the next tile never lights the whole drawing between
 * them. A finger lights a tile only with a tap, so a finger scrolling the page
 * through the key lights nothing, and the entry it lit stays lit until the next
 * press lands outside that tile.
 */
export class Lighting {
  readonly key = shallowRef<HTMLElement>()
  readonly lit = shallowRef<KeyEntry>()

  readonly #settling = useTimeoutFn(() => { this.lit.value = undefined }, PAUSES.strip, { immediate: false })

  constructor() {
    useEventListener('pointerdown', this.press, { passive: true })
  }

  /**
   * Lets the lit entry go a beat after a mouse or a pen leaves the key.
   */
  readonly leave = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') this.#settling.start()
  }

  /**
   * Lights the tile a mouse or a pen has reached, or lets the lit one go a
   * beat after it reaches none.
   */
  readonly point = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') this.tap(event)
  }

  /**
   * Lets the lit entry go once a press lands anywhere outside its tile.
   */
  readonly press = (event: PointerEvent): void => {
    if (this.#tileAt(event.target) !== this.lit.value) this.lit.value = undefined
  }

  /**
   * Lights the tile a tap lands on, or lets the lit one go a beat after a tap
   * lands on none.
   */
  readonly tap = (event: MouseEvent): void => {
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

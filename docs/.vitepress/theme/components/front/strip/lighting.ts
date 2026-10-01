import { useTimeoutFn }             from '@vueuse/core'
import { type ShallowRef, shallowRef } from 'vue'

import { ENTRIES, type KeyEntry } from '../../../../lib/shared/front/strip/strip.ts'
import { PAUSES }                from '../../../../lib/shared/timing.ts'
import { reaching }              from '../../../reaching.ts'

/**
 * The entry of the strip's key a pointer rests on, whether on the key or on a
 * mark of the drawing it names, where a mark two entries share names neither.
 */
const entryAt = (target: EventTarget | null): KeyEntry | undefined =>
  ENTRIES.find(entry => entry === reaching(target, 'entry')?.dataset.entry)

/**
 * The entry of the strip's key a reader points at, on the key or on the
 * drawing, which stays lit a beat after the pointer leaves it, so a pointer
 * crossing the gap onto the next entry never lights the whole drawing between
 * them. A touch lifts off without leaving, so the entry it lit stays lit until
 * the next touch lands elsewhere on the strip.
 */
export class Lighting {
  readonly lit : ShallowRef<KeyEntry | undefined> = shallowRef()

  readonly #settling = useTimeoutFn(() => { this.lit.value = undefined }, PAUSES.strip, { immediate: false })

  /**
   * Lights the entry the pointer has reached, or lets the lit one go a beat
   * after it reaches none.
   */
  readonly point = (event: PointerEvent): void => {
    const entry = entryAt(event.target)
    if (!entry) {
      this.#settling.start()
      return
    }
    this.#settling.stop()
    this.lit.value = entry
  }

  /**
   * Lets the lit entry go a beat after a mouse or a pen leaves the strip.
   */
  readonly leave = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') this.#settling.start()
  }
}

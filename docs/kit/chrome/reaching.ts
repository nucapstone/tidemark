import { useTimeoutFn }                                     from '@vueuse/core'
import { type ComputedRef, type Ref, computed, shallowRef } from 'vue'

import { PAUSES } from '../drawing/timing.ts'

/**
 * What a reader has picked among a widget's marks beside the one they reach
 * ahead of it, by pointing at it or resting the keyboard's focus on it, which
 * the widget shows in place of the one picked. A pointer leaving a mark lets it
 * go a beat later, so a pointer crossing the gap onto the next mark never
 * flips the widget back to the picked one on the way.
 *
 * Args:
 *   picked: What a press picks, which the widget shows while a reader reaches
 *     nothing.
 */
export class Reach<T> {
  readonly picked   : Ref<T>
  readonly pointing = shallowRef<T | null>(null)
  readonly shown    : ComputedRef<T> = computed(() => this.pointing.value ?? this.picked.value)

  readonly #letting = useTimeoutFn(() => { this.pointing.value = null }, PAUSES.reach, { immediate: false })

  constructor(picked: Ref<T>) {
    this.picked = picked
  }

  /**
   * Shows `value` while a reader points at it or the focus rests on it.
   */
  readonly hold = (value: T): void => {
    this.#letting.stop()
    this.pointing.value = value
  }

  /**
   * Lets the mark reached go a beat after the pointer or the focus leaves it.
   */
  readonly release = (): void => { this.#letting.start() }

  /**
   * What the button standing for `value` takes to be picked by a press and
   * reached by a pointer or the focus.
   */
  marks(value: T): Record<string, unknown> {
    return {
      'aria-pressed'   : String(this.picked.value === value),
      'onBlur'         : this.release,
      'onClick'        : () => { this.picked.value = value },
      'onFocus'        : () => { this.hold(value) },
      'onPointerenter' : () => { this.hold(value) },
      'onPointerleave' : this.release,
      'type'           : 'button'
    }
  }
}

/**
 * Runs `act` on Enter or Space, preventing the page from scrolling on Space,
 * for an interactive SVG mark carrying `role='button'` that receives no native
 * button activation.
 *
 * Args:
 *   act: What a press of Enter or Space does.
 */
export const onPressKey = (act: (event: KeyboardEvent) => void) => (event: KeyboardEvent): void => {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  act(event)
}

/**
 * The mark a pointer or a focus fell inside, which carries what the drawing
 * wrote on it. An event target is typed as an `EventTarget`, which carries no
 * `closest` until it is known to be an element.
 *
 * Args:
 *   from   : Where the pointer or the focus landed.
 *   marked : The data attribute the drawing wrote the mark's own name under.
 */
export const reaching = (from: EventTarget | null, marked: string): HTMLElement | null =>
  from instanceof Element ? from.closest<HTMLElement>(`[data-${marked}]`) : null

/**
 * Whether a finger rather than a mouse or a pen made a pointer event, counting
 * every click that carries no pointer type as one, since Safari before 18.2
 * sends a tap's click, like a mouse's, as a plain mouse event.
 */
export const touching = (event: MouseEvent): boolean =>
  !('pointerType' in event) || event.pointerType === 'touch'

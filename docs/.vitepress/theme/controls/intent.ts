import { useEventListener, useTimeoutFn }           from '@vueuse/core'
import { type Ref, computed, reactive, shallowRef } from 'vue'

import { PAUSES } from '../../lib/shared/drawing/timing.ts'

/**
 * How far a mouse resting on a reveal may drift, in pixels, before the wait
 * for it to open starts again.
 */
const STILL = 6

/**
 * Whether a reveal stands open, which a calm reveal on the site, such as a
 * visual's stamp, reads: open from a press until a press elsewhere, while the
 * keyboard's focus stands in it, and once a mouse has rested on it for the
 * pause `PAUSES.intent` names, so a pointer crossing it on its way elsewhere
 * opens nothing, and shut again the pause `PAUSES.grace` names after the
 * mouse leaves, so one slipping off its edge and back keeps it open. Escape
 * shuts it until the pointer or the focus leaves.
 *
 * Args:
 *   root: The element the reveal stands in, which a press outside of lets go.
 */
export class Intent {
  readonly on      : Ref<boolean>
  readonly #opened = reactive({ focused: false, pointed: false, pressed: false, shut: false })
  readonly #pause  = shallowRef(PAUSES.intent)
  readonly #root   : Ref<HTMLElement | null>
  readonly #rested = { x: 0, y: 0 }
  readonly #timer  = useTimeoutFn((pointed: boolean) => { this.#opened.pointed = pointed }, this.#pause, { immediate: false })

  constructor(root: Ref<HTMLElement | null>) {
    this.#root = root
    this.on    = computed(() => {
      const { focused, pointed, pressed, shut } = this.#opened
      return !shut && (pressed || pointed || focused)
    })
    useEventListener('pointerdown', (event: PointerEvent) => {
      if (this.#opened.pressed && !this.#root.value?.contains(event.target as Node)) this.#opened.pressed = false
    })
  }

  /**
   * What the element the reveal stands in takes, so a mouse, the keyboard's
   * focus, and Escape each open or shut it.
   */
  get handlers(): Record<string, (event: never) => void> {
    return {
      onFocusin  : () => { this.#opened.focused = this.#root.value?.querySelector(':focus-visible') !== null },
      onFocusout : (event: FocusEvent) => {
        if (!this.#root.value?.contains(event.relatedTarget as Node)) Object.assign(this.#opened, { focused: false, shut: false })
      },
      onKeydown: (event: KeyboardEvent) => {
        if (event.key === 'Escape') Object.assign(this.#opened, { pressed: false, shut: true })
      },
      onPointerenter: (event: PointerEvent) => {
        if (event.pointerType !== 'mouse') return
        Object.assign(this.#rested, { x: event.clientX, y: event.clientY })
        if (this.#opened.pointed) this.#timer.stop()
        else this.#wait(true, PAUSES.intent)
      },
      onPointerleave: (event: PointerEvent) => {
        if (event.pointerType !== 'mouse') return
        this.#opened.shut = false
        if (this.#opened.pointed) this.#wait(false, PAUSES.grace)
        else this.#timer.stop()
      },
      onPointermove: (event: PointerEvent) => {
        if (event.pointerType !== 'mouse' || this.#opened.pointed
          || Math.hypot(event.clientX - this.#rested.x, event.clientY - this.#rested.y) < STILL) return
        Object.assign(this.#rested, { x: event.clientX, y: event.clientY })
        this.#wait(true, PAUSES.intent)
      }
    }
  }

  /**
   * Opens the reveal on a press until a press elsewhere, or shuts it where a
   * press had opened it.
   */
  readonly press = (event: MouseEvent): void => {
    event.preventDefault()
    Object.assign(this.#opened, { pressed: !this.#opened.pressed, shut: false })
  }

  #wait(pointed: boolean, pause: number): void {
    this.#timer.stop()
    this.#pause.value = pause
    this.#timer.start(pointed)
  }
}

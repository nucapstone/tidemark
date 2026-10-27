import { type Ref, ref } from 'vue'

import { clamp } from '../../lib/shared/drawing/svg.ts'

/**
 * What a grip reads its value from and holds it to. `fromPointer` reads the
 * value a pointer asks for from where the pointer stands, whether as a place
 * along the track or as how far it has moved since the drag's `start`, and
 * `valueText` writes the value as a screen reader says it, where a bare
 * number would not say what it counts. A grip dragged only sideways across a
 * wide track `pans`, so a touch moving up or down it scrolls the page, whereas
 * every other touch on the track drags the grip.
 */
interface Gripping {
  fromPointer : (event: PointerEvent, start: Start) => number
  label       : string
  max         : number
  min         : number
  step        : number
  pans?       : boolean
  valueText?  : (value: number) => string
}

/**
 * Where a drag started, as the value it held then and the pointer's place in
 * the window.
 */
export interface Start {
  value : number
  x     : number
  y     : number
}

/**
 * Where each key a slider takes lands the value `now`, the arrow keys stepping
 * it by `step` and Home and End taking it to either end.
 */
const landings = (now: number, { max, min, step }: Gripping): Readonly<Record<string, number>> => ({
  ArrowDown  : now - step,
  ArrowLeft  : now - step,
  ArrowRight : now + step,
  ArrowUp    : now + step,
  End        : max,
  Home       : min
})

/**
 * A share of a grip's track as the left edge a mark along it stands at.
 */
export const leftAt = (share: number): string => `${(share * 100).toFixed(3)}%`

/**
 * A value a reader drags with the pointer or steps with the keys, as a slider
 * held between `min` and `max`. The arrow keys step it by `step`, and Home and
 * End take it to either end. A press on the track places it where the pointer
 * asks and takes the focus to the slider, and a drag follows the pointer from
 * there, the track holding the pointer until it lifts, is cancelled, or is
 * lost. A press or a key marks the change as a sweep, which a widget eases,
 * whereas a drag moves the value directly.
 *
 * Args:
 *   value    : The value the grip holds, which it writes back.
 *   gripping : What the grip reads its value from and holds it to.
 */
export class Grip {
  readonly dragging = ref(false)
  readonly sweeping = ref(false)

  readonly #element  = ref<HTMLElement>()
  readonly #gripping : Gripping
  #start             : Start | undefined
  readonly #value    : Ref<number>

  constructor(value: Ref<number>, gripping: Gripping) {
    this.#gripping = gripping
    this.#value    = value
  }

  /**
   * What the slider element takes, so it reads as a slider, names its bounds
   * and its value, and takes the keys.
   */
  get slider() {
    const { label, max, min, valueText } = this.#gripping
    return {
      'aria-label'     : label,
      'aria-valuemax'  : Math.round(max),
      'aria-valuemin'  : Math.round(min),
      'aria-valuenow'  : Math.round(this.#value.value),
      'aria-valuetext' : valueText?.(this.#value.value),
      onKeydown        : this.#keyed,
      ref              : this.#element,
      role             : 'slider',
      tabindex         : 0
    }
  }

  /**
   * What the track element takes, so a press and a drag on it move the value,
   * and a touch drag stays the grip's rather than being taken as a scroll,
   * which the browser would cancel the drag for.
   */
  get track() {
    return {
      onLostpointercapture : this.#stop,
      onPointercancel      : this.#stop,
      onPointerdown        : this.#pressed,
      onPointermove        : this.#dragged,
      onPointerup          : this.#stop,
      style                : { touchAction: this.#gripping.pans ? 'pan-y' : 'none' }
    }
  }

  readonly #dragged = (event: PointerEvent): void => {
    if (this.#start) this.#set(this.#gripping.fromPointer(event, this.#start), false)
  }

  readonly #keyed = (event: KeyboardEvent): void => {
    const to = landings(this.#value.value, this.#gripping)[event.key]
    if (to === undefined) return
    event.preventDefault()
    this.#set(to, true)
  }

  readonly #pressed = (event: PointerEvent): void => {
    if (event.button !== 0) return
    (event.currentTarget as Element).setPointerCapture(event.pointerId)
    this.#start         = { value: this.#value.value, x: event.clientX, y: event.clientY }
    this.dragging.value = true
    this.#set(this.#gripping.fromPointer(event, this.#start), true)
    this.#element.value?.focus({ preventScroll: true })
    event.preventDefault()
  }

  #set(to: number, sweep: boolean): void {
    this.sweeping.value = sweep
    this.#value.value   = clamp(to, this.#gripping.min, this.#gripping.max)
  }

  readonly #stop = (): void => {
    this.#start         = undefined
    this.dragging.value = false
  }
}

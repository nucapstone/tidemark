import * as slider                                                            from '@zag-js/slider'
import { type ComputedRef, type MaybeRefOrGetter, type Ref, computed, ref, toValue } from 'vue'

import { clamp }                    from '../drawing/svg.ts'
import { unlabelled, useConnected } from './machine.ts'

/**
 * How a linear slider bounds, steps, orients, and names its value, with an
 * optional pointer mapping where the track sits inside a padded or SVG frame.
 */
export interface SliderOptions {
  fromPointer? : (event: PointerEvent) => number
  label        : string
  largeStep?   : MaybeRefOrGetter<number>
  max          : MaybeRefOrGetter<number>
  min          : MaybeRefOrGetter<number>
  onEnd?       : (value: number) => void
  orientation? : 'horizontal' | 'vertical'
  pans?        : boolean
  step?        : MaybeRefOrGetter<number>
  valueText?   : (value: number) => string
}

/**
 * A single-axis linear slider on Zag.js's `slider` machine, providing
 * `role='slider'`, `aria-orientation`, `aria-valuemin`/`max`/`now`/`text`,
 * arrow keys, `PageUp`/`PageDown` and `Shift` big steps, `Home`/`End`, and
 * RTL-aware pointer drag. Marks a press or key step as `sweeping` so a widget
 * eases it, while a continuous drag moves the value directly.
 *
 * Args:
 *   value   : The slider's value, which it writes back.
 *   options : Bounds, step, orientation, accessible label, and optional
 *     pointer-to-value mapper.
 */
export class Slider {
  readonly dragging : ComputedRef<boolean>
  readonly sweeping = ref(false)

  readonly #api       : ComputedRef<slider.Api>
  readonly #drag      = ref(false)
  readonly #options   : SliderOptions
  readonly #thumbEl   = ref<HTMLElement>()
  readonly #value     : Ref<number>

  constructor(value: Ref<number>, options: SliderOptions) {
    this.#options = options
    this.#value   = value
    this.#api     = useConnected(slider.machine, slider.connect, () => {
      const step = toValue(this.#options.step) ?? 1
      return {
        'aria-label'     : [this.#options.label],
        getAriaValueText : this.#options.valueText ? ({ value: now }) => this.#options.valueText!(now) : undefined,
        largeStep        : toValue(this.#options.largeStep) ?? step * 10,
        max              : toValue(this.#options.max),
        min              : toValue(this.#options.min),
        onValueChange    : ({ value: next }: slider.ValueChangeDetails) => {
          const at = next[0]
          if (at !== undefined) this.#value.value = at
        },
        onValueChangeEnd : ({ value: next }: slider.ValueChangeDetails) => {
          const at = next[0]
          if (at !== undefined) this.#options.onEnd?.(at)
        },
        orientation    : this.#options.orientation ?? 'horizontal',
        step,
        thumbAlignment : 'center' as const,
        value          : [this.#value.value]
      }
    })
    this.dragging = computed(() => this.#api.value.dragging || this.#drag.value)
  }

  /**
   * What the root container wrapping the slider takes, without Zag's inline
   * layout variables or forced `dir='ltr'` so the widget inherits document
   * direction and styles its own geometry.
   */
  get root() {
    const { dir: _, style: __, ...rest } = this.#api.value.getRootProps()
    return rest
  }

  /**
   * What the draggable thumb element takes: `role='slider'`, ARIA bounds and
   * orientation, keyboard stepping (including `PageUp`/`PageDown`, `Home`,
   * `End`, and both horizontal and vertical arrow keys), and `data-dragging` /
   * `data-focus` state attributes.
   */
  get thumb() {
    const props = unlabelled(this.#api.value.getThumbProps({ index: 0 })) as Record<string, unknown>
    const { dir: _, onKeydown, onPointerdown: __, style: ___, ...rest } = props
    return {
      ...rest,
      'aria-valuemax'  : Math.round(toValue(this.#options.max)),
      'aria-valuemin'  : Math.round(toValue(this.#options.min)),
      'aria-valuenow'  : Math.round(this.#value.value),
      'aria-valuetext' : this.#options.valueText?.(this.#value.value),
      'data-dragging'  : this.dragging.value ? '' : undefined,
      onKeydown        : (event: KeyboardEvent) => {
        const next = this.#keyStep(event)
        if (next === undefined) {
          (onKeydown as ((event: KeyboardEvent) => void) | undefined)?.(event)
          return
        }
        event.preventDefault()
        event.stopPropagation()
        this.#set(next, true)
        this.#options.onEnd?.(this.#value.value)
      },
      ref: (element: unknown) => {
        this.#thumbEl.value = element instanceof HTMLElement || element instanceof SVGElement
          ? element as HTMLElement
          : undefined
      }
    }
  }

  /**
   * What the track element takes so a press places the value and a drag
   * follows the pointer across it, keeping vertical touch scrolling when
   * `pans` is set.
   */
  get track() {
    const props = this.#api.value.getControlProps() as Record<string, unknown>
    const { dir: _, onPointerdown: __, style: ___, ...rest } = props
    return {
      ...rest,
      onLostpointercapture : this.#stop,
      onPointercancel      : this.#stop,
      onPointerdown        : this.#pressed,
      onPointermove        : this.#dragged,
      onPointerup          : this.#stop,
      style                : { touchAction: this.#options.pans ? 'pan-y' : 'none' }
    }
  }

  /**
   * Sets the value directly through the machine, clamped to `[min, max]`.
   */
  setValue(value: number): void {
    this.#set(value, false)
  }

  readonly #dragged = (event: PointerEvent): void => {
    if (!this.#drag.value) return
    this.#set(this.#read(event), false)
  }

  #keyStep(event: KeyboardEvent): number | undefined {
    const step = toValue(this.#options.step) ?? 1
    const big  = toValue(this.#options.largeStep) ?? step * 10
    const by   = event.shiftKey ? big : step
    const sign = this.#rtl(event.currentTarget as Element | null) ? -1 : 1
    const now  = this.#value.value
    const moves: Readonly<Record<string, number>> = {
      ArrowDown  : now - by,
      ArrowLeft  : now - by * sign,
      ArrowRight : now + by * sign,
      ArrowUp    : now + by,
      End        : toValue(this.#options.max),
      Home       : toValue(this.#options.min),
      PageDown   : now - big,
      PageUp     : now + big
    }
    return moves[event.key]
  }

  readonly #pressed = (event: PointerEvent): void => {
    if (event.button !== 0) return
    const target = event.currentTarget as Element
    target.setPointerCapture?.(event.pointerId)
    this.#drag.value = true
    this.#thumbEl.value?.focus({ preventScroll: true })
    this.#set(this.#read(event), true)
    event.preventDefault()
  }

  #read(event: PointerEvent): number {
    if (this.#options.fromPointer) return this.#options.fromPointer(event)
    const target = event.currentTarget as Element
    const box    = target.getBoundingClientRect()
    const min    = toValue(this.#options.min)
    const max    = toValue(this.#options.max)
    if ((this.#options.orientation ?? 'horizontal') === 'vertical') {
      return box.height > 0 ? min + clamp(1 - (event.clientY - box.top) / box.height) * (max - min) : this.#value.value
    }
    if (box.width <= 0) return this.#value.value
    const ratio = (event.clientX - box.left) / box.width
    return min + clamp(this.#rtl(target) ? 1 - ratio : ratio) * (max - min)
  }

  #rtl(element: Element | null): boolean {
    return (this.#options.orientation ?? 'horizontal') === 'horizontal'
      && element?.closest('[dir]')?.getAttribute('dir')?.toLowerCase() === 'rtl'
  }

  #set(to: number, sweep: boolean): void {
    const min           = toValue(this.#options.min)
    const max           = toValue(this.#options.max)
    this.sweeping.value = sweep
    this.#value.value   = clamp(to, min, max)
  }

  readonly #stop = (): void => {
    if (!this.#drag.value) return
    this.#drag.value = false
    this.#options.onEnd?.(this.#value.value)
  }
}

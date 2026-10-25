import { type MaybeRefOrGetter, type Ref, toValue } from 'vue'

import { clamp } from '../../lib/shared/drawing/svg.ts'

/**
 * How far along the options each arrow key moves a choice.
 */
const STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1 }

/**
 * Where `key` lands a choice resting at `at` among `count` options, the arrow
 * keys wrapping at either end, or held there where `wrap` is false, or nothing
 * for a key that moves no choice.
 */
export function landing(key: string, at: number, count: number, wrap = true): number | undefined {
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  const step = STEPS[key]
  if (step === undefined) return undefined
  return wrap ? (at + step + count) % count : clamp(at + step, 0, count - 1)
}

/**
 * One of `options` a reader picks, as a radio group, where only the chosen
 * option sits in the tab order. The arrow keys move the choice along the
 * options and wrap at either end, Home and End take the first and the last,
 * and the focus moves with the choice.
 *
 * Args:
 *   chosen  : The option picked, which the group writes back.
 *   options : Every option, in the order the group lays them out.
 */
export class Choice<T> {
  readonly group = { role: 'radiogroup' }

  readonly #chosen   : Ref<T>
  readonly #elements = new Map<T, HTMLElement>()
  readonly #options  : MaybeRefOrGetter<readonly T[]>

  constructor(chosen: Ref<T>, options: MaybeRefOrGetter<readonly T[]>) {
    this.#chosen  = chosen
    this.#options = options
  }

  /**
   * What the element standing for `value` takes, so it reads as one radio of
   * the group, takes the pointer and the keys, and is found again to move the
   * focus onto. The chosen option sits in the tab order, or the first one
   * where the options no longer hold the choice, so the group is never
   * skipped.
   */
  option(value: T) {
    const all    = toValue(this.#options)
    const tabbed = all.includes(this.#chosen.value) ? this.#chosen.value : all[0]
    return {
      'aria-checked'  : value === this.#chosen.value,
      'aria-posinset' : all.indexOf(value) + 1,
      'aria-setsize'  : all.length,
      onClick         : () => { this.#chosen.value = value },
      onKeydown       : (event: KeyboardEvent) => { this.#moved(event, value) },
      role            : 'radio',
      tabindex        : value === tabbed ? 0 : -1,
      ref             : (element: unknown) => {
        if (element instanceof HTMLElement) this.#elements.set(value, element)
        else this.#elements.delete(value)
      }
    }
  }

  #moved(event: KeyboardEvent, from: T): void {
    const all = toValue(this.#options)
    const to  = landing(event.key, all.indexOf(from), all.length)
    if (to === undefined) return
    event.preventDefault()
    this.#chosen.value = all[to]!
    this.#elements.get(this.#chosen.value)?.focus()
  }
}

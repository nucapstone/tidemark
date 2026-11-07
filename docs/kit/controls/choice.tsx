import * as radio                                                                             from '@zag-js/radio-group'
import { tv }                                                                                 from 'tailwind-variants/lite'
import { type ComputedRef, type MaybeRefOrGetter, type Ref, type VNode, mergeProps, toValue } from 'vue'

import { clamp }                                from '../drawing/svg.ts'
import { outOfSight, unlabelled, useConnected } from './machine.ts'

/**
 * The parts of a row of pills, wrapping where the column runs narrow, each
 * pill in the small capitals of the quiet ink inside a hairline, the one
 * picked washed in the tint and set in the link's color.
 */
const PILLS = tv({
  slots: {
    row: 'flex flex-wrap gap-x-14 gap-y-8',

    pill: [
      'cursor-pointer rounded-12 border border-rule px-12 py-4 caps text-quiet',
      'duration-hover data-focus-visible:focus-ring motion-safe:transition-colors on:bg-tint on:text-link'
    ]
  }
})()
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
 * One of `options` a reader picks, as a radio group on Zag.js's `radio-group`
 * machine. Each option is a label a widget lays out its own way, holding a
 * radio kept out of sight that takes the keyboard's focus, so the browser
 * leaves only the chosen option in the tab order and moves the choice and the
 * focus with the arrow keys, wrapping at either end, while Home and End take
 * the first option and the last.
 *
 * Args:
 *   chosen  : The option picked, which the group writes back.
 *   options : Every option, in the order the group lays them out.
 */
export class Choice<T> {
  readonly #api     : ComputedRef<radio.Api>
  readonly #chosen  : Ref<T>
  readonly #inputs  = new Map<string, HTMLInputElement>()
  readonly #options : MaybeRefOrGetter<readonly T[]>

  constructor(chosen: Ref<T>, options: MaybeRefOrGetter<readonly T[]>) {
    this.#chosen  = chosen
    this.#options = options
    this.#api     = useConnected(radio.machine, radio.connect, () => ({
      onValueChange : ({ value }: radio.ValueChangeDetails) => { if (value !== null) this.#pick(value) },
      value         : this.#keyOf(this.#chosen.value) ?? null
    }))
  }

  /**
   * What the element holding the options takes, so it reads as one radio
   * group, which the widget names, leaving out the name the machine would
   * read from a label no widget lays out and the place it would take for an
   * indicator no widget draws.
   */
  get group() {
    const { style: _, ...root } = unlabelled(this.#api.value.getRootProps())
    return root
  }

  /**
   * What the label standing for `value` takes, so a press anywhere on it picks
   * its option, and so it carries the state Zag.js marks it with, checked, the
   * focus standing on it, or the pointer over it.
   */
  option(value: T) {
    return this.#api.value.getItemProps({ value: this.#keyOf(value)! })
  }

  /**
   * Every option as a pill in one row, read out as the radio group `label`
   * names, each pill holding its radio beside the words `said` gives it.
   *
   * Args:
   *   label : What the group is read out as.
   *   said  : The words each option's pill reads.
   */
  pills(label: string, said: (value: T) => string): VNode {
    return (
      <div {...this.group} aria-label={label} class={PILLS.row()}>
        {this.#all.map(value =>
          <label {...this.option(value)} class={PILLS.pill()}>
            {this.radio(value)}
            {said(value)}
          </label>)}
      </div>
    )
  }

  /**
   * The radio a label standing for `value` holds, which takes the keyboard's
   * focus and Home and End, named by the words of its label or by `named`
   * where the label holds no words, such as a swatch's. A press on it writes
   * its option back even where it is already picked, as a widget that resets
   * on a second press reads it.
   *
   * Args:
   *   value : The option the radio stands for.
   *   named : What the radio is named and described by, such as an
   *     `aria-label`.
   */
  radio(value: T, named: Readonly<Record<string, unknown>> = {}): VNode {
    const key = this.#keyOf(value)!
    return <input {...mergeProps(this.#hidden(key), named, {
      onClick   : () => { this.#pick(key) },
      onKeydown : (event: KeyboardEvent) => { this.#ended(event) },
      ref       : (element: unknown) => {
        if (element instanceof HTMLInputElement) this.#inputs.set(key, element)
        else this.#inputs.delete(key)
      }
    })} />
  }

  get #all(): readonly T[] {
    return toValue(this.#options)
  }

  #ended(event: KeyboardEvent): void {
    if (event.key !== 'Home' && event.key !== 'End') return
    event.preventDefault()
    const key = String(landing(event.key, 0, this.#all.length))
    this.#pick(key)
    this.#inputs.get(key)?.focus()
  }

  /**
   * What the radio for the option keyed `key` takes from the machine, leaving
   * out the name it would read from a part of the label no widget lays out.
   */
  #hidden(key: string) {
    return outOfSight(unlabelled(this.#api.value.getItemHiddenInputProps({ value: key })))
  }

  #keyOf(value: T): string | undefined {
    const at = this.#all.indexOf(value)
    return at < 0 ? undefined : String(at)
  }

  #pick(key: string): void {
    this.#chosen.value = this.#all[Number(key)]!
  }
}
